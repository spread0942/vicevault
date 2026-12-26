#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
CGO_ENABLED=0 go build -buildvcs=false -trimpath -o "$stage/worker" ./cmd/worker
chmod 0555 "$stage/worker"
cp containers/media-worker/Containerfile "$stage/"
/usr/bin/podman --remote=false build --layers --iidfile "$stage/id" -t localhost/vicevault-m0 "$stage"
mkdir -p runtime
install -m 600 "$stage/id" runtime/worker.id
