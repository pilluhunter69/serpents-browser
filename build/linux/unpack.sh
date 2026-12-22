#!/bin/bash
# Loads the build container and unpacks the source tree downloaded to /tmp/down.
set -euxo pipefail
zstd -d -q -c /tmp/down/image.tar.zst | docker load
mv /tmp/down/image.tar.zst /tmp/image.tar.zst
zstd -d -q -c /tmp/down/tree.tar.zst | tar -xf -
rm /tmp/down/tree.tar.zst
df -h /
