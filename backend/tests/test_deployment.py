"""Safety checks for the local deployment copy helper."""
import tempfile
import unittest
from pathlib import Path

from backend.app.storage import Storage, migrate
from deploy.local import hashes, prepare


class DeploymentCopyTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.source = Storage(root / "source/gallery.sqlite3", root / "source/media")
        migrate(self.source)
        (self.source.media / "private.jpg").write_bytes(b"private test bytes")
        self.destination = root / "copy"

    def test_copy_is_identical_and_never_overwrites(self):
        before = hashes(self.source.database.parent)
        prepare(self.destination, self.source)
        self.assertEqual(hashes(self.destination), before)
        self.assertEqual(hashes(self.source.database.parent), before)
        with self.assertRaises(FileExistsError):
            prepare(self.destination, self.source)
        (self.destination / "media/private.jpg").unlink()
        self.assertEqual(hashes(self.source.database.parent), before)

    def test_empty_storage_and_active_journal_refusal(self):
        prepare(self.destination, None)
        self.assertEqual(list(self.destination.iterdir()), [self.destination / "media"])
        Path(str(self.source.database) + "-journal").write_bytes(b"active")
        with self.assertRaisesRegex(ValueError, "WAL/journal"):
            prepare(self.destination.parent / "unsafe", self.source)
        self.assertFalse((self.destination.parent / "unsafe/gallery.sqlite3").exists())

    def test_overlapping_storage_is_rejected_before_copy(self):
        with self.assertRaisesRegex(ValueError, "overlap"):
            prepare(self.source.media / "copy", self.source)
        self.assertFalse((self.source.media / "copy").exists())
