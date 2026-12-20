import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import run


class CommandTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(run.signal, "signal"))
        self.environment = self.enterContext(patch.object(run, "environment"))
        context = MagicMock()
        context.__enter__.return_value = SimpleNamespace(
            descriptor=Path("/tmp/private-session.json"),
            url="http://localhost:1234",
            output=Path("/tmp/owned-run"),
        )
        self.environment.return_value = context
        self.consume = self.enterContext(patch.object(run, "consume"))
        self.installed = self.enterContext(
            patch.object(run, "browser_installed", return_value=True)
        )
        self.enterContext(patch("builtins.print"))

    def invoke(self, *arguments):
        with patch.object(run.sys, "argv", ["run.py", *arguments]):
            run.main()

    def test_default_is_the_pinned_baseline_and_headless_project(self):
        self.invoke("test")
        self.environment.assert_called_once_with("test", "2026.5.0")
        self.assertIn("--project=chromium", self.consume.call_args.args[0])
        self.assertIn("--output=/tmp/owned-run/browser", self.consume.call_args.args[0])

    def test_current_uses_stable_and_forwards_browser_flags_separately(self):
        self.invoke("test", "--ha", "current", "--", "--headed", "--grep", "editor")
        self.environment.assert_called_once_with("test", "stable")
        self.assertEqual(
            self.consume.call_args.args[0][-3:], ["--headed", "--grep", "editor"]
        )

    def test_explicit_project_overrides_default(self):
        self.invoke("test", "--", "--project=serve")
        command = self.consume.call_args.args[0]
        self.assertIn("--project=serve", command)
        self.assertNotIn("--project=chromium", command)

    def test_serve_rejects_browser_flags_before_starting_ha(self):
        with patch("sys.stderr"), self.assertRaises(SystemExit) as error:
            self.invoke("serve", "--", "--headed")
        self.assertEqual(error.exception.code, 2)
        self.environment.assert_not_called()

    def test_unknown_version_is_rejected_before_starting_ha(self):
        with patch("sys.stderr"), self.assertRaises(SystemExit) as error:
            self.invoke("serve", "--ha", "latest")
        self.assertEqual(error.exception.code, 2)
        self.environment.assert_not_called()

    def test_explicit_version_override_for_test_and_serve(self):
        for mode in ["test", "serve"]:
            with self.subTest(mode=mode):
                self.environment.reset_mock()
                self.invoke(mode, "--ha", "2026.12.2")
                self.environment.assert_called_once_with(mode, "2026.12.2")

    def test_serve_current_selects_stable(self):
        self.invoke("serve", "--ha", "current")
        self.environment.assert_called_once_with("serve", "stable")

    def environment_variables(self):
        return self.consume.call_args.args[2]

    def test_default_browser_is_chromium_for_tests_and_serve(self):
        for mode in ["test", "serve"]:
            with self.subTest(mode=mode):
                self.invoke(mode)
                self.assertEqual(
                    self.environment_variables()["HA_HARNESS_BROWSER"], "chromium"
                )

    def test_browser_selects_the_project_and_the_serve_browser(self):
        self.invoke("test", "--browser", "webkit", "--", "--grep", "layout")
        command = self.consume.call_args.args[0]
        self.assertIn("--project=webkit", command)
        self.assertNotIn("--project=chromium", command)
        self.assertEqual(self.environment_variables()["HA_HARNESS_BROWSER"], "webkit")
        self.invoke("serve", "--browser", "firefox", "--ha", "current")
        self.environment.assert_called_with("serve", "stable")
        self.assertEqual(self.environment_variables()["HA_HARNESS_BROWSER"], "firefox")

    def test_browser_applies_to_the_serve_project(self):
        self.invoke("test", "--browser", "webkit", "--", "--project=serve")
        command = self.consume.call_args.args[0]
        self.assertIn("--project=serve", command)
        self.assertNotIn("--project=webkit", command)
        self.assertEqual(self.environment_variables()["HA_HARNESS_BROWSER"], "webkit")

    def test_conflicting_browser_and_project_are_rejected_before_starting_ha(self):
        for project in (["--project=chromium"], ["--project", "firefox"]):
            with self.subTest(project=project):
                with patch("sys.stderr"), self.assertRaises(SystemExit) as error:
                    self.invoke("test", "--browser", "webkit", "--", *project)
                self.assertEqual(error.exception.code, 2)
        self.environment.assert_not_called()

    def test_unknown_browser_is_rejected_before_starting_ha(self):
        with patch("sys.stderr"), self.assertRaises(SystemExit) as error:
            self.invoke("serve", "--browser", "safari")
        self.assertEqual(error.exception.code, 2)
        self.environment.assert_not_called()

    def test_missing_browser_stops_before_starting_ha(self):
        self.installed.return_value = False
        with patch("sys.stderr") as stderr, self.assertRaises(SystemExit) as error:
            self.invoke("serve", "--browser", "webkit")
        self.assertEqual(error.exception.code, 1)
        self.installed.assert_called_once_with("webkit")
        self.assertIn(
            "npx playwright install webkit",
            "".join(call.args[0] for call in stderr.write.call_args_list),
        )
        self.environment.assert_not_called()


class BrowserInstallTests(unittest.TestCase):
    def test_chromium_is_not_checked(self):
        with patch.object(run.subprocess, "run") as node:
            self.assertTrue(run.browser_installed("chromium"))
        node.assert_not_called()

    def test_other_browsers_ask_playwright_for_their_executable(self):
        with patch.object(run.subprocess, "run") as node:
            node.return_value.returncode = 1
            self.assertFalse(run.browser_installed("webkit"))
            node.return_value.returncode = 0
            self.assertTrue(run.browser_installed("firefox"))
        self.assertEqual(node.call_args.args[0][-1], "firefox")


class ProjectNameTests(unittest.TestCase):
    def test_both_forms_are_read(self):
        self.assertEqual(
            run.named_projects(
                ["--project=serve", "--grep", "x", "--project", "webkit"]
            ),
            ["serve", "webkit"],
        )
        self.assertEqual(run.named_projects(["--project"]), [])
