#!/bin/bash
# Downloads a build result to a folder. Usage: fetch.sh RUN NAME FOLDER
# Large downloads are sometimes cut off without an error, so this checks the
# files and tries again. NAME can be a pattern such as "part-*".
set -euo pipefail

# Archives can be tested. The pieces of a Windows source tree have their size next to them.
is_complete() {
    find "$1" -name '*.zst' -print0 | xargs -0 -r -n 1 zstd -tq || return 1
    for size in "$1"/*/size; do
        [ ! -f "$size" ] || [ "$(stat -c %s "$(dirname "$size")/piece")" = "$(cat "$size")" ] || return 1
    done
}

for try in 1 2 3 4 5; do
    rm -rf "$3"
    if gh run download "$1" --repo "$GITHUB_REPOSITORY" --pattern "$2" --dir "$3" && is_complete "$3"; then
        # With a pattern, every result gets a folder of its own.
        case "$2" in *'*'*) ;; *) [ -d "$3/$2" ] && mv "$3/$2"/* "$3/" && rmdir "$3/$2" ;; esac
        exit 0
    fi
    echo "::warning::$2 did not arrive in one piece, trying again"
    sleep $((try * 20))
done
exit 1
