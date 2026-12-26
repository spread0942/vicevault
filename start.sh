#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
export GOCACHE="$PWD/.cache/go-build" GOPROXY=off GOTOOLCHAIN=local
mkdir -p bin
CGO_ENABLED=1 go build -buildvcs=false -o bin/vicevault ./cmd/vicevault
exe="$PWD/bin/vicevault"
if [ "${1:-}" = --demo ]; then
    [ "$#" = 1 ] || exit 2
    mkdir -p .cache/demo
    cd .cache/demo
    if [ ! -e footage ]; then
        mkdir -p footage/Neon/Live footage/Analog footage/Studio
        for clip in "Neon/Live/Session 01.mp4" "Neon/Live/Session 02.mkv" "Neon/Session 03.mov" "Analog/Session 04.webm" "Analog/Session 05.wmv" "Studio/Session 06.avi" "After Hours.mp4"; do
            touch "footage/$clip"
        done
    fi
    set -- "$PWD/footage"
fi
exec "$exe" "$@"
