#!/bin/bash
# Collects the files needed to run the browser into /tmp/serpents-linux.tar.zst.
set -euxo pipefail
out=build/src/out/Default
dir=/tmp/serpents-linux
rm -rf "$dir" && mkdir -p "$dir/locales"
for file in chrome chrome_crashpad_handler chrome_100_percent.pak chrome_200_percent.pak resources.pak \
    icudtl.dat v8_context_snapshot.bin snapshot_blob.bin libEGL.so libGLESv2.so libvk_swiftshader.so \
    libvulkan.so.1 vk_swiftshader_icd.json product_logo_48.png; do
    if [ -e "$out/$file" ]; then cp -L "$out/$file" "$dir/"; fi
done
strip --strip-unneeded "$dir/chrome" || true
cp "$out"/locales/{en-US,fi}*.pak "$dir/locales/"
if [ -d "$out/resources" ]; then cp -r "$out/resources" "$dir/"; fi
tar -C /tmp -cf - serpents-linux | zstd -q -T0 -10 -o /tmp/serpents-linux.tar.zst
ls -la /tmp/serpents-linux.tar.zst
