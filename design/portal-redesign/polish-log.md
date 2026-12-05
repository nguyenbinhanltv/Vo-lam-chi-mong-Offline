# Portal redesign — polish log (direction F)

1. F made the live theme: `server/public/portal-theme/theme.css` + `bg.webp`; public drafts removed
   (concepts and draft screenshots stay in this folder).
2. Login card: full-width sect bar, eyebrow "Chào mừng đại hiệp", uppercase field labels,
   filled inputs with user/lock icons and a sect-blue focus ring, dark main button with an arrow
   and a sect-colour edge, "Chưa có tài khoản?" divider above the register button.
   Dropped a corner watermark (it sat over the register button).
3. Server select: tiles widened from the original fixed 5 columns to `auto-fill, minmax(210px, 1fr)`.
4. Register page `/dang-ky/` rebuilt in the same style (brand plate, four heroes with title plates,
   same card, icons, show/hide pills, sect-coloured strength meter, icon seal on success).
   Form ids, script and `/lapi/register` call unchanged; verified a local registration end to end.
5. Icon: gold ring + four sect quadrants + sword, cut to transparent PNG (32/180/256).
6. Phone: register page checked at 375px. On a phone the game shows its own in-client mobile
   login (canvas, landscape), which the portal stylesheet cannot reach.

Screenshots: `final/`. Headless shots use `shot-url.sh` (forces reduced motion so entrance
animations do not get captured half-way).
