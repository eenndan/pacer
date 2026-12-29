#!/usr/bin/env bash
# What a browser of Playwright's needs of the system, for the job `browsers` (SRV-94): bash scripts/browser_deps.sh webkit <folder>
# The browser was kept from run to run and its 190 packages were not: 140 MB out of Ubuntu's mirror each time. In 25 s mostly, but in 27 of 957 jobs it took more than three minutes, up to all fifteen of the job.
# Out of the folder where they are in it (kept by the machine's image and the lock file); if that does not do, or they are not, by Playwright's own way, and what it fetches is left there.
set -euo pipefail
browser=$1 dir=$2
if compgen -G "$dir/*.deb" > /dev/null; then
  # The very image they were fetched for. With no source named: apt would rather fetch a package it knows of than take the same one from here. Whether all is there Playwright looks at as the browser starts.
  if sudo env DEBIAN_FRONTEND=noninteractive apt-get -o Dir::Etc::sourcelist=/dev/null -o Dir::Etc::sourceparts=/dev/null -o Dir::State::lists="$(mktemp -d)" \
    install -y -q --no-install-recommends "$dir"/*.deb; then
    echo "browser_deps: $(find "$dir" -name '*.deb' | wc -l) packages out of what was kept"
    exit 0
  fi
  echo "::warning::what was kept of the packages for $browser did not do: fetched anew"
fi
mkdir -p "$dir/partial"
printf 'APT::Keep-Downloaded-Packages "true";\nBinary::apt-get::APT::Keep-Downloaded-Packages "true";\nDir::Cache::archives "%s/";\n' "$dir" | sudo tee /etc/apt/apt.conf.d/99pacer-kept > /dev/null
npx playwright install-deps "$browser"
sudo rm -rf /etc/apt/apt.conf.d/99pacer-kept "$dir/partial" "$dir/lock"
sudo chown -R "$(id -u):$(id -g)" "$dir"
echo "browser_deps: $(find "$dir" -name '*.deb' | wc -l) packages fetched, and kept"
