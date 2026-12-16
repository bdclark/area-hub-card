import argparse
import unittest

from versions import VERSIONS, select_version, validate_version


class VersionTests(unittest.TestCase):
    def test_baseline_stays_pinned_and_current_tracks_stable(self):
        self.assertEqual(VERSIONS["baseline"], "2026.5.0")
        self.assertEqual(select_version("baseline"), "2026.5.0")
        self.assertEqual(select_version("current"), "stable")
        self.assertEqual(select_version("stable"), "stable")

    def test_explicit_release_is_preserved(self):
        self.assertEqual(select_version("2026.12.2"), "2026.12.2")

    def test_invalid_and_unsupported_selectors_are_rejected(self):
        for value in [
            "latest",
            "dev",
            "2026.13.1",
            "2026.00.0",
            "2026.12",
            "2026.5.0b1",
            "2026.4.9",
        ]:
            with (
                self.subTest(value=value),
                self.assertRaises(argparse.ArgumentTypeError),
            ):
                select_version(value)

    def test_stable_uses_the_reported_release(self):
        self.assertEqual(validate_version("stable", "2026.12.2"), "2026.12.2")

    def test_exact_releases_must_match(self):
        self.assertEqual(validate_version("2026.5.0", "2026.5.0"), "2026.5.0")
        with self.assertRaisesRegex(RuntimeError, "expected 2026.5.0"):
            validate_version("2026.5.0", "2026.12.2")

    def test_stable_must_report_a_supported_release(self):
        for value in [None, "", "stable", "2026.12.0b1", "2026.4.9"]:
            with self.subTest(value=value), self.assertRaises(RuntimeError):
                validate_version("stable", value)
