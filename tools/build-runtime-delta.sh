#!/usr/bin/env bash
# Runs on a trusted main push after the original images have passed the runtime tests.
set -Eeuo pipefail
base=${1:?}
revision=${2:?}
[[ "$revision" =~ ^[0-9a-f]{40}$ && "$base" =~ ^[0-9a-f]{40}$ && "$base" != "$revision" ]]
release=deploy/release-manifest.json
node deploy/scripts/release-manifest.mjs verify "$revision" "$release"
[[ ! -e deploy/runtime.delta.json && ! -e deploy/runtime.delta.gz ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
skip() {
  echo "Runtime delta skipped: $1. Use immutable registry digests."
  exit 0
}
old=()
new=()
for name in api worker admin; do
  tag="ghcr.io/tangwu88/saydianserver-$name:sha-"
  previous="$tag$base"
  if ! docker image inspect "$previous" >/dev/null 2>&1; then
    timeout 60 docker pull --quiet "$previous" || skip "no baseline $name"
  fi
  [[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$previous") == "$base" ]] || skip "unavailable baseline label"
  old+=("$previous")
  new+=("$tag$revision")
done

docker image save "${old[@]}" > "$work/base.tar"
docker image save "${new[@]}" > "$work/target.tar"
tool=tools/runtime_image_delta.py
python3 -B "$tool" catalog "$work/base.tar" "$work/catalog.json"
python3 -B "$tool" pack "$work/catalog.json" "$work/target.tar" "$release" "$work/patch.gz" > "$work/meta.json"
cat "$work/meta.json"
jq -e '.reused > 0 and .deltaBytes <= 8388608' "$work/meta.json" >/dev/null || skip 'no reuse or over 8 MiB'
hash=$(sha256sum "$work/target.tar" | cut -d' ' -f1)
[[ "$hash" == "$(jq -r .sha256 "$work/meta.json")" ]]
python3 -B "$tool" restore "$work/base.tar" "$work/patch.gz" "$release" "$hash" "$work/restored.tar"
cmp "$work/target.tar" "$work/restored.tar"
docker load --input "$work/restored.tar"
for name in api worker admin; do
  expected=$(jq -er --arg name "$name" '.images[$name].imageId' "$release")
  [[ $(docker image inspect -f '{{.Id}}' "ghcr.io/tangwu88/saydianserver-$name:sha-$revision") == "$expected" ]]
done
jq -c --arg revision "$revision" --arg base "$base" --arg digest "$(sha256sum "$work/patch.gz" | cut -d' ' -f1)" \
  '. + {revision:$revision,baseRevision:$base,deltaSha256:$digest}' "$work/meta.json" > deploy/runtime.delta.json
mv "$work/patch.gz" deploy/runtime.delta.gz
jq -c --argjson duration "$SECONDS" '. + {event:"runtime_delta_prepared",seconds:$duration}' deploy/runtime.delta.json
