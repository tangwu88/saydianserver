"""Exercise the production restore path with synthetic releases and a fake Docker CLI."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS.parents[1] / "tools"))
import runtime_image_delta as delta
from runtime_image_delta_test import fixture

BASE, TARGET = "a" * 40, "b" * 40
DOCKER = r'''#!/usr/bin/env bash
set -eu
echo "$*" >>calls
if [[ "$1" == inspect ]]; then
  name=${4#saydian-global-global-}
  id=$(jq -r --arg n "${name%-1}" '.images[$n].imageId' state/release-manifest.json)
  echo "true ${RUNNING_ID:-$id}"
elif [[ "$1 $2" == "image inspect" ]]; then
  if [[ "$5" == ghcr.io/* ]]; then
    [[ -z "${UNTAGGED:-}" ]] || exit 1
    name=${5#ghcr.io/tangwu88/saydianserver-}
    jq -r --arg n "${name%%:*}" '.images[$n].imageId' state/release-manifest.json
  elif [[ -f loaded ]]; then
    echo "$5 ${LOADED_REVISION:-$TARGET}"
  else
    echo "$5 $BASE"
  fi
elif [[ "$1 $2" == "image save" ]]; then
  [[ $# == 5 && "$3" != "$4" && "$4" != "$5" && "$3" != "$5" ]]
  cat base.tar
elif [[ "$1 $2" == "load --input" ]]; then
  cmp target.tar "$3"
  if [[ -n "${LOAD_ERROR:-}" ]]; then exit 42; fi
  touch loaded
else
  exit 3
fi
'''


class LoadDeltaTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.source = self.root / "ci-stage"
        self.state = self.root / "state"
        self.state.mkdir()
        self.payload = self.source / "deploy"
        (self.payload / "scripts").mkdir(parents=True)
        shutil.copyfile(delta.__file__, self.payload / "scripts/runtime_image_delta.py")
        self.base = self.root / "base.tar"
        target = self.root / "target.tar"
        (self.state / "release-manifest.json").write_text(fixture(self.base, BASE))
        manifest = self.payload / "release-manifest.json"
        manifest.write_text(fixture(target, TARGET))
        self.patch = self.payload / "runtime.delta.gz"
        catalog = self.root / "catalog.json"
        delta.catalog(self.base, catalog)
        self.meta = delta.pack(catalog, target, manifest, self.patch)
        self.meta.update(baseRevision=BASE, revision=TARGET,
                         deltaSha256=hashlib.sha256(self.patch.read_bytes()).hexdigest())
        self.fake("docker", DOCKER)
        self.fake("df", "#!/bin/sh\necho 'disk info'; echo disk 0 0 16777216\n")
        self.fake("timeout", '#!/bin/sh\nshift 2\nexec "$@"\n')
        (self.source / "preflight-result.json").write_text('{"requiredBytes": 6442450944}')

    def fake(self, name, text):
        path = self.root / name
        path.write_text(text)
        path.chmod(0o700)

    def execute(self, status=0, loaded=False, **env):
        (self.payload / "runtime.delta.json").write_text(json.dumps(self.meta))
        result = subprocess.run(["bash", str(SCRIPTS / "load-runtime-delta.sh"),
                                 str(self.source), str(self.state), TARGET],
                                cwd=self.root, universal_newlines=True,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                env=dict(PATH=str(self.root) + os.pathsep + os.environ["PATH"],
                                         BASE=BASE, TARGET=TARGET, **env))
        self.assertEqual(result.returncode, status, result.stdout)
        self.assertEqual((self.root / "loaded").exists(), loaded)
        self.assertFalse(list(self.source.glob("delta-*")))
        self.assertEqual("runtime_delta_verified" in result.stdout, status == 0)

    def test_named_images(self):
        self.execute(loaded=True)
        self.assertIn("image save ghcr.io/", (self.root / "calls").read_text())

    def test_digest_only_images(self):
        self.execute(loaded=True, UNTAGGED="yes")
        self.assertIn("image save sha256:", (self.root / "calls").read_text())

    def test_moved_base(self):
        self.meta["baseRevision"] = "c" * 40
        self.execute(42)

    def test_missing_base_blob(self):
        fixture(self.base, BASE, b"missing")
        self.execute(42)

    def test_damaged_patch_cannot_fall_back(self):
        self.patch.write_bytes(self.patch.read_bytes()[:-1] + b"x")
        self.execute(1)

    def test_reject_wrong_target_hash(self):
        self.meta["sha256"] = "0" * 64
        self.execute(2)

    def test_refuse_oversize_patch(self):
        self.meta["deltaBytes"] = 8388609
        self.execute(1)

    def test_bad_target_length(self):
        self.meta["tarBytes"] += 1
        self.execute(1)

    def test_docker_error_cannot_signal_missing_base(self):
        self.execute(1, LOAD_ERROR="yes")

    def test_insufficient_disk(self):
        self.fake("df", "#!/bin/sh\necho 'disk info'; echo disk 0 0 4096\n")
        self.execute(1)

    def test_running_id_mismatch(self):
        self.execute(1, RUNNING_ID="wrong")

    def test_revision_mismatch_after_import(self):
        self.execute(1, loaded=True, LOADED_REVISION="wrong")


if __name__ == "__main__":
    unittest.main()
