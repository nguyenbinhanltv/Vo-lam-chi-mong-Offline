#!/usr/bin/env bash
# Generates the concept images through the local Codex CLI (huashu-design gen_image.py), one at a time.
set -u
HD="$HOME/.claude/skills/huashu-design"
OUT="$(cd "$(dirname "$0")" && pwd)/concepts"
gen() { python "$HD/scripts/gen_image.py" --via codex --timeout 600 --size "$2" --out "$OUT/$1.png" --prompt "$3"; }

COMMON_ICON="App icon concept for a browser-based Vietnamese wuxia martial-arts MMORPG called 'Mộng Chí Tôn' (meaning: the dream of the supreme master). Square app icon, centered emblem, readable at 32px, no text, no letters, no watermark, no human faces, original design, flat-ish with subtle depth, solid background filling the whole square."
COMMON_PAGE="UI concept mockup of a web game login screen, desktop 16:9, for a Vietnamese wuxia martial-arts browser MMORPG called 'Mộng Chí Tôn'. One centered login card with two input fields (account, password), a 'remember password' checkbox, a primary login button and a secondary register button. A small emblem/logo top-left. Full-bleed illustrated background. Keep text minimal and blurred/illegible except none needed; no watermark, no real brand logos, no download-launcher button."

gen icon-a-ink-seal 1024x1024 "$COMMON_ICON Direction A 'Ink & Seal': a vermilion Chinese seal-stamp square with carved negative space forming a straight jian sword crossing a crescent moon, on warm rice-paper off-white, slight ink bleed texture, red #B3261E and ink black only."
gen icon-b-lacquer-gold 1024x1024 "$COMMON_ICON Direction B 'Lacquer & Gold': deep black lacquer roundel with thin gold-leaf rim, a gold jian sword piercing a large crescent moon, faint cloud scroll motif, rich black #0E0B08 and warm gold #C9A24A, premium night feel."
gen icon-c-jade-mist 1024x1024 "$COMMON_ICON Direction C 'Jade Mist': a pale celadon jade bi-disc with three misty mountain peaks carved inside the ring and a slim sword standing upright through the hole, soft dawn gradient teal #2F6F66 to mist #DCE8E2, calm and airy."

gen page-a-ink-seal 1600x900 "$COMMON_PAGE Direction A 'Ink & Seal': monochrome Chinese ink-wash mountains and waterfall on rice paper, generous white space, the login card is a paper scroll panel with a vermilion seal accent, thin brush-stroke dividers, buttons in vermilion and ink."
gen page-b-lacquer-gold 1600x900 "$COMMON_PAGE Direction B 'Lacquer & Gold': night scene, a palace roofline silhouette under a huge moon, drifting lanterns, the login card is black lacquer with gold-leaf hairline border and subtle cloud-scroll pattern, gold primary button, dark secondary button."
gen page-c-jade-mist 1600x900 "$COMMON_PAGE Direction C 'Jade Mist': misty jade-green karst mountains at dawn, soft light, a translucent frosted celadon glass login card, jade-green primary button, calm airy composition with the card slightly right of center."
