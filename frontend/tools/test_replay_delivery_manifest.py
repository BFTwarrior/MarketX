"""Negative controls for the source-manifest completeness gate."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("manifest", Path(__file__).with_name("write-replay-delivery-manifest.py"))
manifest = importlib.util.module_from_spec(spec)
spec.loader.exec_module(manifest)


class ManifestCompletenessTests(unittest.TestCase):
    def test_rejects_unapproved_missing_file(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as directory:
            root = Path(directory)
            with self.assertRaisesRegex(RuntimeError, "Unapproved missing"):
                manifest.capture_rows(root, ["src/core.ts"], frozenset())

    def test_approved_missing_is_explicit(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as directory:
            root = Path(directory)
            rows = manifest.capture_rows(root, ["old.ts"], frozenset({"old.ts"}))
            self.assertEqual(rows, [{"path": "old.ts", "sha256": "DELETED"}])

    def test_rejects_baseline_digest_change(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as directory:
            baseline = Path(directory) / "baseline.json"
            baseline.write_text('{"files": []}', encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError, "Baseline digest"):
                manifest.read_baseline(baseline, "0" * 64)


if __name__ == "__main__":
    unittest.main()
