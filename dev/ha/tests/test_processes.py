import signal
import subprocess
import unittest
from unittest.mock import Mock, patch

from processes import consume, terminate


class ProcessTests(unittest.TestCase):
    def test_kills_remaining_descendants_even_after_the_immediate_child_exits(self):
        child = Mock(pid=4321)
        with patch("processes.os.killpg") as kill:
            terminate(child)
        self.assertEqual(kill.call_args_list[0].args, (4321, signal.SIGTERM))
        self.assertEqual(kill.call_args_list[1].args, (4321, signal.SIGKILL))

    def test_forces_exit_after_the_grace_period(self):
        child = Mock(pid=4321)
        child.wait.side_effect = [subprocess.TimeoutExpired("node", 10), 0]
        with patch("processes.os.killpg") as kill:
            terminate(child)
        kill.assert_called_with(4321, signal.SIGKILL)
        self.assertEqual(child.wait.call_count, 2)

    def test_interruption_forwards_to_and_reaps_the_owned_group(self):
        child = Mock(pid=4321)
        child.wait.side_effect = [KeyboardInterrupt(), 0, 0]
        context = Mock()
        context.__enter__ = Mock(return_value=child)
        context.__exit__ = Mock(return_value=False)
        with (
            patch("processes.subprocess.Popen", return_value=context),
            patch("processes.os.killpg") as kill,
        ):
            with self.assertRaises(KeyboardInterrupt):
                consume(["node", "serve.ts"], "/tmp")
        self.assertEqual(kill.call_args_list[0].args, (4321, signal.SIGTERM))
        self.assertEqual(child.wait.call_count, 3)
