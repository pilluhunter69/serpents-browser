#!/bin/bash
# Prepares a job: frees disk space and checks out the base project around this one.
set -euxo pipefail
. serpents/build/base.env
sudo rm -rf /usr/local/lib/android /usr/local/.ghcup /usr/lib/jvm /usr/lib/google-cloud-sdk \
    /usr/lib/dotnet /usr/share/dotnet /usr/share/swift /opt/hostedtoolcache/CodeQL &
git clone -q --depth 1 --recurse-submodules --shallow-submodules --branch "$LINUX_BASE_TAG" \
    https://github.com/ungoogled-software/ungoogled-chromium-portablelinux.git /tmp/base
cp -a /tmp/base/. .
rm -rf /tmp/base
wait
# Changed source files get the date this run started on, which is the same on all
# machines. Otherwise the last machine would compile everything once more.
echo "SERPENTS_TIME=$(date -d "$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" --jq .created_at)" +%s)" >> "$GITHUB_ENV"
df -h /
