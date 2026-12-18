#!/usr/bin/env bash
# Fetch apktool.jar + apksigner.jar from the npm registry (binary-safe host).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p tools
TMP=$(mktemp -d)
curl -sSL -o "$TMP/pkg.tgz" "https://registry.npmjs.org/@postar/apktool-node/-/apktool-node-0.3.4.tgz"
tar xzf "$TMP/pkg.tgz" -C "$TMP"
cp "$TMP/package/lib/apktool.jar" "$TMP/package/lib/apksigner.jar" tools/
rm -rf "$TMP"
ls -la tools/
echo "tools ready"
