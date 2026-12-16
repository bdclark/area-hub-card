"""Run the disposable Home Assistant harness in test or interactive serve mode."""

import argparse
import os
import signal
import subprocess
import sys

from environment import ROOT, environment
from processes import consume
from versions import select_version


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["test", "serve"])
    parser.add_argument(
        "--ha",
        type=select_version,
        default="baseline",
        metavar="VERSION",
        help="baseline (default), current/stable, or an exact release such as 2026.12.2",
    )
    # Only arguments after the separator belong to Playwright. Keep harness
    # options usable after the mode, including through npm's argument forwarding.
    separator, arguments = False, []
    argv = sys.argv[1:]
    if "--" in argv:
        index = argv.index("--")
        argv, arguments, separator = argv[:index], argv[index + 1 :], True
    options = parser.parse_args(argv)
    if options.mode == "serve" and separator:
        parser.error("serve does not accept Playwright test arguments")
    for name in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(name, lambda number, _frame: sys.exit(128 + number))
    with environment(options.mode, options.ha) as session:
        if options.mode == "test":
            if not any(
                arg == "--project" or arg.startswith("--project=") for arg in arguments
            ):
                arguments = ["--project=chromium", *arguments]
            command = [
                "node",
                "node_modules/@playwright/test/cli.js",
                "test",
                "--config=e2e/ha/playwright.config.ts",
                f"--output={session.output / 'browser'}",
                *arguments,
            ]
        else:
            print(
                f"Opening {session.url}; close the browser or press Ctrl-C to stop.",
                flush=True,
            )
            command = ["node", "--experimental-strip-types", "dev/ha/serve.ts"]
        consume(
            command, ROOT, {**os.environ, "HA_HARNESS_SESSION": str(session.descriptor)}
        )


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode if error.returncode > 0 else 128 - error.returncode)
    except KeyboardInterrupt:
        sys.exit(130)
