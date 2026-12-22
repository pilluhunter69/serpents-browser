#!/bin/bash
# Runs inside the build container. Usage: build.sh prepare|codegen|own|shard COUNT INDEX|merge PARTS_DIR|link|update
# Uses the functions of the ungoogled-chromium-portablelinux project, checked out at /repo.
set -euxo pipefail
SERPENTS=/repo/serpents
. /repo/scripts/shared.sh
setup_paths
shards() { python3 "$SERPENTS/build/shards.py" "$1" "$_out_dir" "${@:2}"; }
build_env() {
    export RUSTC_BOOTSTRAP=1
    export RUSTFLAGS="${RUSTFLAGS:-} -Clink-args=-Wl,-z,origin -Clink-args=-Wl,-rpath,\$ORIGIN/../lib"
    cd "$_src_dir"
}
case "$1" in
prepare)
    # Test build: skips the slow whole-program optimisation of release builds.
    cat >> /repo/flags.linux.gn <<'GN'
is_component_build=false
is_cfi=false
use_thin_lto=false
v8_symbol_level=0
GN
    fetch_sources false false ""
    apply_patches
    apply_domsub
    python3 "$SERPENTS/build/apply_patches.py" "$_src_dir"
    python3 "$SERPENTS/build/overlay.py" "$_src_dir"
    install_rustup
    write_gn_args
    fix_tool_downloading
    setup_toolchain
    gn_gen
    ;;
codegen)
    build_env
    shards codegen
    rc=0
    timeout -k 5m -s INT "${2:-13000}"s ninja -k 0 -C out/Default -f codegen.ninja serpents_codegen || rc=$?
    # When the time is up, the next machines make the rest themselves.
    if [ "$rc" = 124 ]; then echo "time is up, continuing with what is there"; else exit "$rc"; fi
    ;;
own)
    # Compiles only the files this project changes, so mistakes show up early.
    build_env
    ninja -C out/Default build.ninja
    targets="$(shards own)"
    ninja -k 0 -C out/Default $targets > /repo/build/own.log 2>&1 || echo "some of our own files do not compile"
    # Everything except the progress lines.
    grep -v '^\[' /repo/build/own.log | cut -c1-500 | head -n 1500 || true
    ;;
shard)
    build_env
    shards split "$2" "$3"
    touch /repo/build/shard.stamp
    sleep 1
    rc=0
    # Keep going after an error, so one run shows every mistake at once.
    timeout -k 5m -s INT 18000s ninja -k 0 -C out/Default -f shard.ninja serpents_shard > /repo/build/shard.log 2>&1 || rc=$?
    tail -n 5 /repo/build/shard.log
    grep -nE "^FAILED|error:|fatal error|ld.lld: error" /repo/build/shard.log | head -n 200 > /repo/build/errors.txt || true
    cd out/Default
    mkdir -p /repo/build/part
    find . -type f -newer /repo/build/shard.stamp ! -name '*.ninja' -print0 |
        tar --format=posix --null -T - -cf - | zstd -q -T0 -3 -o /repo/build/part/part.tar.zst
    cp /repo/build/errors.txt /repo/build/part/
    echo "ninja finished with code $rc"
    ;;
merge)
    for part in "$2"/*/part.tar.zst; do
        dir="$(dirname "$part")"
        zstd -d -q -c "$part" > "$dir/part.tar" && rm "$part"
        mkdir -p "$dir/records"
        tar -xf "$dir/part.tar" -C "$dir/records" --wildcards './.ninja_*'
        tar -xf "$dir/part.tar" -C "$_out_dir" --exclude='./.ninja_*'
        rm "$dir/part.tar"
    done
    shards merge "$2"/*/records
    ;;
link)
    build_env
    rc=0
    timeout -k 5m -s INT "${2:-17000}"s ninja -k 0 -C out/Default chrome > /repo/build/link.log 2>&1 || rc=$?
    tail -n 5 /repo/build/link.log
    grep -nE "^FAILED|error:|fatal error|ld.lld: error" /repo/build/link.log | head -n 300 > /repo/build/errors.txt || true
    echo "$rc" > /repo/build/link.status
    ;;
update)
    # Bring an earlier build tree up to date with the current patches.
    python3 "$SERPENTS/build/apply_patches.py" "$_src_dir"
    python3 "$SERPENTS/build/overlay.py" "$_src_dir"
    ;;
*) echo "unknown step $1"; exit 2 ;;
esac
