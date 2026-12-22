#!/bin/bash
# Runs a step of build.sh inside the build container.
set -euo pipefail
exec docker run --rm -i -u "$(id -u):$(id -g)" -e ARCH=x86_64 -e SERPENTS_TIME -v "$PWD:/repo" \
    chromium-builder:trixie-slim bash /repo/serpents/build/linux/build.sh "$@"
