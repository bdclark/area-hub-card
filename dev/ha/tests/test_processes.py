import signal
import unittest
from unittest.mock import Mock, patch

from processes import SHUTDOWN_GRACE_SECONDS, consume, terminate


class ProcessTests(unittest.TestCase):
    def test_waits_for_workers_even_after_the_immediate_cli_exits(self):
        child = Mock(pid=4321)
        child.poll.return_value = 0
        with (
            patch("processes.os.killpg") as kill,
            patch("processes.group_alive", side_effect=[True, True, False]),
            patch("processes.time.sleep") as sleep,
        ):
            terminate(child)
        kill.assert_called_once_with(4321, signal.SIGTERM)
        self.assertEqual(sleep.call_count, 2)
        child.wait.assert_called_once()

    def test_keeps_workers_alive_through_playwright_browser_close_deadline(self):
        self.assertGreater(SHUTDOWN_GRACE_SECONDS, 30)
        child = Mock(pid=4321)
        child.poll.return_value = 0
        with (
            patch("processes.os.killpg") as kill,
            patch("processes.group_alive", side_effect=[True, False]),
            patch("processes.time.monotonic", side_effect=[0, 31]),
            patch("processes.time.sleep"),
        ):
            terminate(child)
        kill.assert_called_once_with(4321, signal.SIGTERM)

    def test_forces_the_runner_group_to_exit_after_the_grace_period(self):
        child = Mock(pid=4321)
        with (
            patch("processes.os.killpg") as kill,
            patch("processes.group_alive", return_value=True),
            patch(
                "processes.time.monotonic", side_effect=[0, SHUTDOWN_GRACE_SECONDS + 1]
            ),
        ):
            terminate(child)
        kill.assert_called_with(4321, signal.SIGKILL)
        child.wait.assert_called_once()

    def test_interruption_forwards_to_and_reaps_the_owned_group(self):
        child = Mock(pid=4321)
        child.wait.side_effect = [KeyboardInterrupt(), 0]
        context = Mock()
        context.__enter__ = Mock(return_value=child)
        context.__exit__ = Mock(return_value=False)
        with (
            patch("processes.subprocess.Popen", return_value=context),
            patch("processes.group_alive", return_value=False),
            patch("processes.os.killpg") as kill,
        ):
            with self.assertRaises(KeyboardInterrupt):
                consume(["node", "serve.ts"], "/tmp")
        kill.assert_called_once_with(4321, signal.SIGTERM)
        self.assertEqual(child.wait.call_count, 2)
