#!/usr/bin/env bash
# Called by deploy-unified under the existing release lock, after preflight.
# Only a missing baseline can return 42. Never switch services here.
set -Eeuo pipefail
umask 077
source_dir=$1
state_dir=$2
revision=$3
payload="$source_dir/deploy"
patch="$payload/runtime.delta.gz"
meta="$payload/runtime.delta.json"
manifest="$payload/release-manifest.json"
previous="$state_dir/release-manifest.json"
start=$SECONDS
trap 'echo "Runtime delta failed at line $LINENO. No service switch." >&2; exit 1' ERR
miss() { echo "Runtime delta miss: $1"; exit 42; }
fail() { echo "Runtime delta rejected: $1" >&2; exit 1; }

[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid revision'
jq -se --arg revision "$revision" '
  def positive: type == "number" and floor == . and . > 0;
  length == 1 and (.[0] |
    .revision == $revision and (.baseRevision | test("^[a-f0-9]{40}$")) and
    (.deltaSha256 | test("^[a-f0-9]{64}$")) and (.sha256 | test("^[a-f0-9]{64}$")) and
    (.deltaBytes | positive) and .deltaBytes <= 8388608 and
    (.tarBytes | positive) and .tarBytes <= 2147483648 and
    (.reused | positive) and (.blobs | positive) and .reused <= .blobs)
' "$meta" >/dev/null
[[ $(jq -er .revision "$manifest") == "$revision" ]] || fail 'manifest revision mismatch'
[[ $(wc -c < "$patch") -eq $(jq -r .deltaBytes "$meta") ]] || fail 'patch length mismatch'
[[ $(sha256sum "$patch" | cut -d' ' -f1) == "$(jq -r .deltaSha256 "$meta")" ]] || fail 'patch hash mismatch'
base=$(jq -er .baseRevision "$meta")
installed=$(jq -er .revision "$previous")
[[ "$installed" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid installed revision'
[[ "$installed" == "$base" ]] || miss 'different installed revision'

# Prefer the exact release tags for a named multi-image OCI index. A digest
# pull may not have left a tag, in which case export by the verified ID.
images=()
identity='{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}'
for name in api worker admin; do
  id=$(jq -er --arg name "$name" '.images[$name].imageId' "$previous")
  [[ "$id" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "invalid $name image ID"
  active=$(docker inspect -f '{{.State.Running}} {{.Image}}' "saydian-global-global-$name-1")
  [[ "$active" == "true $id" ]] || fail "$name differs from installed release"
  [[ $(docker image inspect -f "$identity" "$id") == "$id $base" ]] || fail "wrong $name baseline"
  tag="ghcr.io/tangwu88/saydianserver-$name:sha-$base"
  if [[ $(docker image inspect -f '{{.Id}}' "$tag" 2>/dev/null || true) == "$id" ]]; then
    images+=("$tag")
  else
    images+=("$id")
  fi
done

# Keep the backup, restore, runtime and 5 GiB reserve from unified preflight.
required=$(jq -er .requiredBytes "$source_dir/preflight-result.json")
free_kb=$(df -Pk "$source_dir" | awk 'NR==2 {print $4}')
[[ "$required" =~ ^[0-9]+$ && "$free_kb" =~ ^[0-9]+$ ]] || fail 'space check unavailable'
tar_bytes=$(jq -er .tarBytes "$meta")
(( free_kb * 1024 >= required + 2147483648 + tar_bytes )) || {
  echo 'Insufficient disk for runtime delta staging.' >&2
  exit 1
}
work=$(mktemp -d "$source_dir/delta-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
timeout --kill-after=10s 240 docker image save "${images[@]}" | head -c 2147483649 > "$work/base.tar"
saved=$SECONDS
python=python3
if command -v python3.9 >/dev/null; then python=python3.9; fi
timeout --kill-after=10s 240 "$python" -B "$payload/scripts/runtime_image_delta.py" restore \
  "$work/base.tar" "$patch" "$manifest" "$(jq -er .sha256 "$meta")" "$work/target.tar" || {
  result=$?
  if [[ "$result" == 42 ]]; then miss 'base blob unavailable'; fi
  exit "$result"
}
[[ $(wc -c < "$work/target.tar") -eq "$tar_bytes" ]] || fail 'target length mismatch'
restored=$SECONDS
timeout --kill-after=10s 600 docker load --input "$work/target.tar"
for name in api worker admin; do
  id=$(jq -er --arg name "$name" '.images[$name].imageId' "$manifest")
  [[ $(docker image inspect -f "$identity" "$id") == "$id $revision" ]] || fail "wrong $name after load"
done
jq -c --argjson save "$((saved-start))" --argjson restore "$((restored-saved))" \
  --argjson load "$((SECONDS-restored))" \
  '{event:"runtime_delta_verified",revision,baseRevision,deltaBytes,tarBytes,reused,blobs,
    saveSeconds:$save,restoreSeconds:$restore,loadSeconds:$load}' "$meta"
