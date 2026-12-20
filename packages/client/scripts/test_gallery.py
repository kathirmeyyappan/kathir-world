import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import gallery


class GalleryUpload(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.enterContext(patch.object(gallery, "GUIDE", root))
        self.enterContext(patch.object(tempfile, "tempdir", str(root)))
        self.old = root / "gallery/old.jpg"
        self.old.parent.mkdir()
        self.old.write_bytes(b"local")
        self.zip = root / "photos.zip"
        with zipfile.ZipFile(self.zip, "w") as archive:
            archive.writestr("places/new.jpg", b"new")
        self.release = {"gallery.old.jpg": b"old", "modes.old-thumb.jpg": b"thumb"}
        self.changes = []
        self.enterContext(patch.object(subprocess, "run", self.gh))

    def gh(self, cmd, **kwargs):
        self.assertEqual(cmd[:2], ["gh", "release"])
        self.assertEqual(cmd[3], "gallery")
        if cmd[2] == "view":
            assets = [{"name": k, "size": len(v)} for k, v in self.release.items()]
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"assets": assets}))
        if cmd[2] == "upload":
            for path in cmd[cmd.index("--clobber") + 1 :]:
                self.changes.append(("upload", Path(path).name))
                self.release[Path(path).name] = Path(path).read_bytes()
        elif cmd[2] == "delete-asset":
            self.changes.append(("delete", cmd[4]))
            del self.release[cmd[4]]
        else:
            self.fail(cmd)

    def upload(self, *args):
        with patch("sys.argv", ["gallery.py", "upload", *map(str, args)]):
            gallery.main()

    def test_zip_without_deletions_keeps_local_sync(self):
        self.upload(self.zip)
        self.assertEqual(self.release["gallery.old.jpg"], b"local")
        self.assertEqual(self.release["places.new.jpg"], b"new")
        self.assertIn("modes.old-thumb.jpg", self.release)

    def test_upload_before_delete_and_retry(self):
        args = [self.zip, "--delete", "gallery/old.jpg", "modes.old-thumb.jpg", "--delete", "gallery.old.jpg"]
        self.upload(*args)
        self.upload(*args)
        self.upload()
        self.assertEqual(self.release, {"places.new.jpg": b"new"})
        self.assertEqual(
            self.changes,
            [("upload", "places.new.jpg"), ("delete", "gallery.old.jpg"), ("delete", "modes.old-thumb.jpg")],
        )
        self.assertFalse(self.old.exists())
        self.assertEqual(next(gallery.GUIDE.glob("gallery-removed-*/gallery.old.jpg")).read_bytes(), b"local")

    def test_delete_only_leaves_other_local_changes_alone(self):
        self.upload("--delete", "modes/old-thumb.jpg")
        self.assertEqual(self.changes, [("delete", "modes.old-thumb.jpg")])
        self.assertEqual(self.old.read_bytes(), b"local")

    def test_conflict_and_invalid_targets_fail_before_changes(self):
        for name in ["places/new.jpg", "other/file.jpg", "gallery/../file.jpg", "gallery/*.jpg", "gallery/old"]:
            with self.subTest(name=name), self.assertRaises(SystemExit):
                self.upload(self.zip, "--delete", "gallery/old.jpg", name)
        self.assertFalse((gallery.GUIDE / "places/new.jpg").exists())
        self.assertEqual(self.changes, [])

    def test_empty_zip_cannot_trigger_deletion(self):
        with zipfile.ZipFile(self.zip, "w") as archive:
            archive.writestr("gallery/", b"")
        with self.assertRaises(SystemExit):
            self.upload(self.zip, "--delete", "gallery/old.jpg")
        self.assertEqual(self.changes, [])

    def test_failed_upload_keeps_old_assets(self):
        def fail(cmd, **kwargs):
            if cmd[2] == "upload":
                raise subprocess.CalledProcessError(1, cmd)
            return self.gh(cmd, **kwargs)

        with patch.object(subprocess, "run", fail), self.assertRaises(subprocess.CalledProcessError):
            self.upload(self.zip, "--delete", "gallery/old.jpg")
        self.assertEqual(self.changes, [])
        self.assertTrue(self.old.exists())
