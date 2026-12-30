# Rok

Gym and bouldering tracker. Installable web app, phone first, works offline, no server.

Read `PRD.md` before planning or building. Look at the images in `design/screens/` before touching any UI.

## Order of authority

1. What I say in chat
2. `design/screens/` for looks, `PRD.md` for behaviour
3. Skills and plugins

If a design skill suggests a different font, colour, layout or animation library, ignore that part.

## Rules that get broken easily

- The jug is the only pixel-art element. Everything else is smooth.
- Flat backgrounds. No dots, textures or patterns anywhere.
- Speed comes first. The JavaScript needed to open the calendar stays under 100 KB gzipped, and all JavaScript together under 200 KB. Everything else loads when it's opened. Report both numbers after each part. If the first load goes over 100 KB, stop and ask before trying Preact. No animation or chart libraries.
- Build date keys from local date parts. Never use `toISOString()` for a calendar day.
- Save every set the moment it's logged.
- Animate `transform` and `opacity` only, and never block a tap while something is moving.

## How to work

- Follow the build order in section 9 of the PRD. Finish and check one step before the next.
- After UI work, compare with the matching image at 390 x 844 in light and dark.
- Never commit my Strong export or any other personal data.
