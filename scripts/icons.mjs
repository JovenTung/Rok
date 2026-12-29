// Draws the app icons into public/: the blue Upper plate from the tray (src/tray/Plate.tsx),
// scaled up on the light background. Run `npm run icons` after changing it.
// The plate stays inside the maskable safe zone (the middle 80% circle), so one 512 px
// file serves as both the plain and the maskable icon.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'

const BG = '#e6ecf3'
const RIM = '#1d6fd6'
const HUB = '#1657ab'
const HOLE = '#ffffff'

/** The 64 px tray plate (rim, hub inset 9, hole inset 25, two tabs) at `k` times its size. */
function plate(cx, cy, k, shadow) {
  const r = 32 * k
  const tab = (y) => `<rect x="${cx - 3 * k}" y="${y}" width="${6 * k}" height="${5 * k}" rx="${2 * k}" fill="#fff" fill-opacity=".85"/>`
  return [
    shadow ? `<circle cx="${cx}" cy="${cy + 3 * k}" r="${r}" fill="#0c1424" fill-opacity=".18"/>` : '',
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${RIM}"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${r - 9 * k}" fill="${HUB}"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${r - 25 * k}" fill="${HOLE}"/>`,
    tab(cy - r + 2 * k),
    tab(cy + r - 7 * k),
  ].join('')
}

const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="${BG}"/>${plate(256, 248, 5.5, true)}</svg>`
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${plate(32, 32, 1, false)}</svg>\n`

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size] of [
  ['icon-512.png', 512],
  ['icon-192.png', 192],
  ['apple-touch-icon.png', 180],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon}`)
  writeFileSync(new URL(`../public/${file}`, import.meta.url), await page.screenshot({ type: 'png' }))
}
await browser.close()
writeFileSync(new URL('../public/favicon.svg', import.meta.url), favicon)
console.log('icons written to public/')
