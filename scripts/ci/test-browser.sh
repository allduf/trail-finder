#!/usr/bin/env bash
# The test browser on a test machine: bash scripts/ci/test-browser.sh webkit [chromium]
# One place for what every job of phone-test.yml and visual-check.yml did in its own copy, and quicker (alex 2027-01-02):
# the browser's system files (about 215 MB for WebKit, 38 s of a 55 s step) come from the copy that
# .github/workflows/test-browser.yml saves on main each week, when the job restored it into /tmp/tf-apt-debs. Ubuntu
# only sends the ones that changed since. With no saved copy everything is downloaded, as before.
#
# What the mirror lines are for:
#  - 2026-11-11: the runner's Ubuntu mirror (azure.archive.ubuntu.com) stopped sending files and the install hung until
#    the 25 min limit, twice. The files come from the main Ubuntu mirror, and apt gives up on a dead download after 15 s
#    and tries again, not 20 s per file forever.
#  - 2026-11-18: runners came up on us-east-2.ec2.archive.ubuntu.com (about 1 small file a second), so every regional
#    mirror name is switched. Newer runners list mirrors through "mirror+file:/etc/apt/apt-mirrors.txt": rewritten too.
#  - 2026-11-19: archive.ubuntu.com itself crawled: apt update took 15 min, and one failed download of a
#    command-not-found list failed the whole install. Neither the translations nor those lists are needed.
set -euo pipefail
[ $# -ge 1 ] || { echo "Which browser? webkit, chromium or both"; exit 2; }
PLAYWRIGHT=1.48.2   # also in the cache keys of the workflows: change them together
DEBS=/tmp/tf-apt-debs

sudo sed -i -E 's#http://[a-z0-9.-]+\.archive\.ubuntu\.com/ubuntu#http://archive.ubuntu.com/ubuntu#g; s#mirror\+file:/etc/apt/apt-mirrors\.txt#http://archive.ubuntu.com/ubuntu/#g' /etc/apt/sources.list.d/*.sources /etc/apt/sources.list 2>/dev/null || true
[ -f /etc/apt/apt-mirrors.txt ] && echo "http://archive.ubuntu.com/ubuntu/" | sudo tee /etc/apt/apt-mirrors.txt >/dev/null || true
grep -h "^URIs\|^deb " /etc/apt/sources.list.d/*.sources /etc/apt/sources.list 2>/dev/null | sort -u || true
printf 'Acquire::http::Timeout "15";\nAcquire::Retries "3";\n' | sudo tee /etc/apt/apt.conf.d/99tf-timeout >/dev/null
printf 'Acquire::Languages "none";\nAcquire::IndexTargets::deb::CNF::DefaultEnabled "false";\n' | sudo tee /etc/apt/apt.conf.d/99tf-lean >/dev/null
# Downloaded system files are kept in, and taken from, a folder the job can save and restore.
echo "Saved system files: $(ls "$DEBS"/*.deb 2>/dev/null | wc -l)"
mkdir -p "$DEBS/partial"
printf 'Dir::Cache::Archives "%s";\nAPT::Keep-Downloaded-Packages "true";\n' "$DEBS" | sudo tee /etc/apt/apt.conf.d/99tf-debs >/dev/null

npm install --no-save --no-package-lock "playwright@$PLAYWRIGHT"
npx playwright install --with-deps "$@" 2>&1 | tee /tmp/tf-browser-install.log
# For the job that saves the folder: everything readable, nothing half downloaded.
sudo rm -rf "$DEBS/partial" "$DEBS/lock"
sudo chmod -R a+rX "$DEBS"
