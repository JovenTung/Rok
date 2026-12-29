// Copies the self-hosted latin WOFF2 files and their licences out of the
// @fontsource packages into public/fonts. Run with `npm run fonts`.
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const out = new URL('../public/fonts/', import.meta.url)
mkdirSync(out, { recursive: true })

const fonts = [
  ['@fontsource/bungee', 'files/bungee-latin-400-normal.woff2', 'bungee-400.woff2'],
  ['@fontsource-variable/space-grotesk', 'files/space-grotesk-latin-wght-normal.woff2', 'space-grotesk.woff2'],
  ['@fontsource-variable/source-sans-3', 'files/source-sans-3-latin-wght-normal.woff2', 'source-sans-3.woff2'],
]

const licences = []
for (const [pkg, file, name] of fonts) {
  const base = new URL(`../node_modules/${pkg}/`, import.meta.url)
  copyFileSync(new URL(file, base), new URL(name, out))
  licences.push(`# ${name} (from ${pkg})\n\n${readFileSync(new URL('LICENSE', base), 'utf8')}`)
}
writeFileSync(new URL('OFL.txt', out), licences.join('\n\n'))
console.log('Copied', fonts.map((f) => f[2]).join(', '))
