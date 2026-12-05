#!/usr/bin/env bash
# Round 2 concepts (bolder, built around the four original sect heroes), drawn with the local Codex CLI.
set -u
HD="$HOME/.claude/skills/huashu-design"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/concepts/r2"
REF="$HERE/refs/heroes.jpg"
gen() { python "$HD/scripts/gen_image.py" --via codex --timeout 600 --size "$2" --out "$OUT/$1.png" --ref "$REF" --prompt "$3"; }

BG="Background plate for the login screen of a Vietnamese wuxia browser MMORPG, 16:9 desktop, painted in the same polished semi-realistic Chinese game-art style as the reference characters. IMPORTANT: draw NO people, NO characters, NO text, NO UI, NO logos, NO watermark — the four reference heroes will be composited on top later, so keep clear standing room for two figures on the left third and two on the right third, and keep the centre calm enough for a login card."

gen bg-d-tu-phai 1920x1080 "$BG Direction D 'Tứ Phái Tranh Hùng' (four sects clash): the summit plateau of a towering sacred mountain at dusk, a colossal storm sky split by golden-red sword-qi light streaks and lightning, burning crimson and amber clouds, embers and sparks drifting, dramatic rim light, a huge faint ink-brush circle (enso) glowing behind the centre, cinematic and epic."
gen bg-e-mong-canh 1920x1080 "$BG Direction E 'Mộng Cảnh' (dream realm): a sea of clouds at night seen from above, floating stone peaks with pines and tiny pavilions, an enormous luminous full-moon ring/halo directly behind the centre like a portal gate, aurora-like ribbons of violet and teal light, scattered glowing petals and stars, deep indigo #141a3a to violet #3a2560 with warm gold moonlight, dreamy and magical."
gen bg-f-tu-phai-bang 1920x1080 "$BG Direction F 'Tứ Phái Bảng' (four-sect select screen): the image is divided into FOUR tall slanted vertical panels separated by thin bright diagonal light seams, each panel is a different sect homeland: 1) Shaolin temple courtyard in warm saffron gold and red, 2) Peach Blossom Island with pink blossoms over turquoise sea, 3) Quanzhen Taoist peaks in cool blue and white snow, 4) Ancient Tomb valley in deep crimson, black jade and moonlight. Vivid, high contrast, like a fighting-game character select backdrop."

ICON="App icon for a Vietnamese wuxia browser MMORPG called 'Mộng Chí Tôn'. Square, centred emblem, bold silhouette readable at 32px, no text or letters, no watermark, polished game-icon rendering with metal and glow, solid background filling the square."
gen icon-d-tu-phai 1024x1024 "$ICON Direction D: a straight jian sword and a spear crossed in an X over a blazing red-gold sun disc, sparks and sword-qi arcs, dark charcoal background, forged gold and steel, intense and heroic."
gen icon-e-mong-canh 1024x1024 "$ICON Direction E: a glowing full-moon ring like a portal with a slim sword standing through it, a small floating mountain peak inside the ring, violet-indigo night background, soft gold and teal light, magical."
gen icon-f-tu-phai-bang 1024x1024 "$ICON Direction F: a round emblem split into four quadrants coloured saffron gold, peach pink, sky blue and crimson (the four sects), a single bright sword vertically through the centre joining them, gold rim, dark background, like a guild crest."
