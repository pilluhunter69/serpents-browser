#!/bin/bash
# Usage: parts.sh pack           pack what this machine compiled into build/part
#        parts.sh join FOLDER    put the parts of all machines into the build folder
set -euxo pipefail
out=build/src/out/Default
case "$1" in
pack)
    # Everything this machine made, found by its date.
    (cd "$out" && find . -type f -newer "$OLDPWD/build/shard.stamp" ! -name '*.ninja' -print0) |
        tar --format=posix -C "$out" --null -T - -cf - | zstd -q -T0 -3 -o build/part/part.tar.zst
    ls -la build/part
    ;;
join)
    for part in "$2"/*/part.tar.zst; do
        dir="$(dirname "$part")"
        zstd -d -q --rm "$part" -o "$dir/part.tar"
        # Each machine has its own records of what it compiled. They are joined below.
        mkdir "$dir/records"
        tar -xf "$dir/part.tar" -C "$dir/records" --wildcards './.ninja_*'
        tar -xf "$dir/part.tar" -C "$out" --exclude='./.ninja_*'
        rm "$dir/part.tar"
    done
    python3 serpents/build/shards.py merge "$out" "$2"/*/records
    ;;
esac
