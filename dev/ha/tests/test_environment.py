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


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        self.directory = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(environment, "ROOT", Path(self.directory)))
        self.enterContext(patch("builtins.print"))
        self.enterContext(patch.dict(os.environ, {"DOCKER_HOST": "unix:///unused"}))
        self.enterContext(patch.object(environment, "consume"))
        self.prepare = self.enterContext(patch.object(environment, "prepare"))
        self.inspect = self.enterContext(
            patch.object(environment.subprocess, "check_output", return_value="")
        )
        self.ha = MagicMock()
        self.ha.get_wrapped_container.return_value = SimpleNamespace(
            id="owned-container"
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

    def test_failed_startup_checks_any_container_created_before_failure(self):
        self.ha.__enter__.side_effect = RuntimeError("onboarding failed")
        with self.assertRaisesRegex(RuntimeError, "onboarding failed"):
            with environment.environment("test", "2026.5.0"):
                self.fail("failed startup must not yield")
        self.assert_clean("failed")
        self.assertEqual(self.report()["container_id"], "owned-container")
        self.inspect.assert_called_once()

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
