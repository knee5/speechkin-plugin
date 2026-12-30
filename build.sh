#!/bin/sh
# Build the three upload files in dist/ and check them.
set -eu
cd "$(dirname "$0")"
v() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$1"; }
[ "$(v plugin.json)" = "$(v .claude-plugin/plugin.json)" ] || { echo "The two plugin.json versions differ"; exit 1; }
grep -q "^## $(v plugin.json)" CHANGELOG.md || { echo "CHANGELOG.md has no entry for this version"; exit 1; }
rm -rf dist && mkdir dist
S=skills/write-speech
zip -qX dist/speechkin-claude.zip .claude-plugin/plugin.json .claude-plugin/icon.png $S/SKILL.md LICENSE README.md
zip -qX dist/speechkin-chatgpt.zip plugin.json assets/icon.png $S/SKILL.md LICENSE
cp LICENSE dist/LICENSE.txt
(cd $S && zip -qX ../../dist/speechkin-skill.zip SKILL.md)
(cd dist && zip -qX speechkin-skill.zip LICENSE.txt && rm LICENSE.txt)
for z in dist/*.zip; do
  [ "$(unzip -p "$z" '*SKILL.md' | cksum)" = "$(cksum < $S/SKILL.md)" ] || { echo "$z holds another SKILL.md"; exit 1; }
done
echo "Built version $(v plugin.json)"
