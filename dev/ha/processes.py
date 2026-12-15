"""Own foreground runner groups and allow detached browser cleanup to finish."""

import os
import signal
import subprocess
import time

# Playwright gives Chromium 30 seconds to close before killing its detached
# process group. Keep its workers alive through that bounded cleanup, even if
# the immediate CLI process exits before its workers do.
SHUTDOWN_GRACE_SECONDS = 40


def group_alive(identifier):
    try:
        os.killpg(identifier, 0)
    except ProcessLookupError:
        return False
    return True


def terminate(child):
    try:
        os.killpg(child.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    deadline = time.monotonic() + SHUTDOWN_GRACE_SECONDS
    while True:
        child.poll()  # Reap an exited immediate child so it cannot keep the group alive.
        if not group_alive(child.pid):
            break
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            break
        time.sleep(min(0.1, remaining))
    child.wait()


def consume(command, root, environment=None):
    with subprocess.Popen(
        command, cwd=root, env=environment, start_new_session=True
    ) as child:
        try:
            code = child.wait()
        finally:
            terminate(child)
        if code:
            raise subprocess.CalledProcessError(code, command[0])
