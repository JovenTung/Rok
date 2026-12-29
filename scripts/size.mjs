// Speed budget gate (PRD §5): all JavaScript in dist, gzipped, must stay under 100 KB.
// Counts every chunk, not just the entry, because the workout and progress code
// load right after the home screen paints. Also fails if dev-only sample data leaked in.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const BUDGET = 100 * 1024
const SENTINEL = 'ROK_DEV_SAMPLE'
const dir = new URL('../dist/assets/', import.meta.url)

let total = 0
let leaked = false
const rows = []
for (const name of readdirSync(dir)) {
  const buf = readFileSync(new URL(name, dir))
  if (buf.includes(SENTINEL)) leaked = true
  if (!name.endsWith('.js')) continue
  const gz = gzipSync(buf, { level: 9 }).length
  total += gz
  rows.push([name, buf.length, gz])
}
const html = readFileSync(new URL('../dist/index.html', import.meta.url))
if (html.includes(SENTINEL)) leaked = true

const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' KB'
for (const [name, raw, gz] of rows.sort((a, b) => b[2] - a[2])) {
  console.log(`${kb(gz)} gz  ${kb(raw)} raw  ${name}`)
}
console.log(`\nTotal JS gzipped: ${kb(total).trim()} of ${BUDGET / 1024} KB (${((total / BUDGET) * 100).toFixed(0)}%)`)
if (leaked) console.error('FAIL: dev sample data found in dist')
if (total > BUDGET) console.error('FAIL: over the JavaScript budget')
process.exit(leaked || total > BUDGET ? 1 : 0)
