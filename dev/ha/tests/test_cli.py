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
