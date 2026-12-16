"""Resolve harness selectors and validate the version reported by Home Assistant."""

import argparse
import json
import re
from pathlib import Path

VERSIONS = json.loads(Path(__file__).with_name("versions.json").read_text())
IMAGE_REPOSITORY = "ghcr.io/home-assistant/home-assistant"
_RELEASE = re.compile(r"(\d{4})\.(1[0-2]|[1-9])\.(0|[1-9]\d*)")


def release(value):
    match = _RELEASE.fullmatch(value) if isinstance(value, str) else None
    return tuple(map(int, match.groups())) if match else None


def select_version(value):
    selected = VERSIONS[value] if value in {"baseline", "current"} else value
    if selected == "stable":
        return selected
    parsed = release(selected)
    if parsed is None:
        raise argparse.ArgumentTypeError(
            "expected baseline, current, stable, or an exact HA release (e.g. 2026.12.2)"
        )
    if parsed < release(VERSIONS["baseline"]):
        raise argparse.ArgumentTypeError(f"HA must be at least {VERSIONS['baseline']}")
    return selected


def validate_version(requested, actual):
    parsed = release(actual)
    if parsed is None:
        raise RuntimeError(f"HA did not report a released version: {actual!r}")
    if parsed < release(VERSIONS["baseline"]):
        raise RuntimeError(f"HA reported {actual}; minimum is {VERSIONS['baseline']}")
    if requested != "stable" and actual != requested:
        raise RuntimeError(f"HA reported {actual}; expected {requested}")
    return actual
