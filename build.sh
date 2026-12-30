#!/bin/sh
# Build the three upload files in dist/.
set -eu
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist/chatgpt/skills/write-speech
cp chatgpt/plugin.json dist/chatgpt/plugin.json
cp skills/write-speech/SKILL.md dist/chatgpt/skills/write-speech/SKILL.md
zip -qX dist/speechkin-claude.zip .claude-plugin/plugin.json .claude-plugin/icon.png skills/write-speech/SKILL.md LICENSE
(cd dist/chatgpt && zip -qX ../speechkin-chatgpt.zip plugin.json skills/write-speech/SKILL.md)
(cd skills/write-speech && zip -qX ../../dist/speechkin-skill.zip SKILL.md)
rm -rf dist/chatgpt
