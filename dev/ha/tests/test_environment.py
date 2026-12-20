"""Failure-path checks that do not require Docker or another HA instance."""

import json
import os
import stat
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import environment
import yaml


class PreparationTests(unittest.TestCase):
    def test_downloaded_theme_is_available_in_the_disposable_configuration(self):
        with TemporaryDirectory() as directory:
            config = Path(directory)
            with patch.object(environment, "urlopen") as download:
                download.return_value.__enter__.return_value.read.side_effect = [
                    b"// custom card features",
                    b"Material You:\n  primary-color: '#4C5C92'\n",
                ]
                environment.prepare(config)
            configuration = yaml.safe_load((config / "configuration.yaml").read_text())
            self.assertEqual(
                configuration["frontend"]["themes"]["Material You"]["primary-color"],
                "#4C5C92",
            )
            self.assertIn("template", configuration)
            self.assertEqual(download.call_count, 2)
            self.assertIn(
                "/material-you-theme/5.0.12/themes/material_you.yaml",
                download.call_args.args[0],
            )

    def test_missing_theme_stops_preparation(self):
        with TemporaryDirectory() as directory:
            with patch.object(environment, "urlopen") as download:
                download.return_value.__enter__.return_value.read.side_effect = [
                    b"// custom card features",
                    b"",
                ]
                with self.assertRaisesRegex(RuntimeError, "theme was empty or invalid"):
                    environment.prepare(Path(directory))


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        self.directory = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(environment, "ROOT", Path(self.directory)))
        self.enterContext(patch("builtins.print"))
        self.enterContext(patch.dict(os.environ, {"DOCKER_HOST": "unix:///unused"}))
        # Covered by ReaperAndLeftoverTests; here `inspect` counts only the
        # cleanup lookup of the run's own container.
        self.warn_leftovers = self.enterContext(
            patch.object(environment, "warn_leftovers")
        )
        self.consume = self.enterContext(patch.object(environment, "consume"))
        self.prepare = self.enterContext(patch.object(environment, "prepare"))
        self.inspect = self.enterContext(
            patch.object(environment.subprocess, "check_output", return_value="")
        )
        self.ha = MagicMock()
        self.image_id = "sha256:" + "1" * 64
        self.image_digest = environment.IMAGE_REPOSITORY + "@sha256:" + "2" * 64
        self.image = SimpleNamespace(
            id=self.image_id, attrs={"RepoDigests": [self.image_digest]}
        )
        self.ha.api.return_value.json.return_value = {"version": "2026.5.0"}
        self.ha.get_wrapped_container.return_value = SimpleNamespace(
            id="owned-container", image=self.image
        )
        self.ha.get_exposed_port.return_value = 1234
        self.ha.get_logs.return_value = (b"ha stdout", b"ha stderr")
        self.enterContext(
            patch.object(environment, "HATestContainer", return_value=self.ha)
        )
        self.initialize = self.enterContext(
            patch.object(
                environment,
                "initialize",
                return_value={
                    "url": "http://localhost:1234",
                    "token": "private-token",
                },
            )
        )

    def report(self):
        paths = list(Path(self.directory).glob("test-results/ha/*/lifecycle.json"))
        self.assertEqual(len(paths), 1)
        return json.loads(paths[0].read_text())

    def assert_clean(self, state):
        report = self.report()
        self.assertEqual(report["state"], state)
        self.assertTrue(report["container_removed"])
        self.assertTrue(report["temporary_files_removed"])
        self.assertNotIn("private-token", json.dumps(report))
        if "session_file" in report:
            self.assertFalse(Path(report["session_file"]).exists())

    def test_success_removes_private_session_and_reports_completion(self):
        with environment.environment("test", "2026.5.0") as session:
            self.assertEqual(session.url, "http://127.0.0.1:1234")
            self.assertEqual(
                json.loads(session.descriptor.read_text())["url"], session.url
            )
            self.assertFalse(self.report()["container_removed"])
            self.assertFalse(self.report()["temporary_files_removed"])
            self.assertEqual(stat.S_IMODE(session.descriptor.stat().st_mode), 0o600)
            self.assertEqual(
                json.loads(session.descriptor.read_text())["token"], "private-token"
            )
        self.assert_clean("completed")
        self.ha.__exit__.assert_called_once()
        report = self.report()
        self.assertEqual(report["ha_tag"], "2026.5.0")
        self.assertEqual(report["ha_version"], "2026.5.0")
        self.assertEqual(report["image_id"], self.image_id)
        self.assertEqual(report["image_digest"], self.image_digest)
        self.assertFalse(
            any(
                call.args[0][:2] == ["docker", "pull"]
                for call in self.consume.call_args_list
            )
        )

    def test_consumer_failure_keeps_original_error_and_cleans_up(self):
        self.ha.get_logs.side_effect = RuntimeError("logs unavailable")
        with self.assertRaisesRegex(ValueError, "consumer failed"):
            with environment.environment("test", "2026.5.0"):
                raise ValueError("consumer failed")
        self.assert_clean("failed")
        self.assertEqual(self.report()["log_error"], "logs unavailable")

    def test_interruption_cleans_up_and_reports_interruption(self):
        with self.assertRaises(KeyboardInterrupt):
            with environment.environment("serve", "2026.5.0"):
                raise KeyboardInterrupt()
        self.assert_clean("interrupted")

    def test_initialization_failure_still_stops_the_container(self):
        self.initialize.side_effect = RuntimeError("initialization failed")
        with self.assertRaisesRegex(RuntimeError, "initialization failed"):
            with environment.environment("test", "2026.5.0"):
                self.fail("failed setup must not yield a session")
        self.assert_clean("failed")
        self.ha.__exit__.assert_called_once()

    def test_preparation_failure_has_no_container_to_remove(self):
        self.prepare.side_effect = RuntimeError("download failed")
        with self.assertRaisesRegex(RuntimeError, "download failed"):
            with environment.environment("test", "2026.5.0"):
                self.fail("failed setup must not yield")
        self.assert_clean("failed")
        self.inspect.assert_not_called()
        self.assertEqual(self.report()["error"], "RuntimeError: download failed")

    def test_failure_before_container_creation_does_not_mask_the_startup_error(self):
        self.ha.__enter__.side_effect = RuntimeError("reaper failed")
        self.ha.get_wrapped_container.side_effect = environment.ContainerStartException(
            "not started"
        )
        with self.assertRaisesRegex(RuntimeError, "reaper failed"):
            with environment.environment("test", "2026.5.0"):
                self.fail("failed startup must not yield")
        self.assert_clean("failed")
        self.inspect.assert_not_called()
        self.assertEqual(self.report()["error"], "RuntimeError: reaper failed")

    def test_failed_startup_checks_any_container_created_before_failure(self):
        self.ha.__enter__.side_effect = RuntimeError("onboarding failed")
        with self.assertRaisesRegex(RuntimeError, "onboarding failed"):
            with environment.environment("test", "2026.5.0"):
                self.fail("failed startup must not yield")
        self.assert_clean("failed")
        self.assertEqual(self.report()["container_id"], "owned-container")
        self.inspect.assert_called_once()

    def test_success_and_interruption_reports(self):
        with environment.environment("test", "2026.5.0"):
            pass
        self.assertNotIn("error", self.report())
        self.warn_leftovers.assert_called_once()
        for path in Path(self.directory).glob("test-results/ha/*/lifecycle.json"):
            path.unlink()
        with self.assertRaises(KeyboardInterrupt):
            with environment.environment("test", "2026.5.0"):
                raise KeyboardInterrupt
        self.assert_clean("interrupted")
        self.assertEqual(self.report()["error"], "KeyboardInterrupt")

    def test_a_long_error_is_shortened_in_the_report(self):
        self.prepare.side_effect = RuntimeError("x" * 2000)
        with self.assertRaises(RuntimeError):
            with environment.environment("test", "2026.5.0"):
                self.fail("failed setup must not yield")
        error = self.report()["error"]
        self.assertEqual(len(error), 500)
        self.assertTrue(error.endswith("..."))

    def test_incomplete_removal_fails_the_run_and_still_removes_temporary_files(self):
        self.inspect.return_value = "owned-container"
        with self.assertRaisesRegex(RuntimeError, "Incomplete harness cleanup"):
            with environment.environment("test", "2026.5.0"):
                pass
        report = self.report()
        self.assertEqual(report["state"], "cleanup_failed")
        self.assertFalse(report["container_removed"])
        self.assertTrue(report["temporary_files_removed"])

    def test_docker_inspection_failure_does_not_skip_temporary_cleanup(self):
        self.inspect.side_effect = subprocess.CalledProcessError(1, "docker")
        with self.assertRaisesRegex(RuntimeError, "Incomplete harness cleanup"):
            with environment.environment("test", "2026.5.0"):
                pass
        self.assertTrue(self.report()["temporary_files_removed"])
        self.assertIn("cleanup_errors", self.report())

    def test_linux_ownership_recovery_mounts_only_the_owned_temporary_directory(self):
        temporary = MagicMock(name="temporary")
        temporary.name = "/tmp/owned-ha-session"
        temporary.cleanup.side_effect = [PermissionError(), None]
        with patch.object(environment.subprocess, "run") as run:
            environment.remove_temporary(temporary, "2026.5.0")
        self.assertEqual(temporary.cleanup.call_count, 2)
        command = run.call_args.args[0]
        self.assertIn("/tmp/owned-ha-session:/cleanup", command)
        self.assertIn("--network=none", command)
        self.assertIn("--rm", command)

    def test_stable_is_pulled_on_every_run_and_records_the_actual_release(self):
        self.ha.api.return_value.json.return_value = {"version": "2026.12.2"}
        for mode in ["test", "serve"]:
            with environment.environment(mode, "stable"):
                pass
        pulls = [
            call.args[0]
            for call in self.consume.call_args_list
            if call.args[0][:2] == ["docker", "pull"]
        ]
        self.assertEqual(
            pulls, [["docker", "pull", f"{environment.IMAGE_REPOSITORY}:stable"]] * 2
        )
        paths = list(Path(self.directory).glob("test-results/ha/*/lifecycle.json"))
        self.assertEqual(len(paths), 2)
        for path in paths:
            report = json.loads(path.read_text())
            self.assertEqual(report["ha_tag"], "stable")
            self.assertEqual(report["ha_version"], "2026.12.2")
            self.assertEqual(report["image_digest"], self.image_digest)
            self.assertTrue(
                report["container_removed"] and report["temporary_files_removed"]
            )
        self.initialize.assert_called_with(self.ha, "2026.12.2")

    def test_failed_stable_pull_does_not_start_ha_or_use_a_cached_image(self):
        self.consume.side_effect = subprocess.CalledProcessError(1, "docker pull")
        with self.assertRaises(subprocess.CalledProcessError):
            with environment.environment("test", "stable"):
                self.fail("failed pull must not yield")
        self.ha.__enter__.assert_not_called()
        self.assert_clean("failed")
        self.assertIsNone(self.report()["ha_version"])
        self.assertIsNone(self.report()["image_digest"])
        self.assertEqual(self.report()["ha_tag"], "stable")

    def test_exact_version_mismatch_is_recorded_and_rejected_before_seeding(self):
        self.ha.api.return_value.json.return_value = {"version": "2026.12.2"}
        with self.assertRaisesRegex(RuntimeError, "expected 2026.5.0"):
            with environment.environment("test", "2026.5.0"):
                self.fail("mismatched version must not yield")
        self.assert_clean("failed")
        self.assertEqual(self.report()["ha_version"], "2026.12.2")
        self.assertEqual(self.report()["image_digest"], self.image_digest)
        self.initialize.assert_not_called()

    def test_missing_registry_digest_is_reported_and_rejected(self):
        self.image.attrs["RepoDigests"] = []
        with self.assertRaisesRegex(RuntimeError, "no registry digest"):
            with environment.environment("test", "2026.5.0"):
                self.fail("missing digest must not yield")
        self.assert_clean("failed")
        self.assertEqual(self.report()["ha_version"], "2026.5.0")
        self.assertEqual(self.report()["image_id"], self.image_id)
        self.assertIsNone(self.report()["image_digest"])
        self.initialize.assert_not_called()


class ReaperAndLeftoverTests(unittest.TestCase):
    def test_reaper_is_disabled_unless_the_caller_chose(self):
        with patch.dict(os.environ, {}, clear=True):
            environment.disable_reaper()
            self.assertEqual(os.environ["TESTCONTAINERS_RYUK_DISABLED"], "true")
        with patch.dict(os.environ, {"TESTCONTAINERS_RYUK_DISABLED": "false"}):
            environment.disable_reaper()
            self.assertEqual(os.environ["TESTCONTAINERS_RYUK_DISABLED"], "false")

    def test_leftover_containers_are_reported_and_left_in_place(self):
        with (
            patch.object(
                environment.subprocess,
                "check_output",
                return_value="abc123  Up 5 minutes  serve\n",
            ) as listing,
            patch("builtins.print") as output,
            patch.object(environment.subprocess, "run") as run,
        ):
            environment.warn_leftovers()
        self.assertIn("label=area-hub-card.harness=true", listing.call_args.args[0])
        message = output.call_args.args[0]
        self.assertIn("abc123  Up 5 minutes  serve", message)
        self.assertIn("docker rm -f", message)
        run.assert_not_called()

    def test_no_leftovers_or_a_docker_error_prints_nothing(self):
        for outcome in (
            {"return_value": ""},
            {"side_effect": subprocess.CalledProcessError(1, "docker")},
        ):
            with (
                patch.object(environment.subprocess, "check_output", **outcome),
                patch("builtins.print") as output,
            ):
                environment.warn_leftovers()
            output.assert_not_called()
