"""Build and restore bounded OCI deltas. The caller supplies a trusted release manifest."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import tarfile
import tempfile
from contextlib import contextmanager

MAX_TAR = 2 * 1024**3
MAX_HEADER = 1024**2
HEX = r"[0-9a-f]{64}"


class MissingBaseBlob(ValueError):
    """Only an absent base blob allows fallback to a registry pull."""


def require(valid, message):
    if not valid:
        raise ValueError(message)


def transfer(source, length, sink):
    require(0 <= length <= MAX_TAR, "invalid range")
    while length:
        block = source.read(min(length, 1024**2))
        require(block, "short read")
        sink(block)
        length -= len(block)


def sha256(stream, length):
    digest = hashlib.sha256()
    transfer(stream, length, digest.update)
    return digest.hexdigest()


@contextmanager
def fresh_output(path):
    # Link only a completed file, never replace an existing archive.
    with tempfile.NamedTemporaryFile(dir=path.parent) as stage:
        yield stage
        stage.flush()
        os.link(stage.name, path)


def inventory(path, release=None):
    """Index verified compressed blob bytes, not uncompressed layer diff IDs."""
    require(0 < path.stat().st_size <= MAX_TAR, "unexpected tar size")
    blobs = {}
    names = set()
    with tarfile.open(path, "r:") as archive:
        for item in archive:
            require(item.name not in names and not item.sparse, "duplicate or sparse entry")
            names.add(item.name)
            if item.isdir() and item.name in ("blobs", "blobs/sha256"):
                continue
            require(item.isreg(), "unsupported tar entry")
            if item.name in ("index.json", "manifest.json", "oci-layout"):
                require(0 < item.size <= MAX_HEADER, "invalid metadata size")
                continue
            match = re.fullmatch("blobs/sha256/(" + HEX + ")", item.name)
            require(match and item.size > 0, "unexpected blob")
            key = match.group(1)
            with archive.extractfile(item) as source:
                require(sha256(source, item.size) == key, "corrupt blob")
            blobs[key] = (item.offset_data, item.size)
        require(blobs and {"index.json", "oci-layout"} <= names, "not an OCI archive")
        if release:
            verify_release(archive, blobs, json.loads(release.read_bytes()))
    return blobs


def verify_release(archive, blobs, metadata):
    revision = metadata["revision"]
    require(re.fullmatch("[0-9a-f]{40}", revision), "invalid revision")
    require(set(metadata["images"]) == {"api", "worker", "admin"}, "missing image")
    expected = {}
    for image in metadata["images"].values():
        ref, digest = image["ref"].split("@")
        require(image["imageId"] == digest, "incorrect image digest")
        expected[ref + ":sha-" + revision] = digest

    def check(descriptor):
        algorithm, key = descriptor["digest"].split(":")
        require(algorithm == "sha256" and key in blobs and
                blobs[key][1] == descriptor["size"], "missing or mismatched blob")
        return "blobs/sha256/" + key

    with archive.extractfile("index.json") as source:
        entries = json.load(source)["manifests"]
    require(len(entries) == 3 and len(expected) == 3, "unexpected image count")
    for entry in entries:
        tag = entry["annotations"]["io.containerd.image.name"]
        require(expected.pop(tag, None) == entry["digest"], "wrong release")
        manifest = check(entry)
        require(entry["size"] <= MAX_HEADER, "image metadata too large")
        with archive.extractfile(manifest) as source:
            image = json.load(source)
        check(image["config"])
        for layer in image["layers"]:
            check(layer)


def catalog(base, output):
    """Only these hashes need to be available on the build host."""
    keys = sorted(inventory(base))
    data = json.dumps(keys).encode()
    require(len(data) <= MAX_HEADER, "catalog too large")
    with fresh_output(output) as stage:
        stage.write(data)
    return dict(blobs=len(keys), catalogBytes=len(data))


def pack(catalog, target, release, output):
    require(catalog.stat().st_size <= MAX_HEADER, "catalog too large")
    keys = json.loads(catalog.read_bytes())
    require(isinstance(keys, list) and keys and all(
        isinstance(k, str) and re.fullmatch(HEX, k) for k in keys), "invalid catalog")
    old = set(keys)
    new = inventory(target, release)
    copies = sorted((offset, key) for key, (offset, size) in new.items() if key in old)
    size = target.stat().st_size
    header = json.dumps({"v": 1, "size": size, "copies": copies}).encode() + b"\n"
    require(len(header) <= MAX_HEADER, "header too large")
    with target.open("rb") as source, fresh_output(output) as stage:
        trusted_hash = sha256(source, size)
        source.seek(0)
        with gzip.GzipFile(fileobj=stage, mode="wb", compresslevel=1, mtime=0, filename="") as out:
            out.write(header)
            for offset, key in copies:
                transfer(source, offset - source.tell(), out.write)
                source.seek(new[key][1], 1)
            transfer(source, size - source.tell(), out.write)
    return dict(sha256=trusted_hash, tarBytes=size, deltaBytes=output.stat().st_size,
                reused=len(copies), blobs=len(new))


def restore(base, delta, release, expected_hash, output):
    # The expected hash and manifest must come from the trusted build, not the delta.
    require(re.fullmatch(HEX, expected_hash), "invalid target SHA-256")
    old = inventory(base)
    with base.open("rb") as source, gzip.open(delta, "rb") as patch, fresh_output(output) as stage:
        line = patch.readline(MAX_HEADER + 1)
        require(len(line) <= MAX_HEADER and line.endswith(b"\n"), "invalid header")
        header = json.loads(line)
        size = header["size"]
        require(header["v"] == 1 and type(size) is int and 0 < size <= MAX_TAR, "invalid delta")
        for offset, key in header["copies"]:
            require(isinstance(key, str) and re.fullmatch(HEX, key), "invalid copy digest")
            if key not in old:
                raise MissingBaseBlob("base blob unavailable")
            start, length = old[key]
            require(type(offset) is int and stage.tell() <= offset <= size - length,
                    "invalid copy offset")
            transfer(patch, offset - stage.tell(), stage.write)
            source.seek(start)
            transfer(source, length, stage.write)
        transfer(patch, size - stage.tell(), stage.write)
        require(not patch.read(1), "trailing patch data")
        stage.seek(0)
        require(sha256(stage, size) == expected_hash, "target SHA-256 mismatch")
        inventory(Path(stage.name), release)
    return dict(sha256=expected_hash, tarBytes=size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action")
    commands.required = True
    for name in ("catalog", "pack", "restore"):
        command = commands.add_parser(name)
        command.add_argument("catalog" if name == "pack" else "base", type=Path)
        if name != "catalog":
            command.add_argument("target" if name == "pack" else "delta", type=Path)
            command.add_argument("release", type=Path, help="trusted target release-manifest.json")
        if name == "restore":
            command.add_argument("expected_hash", help="trusted target tar SHA-256")
        command.add_argument("output", type=Path)
    args = vars(parser.parse_args())
    run = {"catalog": catalog, "pack": pack, "restore": restore}[args.pop("action")]
    try:
        print(json.dumps(run(**args)))
    except MissingBaseBlob as error:
        parser.exit(42, str(error) + "\n")
    except (ValueError, KeyError, TypeError, OSError, EOFError, tarfile.TarError) as error:
        parser.error(str(error))
