#!/bin/sh
# Use committed inputs and keep BuildKit's per-build provenance with the platform image.
set -eu
tag=${1:?supply a local image tag}
platform=${2:?supply a target platform, e.g. linux/arm64}
revision=$(git log -1 --format=%H -- services/engine)
epoch=$(git log -1 --format=%ct -- services/engine)
git archive --mtime="@$epoch" HEAD:services/engine | docker buildx build --platform "$platform" \
  --provenance=mode=min --build-arg "SOURCE_DATE_EPOCH=$epoch" \
  --label "org.opencontainers.image.revision=$revision" --load -t "$tag" -
docker image inspect --platform "$platform" --format '{{.Id}}' "$tag"
