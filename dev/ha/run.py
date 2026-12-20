"""Run the disposable Home Assistant harness in test or interactive serve mode."""

import argparse
import os
import signal
import subprocess
import sys

from environment import ROOT, environment
from processes import consume
from versions import select_version

# The browser Playwright projects; `serve` launches its own browser.
BROWSERS = ("chromium", "firefox", "webkit")


def browser_installed(browser):
    """Whether Playwright's build of the browser is installed.

    Checked before HA starts so a missing optional browser fails in a second,
    not after startup. Chromium is not checked: headless runs may use only its
    headless shell, which has another path.
    """
    if browser == "chromium":
        return True
    script = (
        "const { existsSync } = require('node:fs');"
        "const path = require('@playwright/test')[process.argv[1]].executablePath();"
        "process.exit(existsSync(path) ? 0 : 1);"
    )
    return (
        subprocess.run(
            ["node", "-e", script, browser], cwd=ROOT, check=False
        ).returncode
        == 0
    )


def named_projects(arguments):
    """The Playwright projects named by `--project NAME` or `--project=NAME`."""
    names = []
    for index, argument in enumerate(arguments):
        if argument.startswith("--project="):
            names.append(argument.split("=", 1)[1])
        elif argument == "--project" and index + 1 < len(arguments):
            names.append(arguments[index + 1])
    return names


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
    parser.add_argument(
        "--browser",
        choices=BROWSERS,
        help="chromium (default), firefox, or webkit; install the browser first",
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
    projects = named_projects(arguments)
    if options.browser and any(
        project in BROWSERS and project != options.browser for project in projects
    ):
        parser.error("--browser and the Playwright --project name different browsers")
    browser = options.browser or "chromium"
    if not browser_installed(browser):
        parser.exit(
            1,
            f"Playwright's {browser} is not installed; run: npx playwright install {browser}\n",
        )
    for name in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(name, lambda number, _frame: sys.exit(128 + number))
    with environment(options.mode, options.ha) as session:
        if options.mode == "test":
            if not any(
                arg == "--project" or arg.startswith("--project=") for arg in arguments
            ):
                arguments = [f"--project={browser}", *arguments]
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
            command,
            ROOT,
            {
                **os.environ,
                "HA_HARNESS_SESSION": str(session.descriptor),
                "HA_HARNESS_BROWSER": browser,
            },
        )


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode if error.returncode > 0 else 128 - error.returncode)
    except KeyboardInterrupt:
        sys.exit(130)
