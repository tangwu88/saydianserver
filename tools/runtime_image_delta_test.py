"""Offline fixtures. Run with python3 -B tools/runtime_image_delta_test.py."""
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

from runtime_image_delta import catalog, pack, restore


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fixture(path, revision, shared=b"shared layer"):
    entries = {"oci-layout": b'{"imageLayoutVersion":"1.0.0"}'}
    index = []
    images = {}

    def blob(data):
        key = digest(data)
        entries["blobs/sha256/" + key] = data
        return {"digest": "sha256:" + key, "size": len(data)}

    for name in ("api", "worker", "admin"):
        ref = "example.invalid/" + name
        image = {"config": blob((name + revision).encode()), "layers": [blob(shared)]}
        item = blob(json.dumps(image).encode())
        item["annotations"] = {"io.containerd.image.name": ref + ":sha-" + revision}
        index.append(item)
        images[name] = {"ref": ref + "@" + item["digest"], "imageId": item["digest"]}
    entries["index.json"] = json.dumps({"manifests": index}).encode()
    with tarfile.open(path, "w") as archive:
        for name, data in entries.items():
            member = tarfile.TarInfo(name)
            member.size = len(data)
            archive.addfile(member, io.BytesIO(data))
    return json.dumps({"revision": revision, "images": images})


class DeltaTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.base, self.target, self.release, self.patch, self.out, self.catalog = (
            self.root / name for name in ("base", "target", "release", "patch", "out", "catalog"))
        fixture(self.base, "a" * 40)
        self.release.write_text(fixture(self.target, "b" * 40))
        self.hash = digest(self.target.read_bytes())
        catalog(self.base, self.catalog)
        self.info = pack(self.catalog, self.target, self.release, self.patch)

    def recover(self):
        return restore(self.base, self.patch, self.release, self.hash, self.out)

    def rejected(self, message):
        with self.assertRaisesRegex(ValueError, message):
            self.recover()
        self.assertFalse(self.out.exists())

    def test_exact_and_no_clobber(self):
        self.assertEqual(self.info["reused"], 1)
        self.assertEqual(self.info["sha256"], self.hash)
        self.recover()
        self.assertEqual(self.out.read_bytes(), self.target.read_bytes())
        with self.assertRaises(FileExistsError):
            self.recover()

    def test_missing_layer(self):
        fixture(self.base, "c" * 40, b"different")
        self.rejected("unavailable")

    def test_corrupt_blob(self):
        self.base.write_bytes(self.base.read_bytes().replace(b"shared layer", b"broken layer"))
        self.rejected("corrupt blob")

    def test_damaged_delta(self):
        data = gzip.decompress(self.patch.read_bytes())
        self.patch.write_bytes(gzip.compress(data[:-1]))
        self.rejected("short read")
        self.patch.write_bytes(gzip.compress(data + b"x"))
        self.rejected("trailing")
        self.patch.write_bytes(gzip.compress(data[:-1] + b"x"))
        self.rejected("SHA-256 mismatch")

    def test_invalid_offset(self):
        line, body = gzip.decompress(self.patch.read_bytes()).split(b"\n", 1)
        header = json.loads(line)
        header["copies"][0][0] = -1
        self.patch.write_bytes(gzip.compress(json.dumps(header).encode() + b"\n" + body))
        self.rejected("invalid copy offset")

    def test_different_revision_and_digest(self):
        original = self.release.read_text()
        self.release.write_text(original.replace("b" * 40, "c" * 40))
        self.rejected("wrong release")
        self.release.write_text(original)
        self.hash = "0" * 64
        self.rejected("SHA-256 mismatch")


if __name__ == "__main__":
    unittest.main()
