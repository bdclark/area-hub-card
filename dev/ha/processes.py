"""Own foreground child process groups, including browser and build descendants."""

import os
import signal
import subprocess


def terminate(child):
    try:
        os.killpg(child.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        child.wait(timeout=10)
    except subprocess.TimeoutExpired:
        pass
    finally:
        # The immediate child may exit before a descendant that ignores TERM.
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        child.wait()


def consume(command, root, environment=None):
    with subprocess.Popen(
        command, cwd=root, env=environment, start_new_session=True
    ) as child:
        try:
            code = child.wait()
        finally:
            # Reap descendants even if their immediate runner has already exited.
            terminate(child)
        if code:
            raise subprocess.CalledProcessError(code, command[0])
