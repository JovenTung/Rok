// Copies design/screens/*.png into e2e/.baseline (git-ignored) for `npm run compare`.
// Playwright may overwrite the copies; the originals in design/ are never touched.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'

const from = new URL('../design/screens/', import.meta.url)
const to = new URL('../e2e/.baseline/', import.meta.url)
mkdirSync(to, { recursive: true })
for (const f of readdirSync(from)) if (f.endsWith('.png')) copyFileSync(new URL(f, from), new URL(f, to))
