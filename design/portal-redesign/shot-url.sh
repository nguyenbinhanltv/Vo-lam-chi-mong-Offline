#!/usr/bin/env bash
# shot-url.sh <url-path> <out.png> [W,H] — headless Chrome screenshot of the preview server (port 3200).
set -e
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-prefers-reduced-motion \
  --user-data-dir="D:/claude-tmp/claude/s/257249761304/scratchpad/chrome-shot" \
  --window-size="${3:-1440,900}" --virtual-time-budget=6000 --screenshot="$2" "http://localhost:3200$1" 2>/dev/null
