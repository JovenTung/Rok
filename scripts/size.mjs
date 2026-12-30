// Speed budget gate (PRD §5), gzipped JavaScript in dist:
// - First load: what opening the calendar needs, which is the entry script in index.html and
//   every chunk it imports statically. Must stay under 100 KB.
// - Everything: every chunk, including the screens loaded later. Must stay under 200 KB.
// Also fails if dev-only sample data leaked in.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const FIRST_BUDGET = 100 * 1024
const ALL_BUDGET = 200 * 1024
const SENTINEL = 'ROK_DEV_SAMPLE'
const dist = new URL('../dist/', import.meta.url)
const dir = new URL('assets/', dist)

const sizes = new Map()
let leaked = false
for (const name of readdirSync(dir)) {
  const buf = readFileSync(new URL(name, dir))
  if (buf.includes(SENTINEL)) leaked = true
  if (name.endsWith('.js')) sizes.set(name, { raw: buf.length, gz: gzipSync(buf, { level: 9 }).length, code: buf.toString() })
}
const html = readFileSync(new URL('index.html', dist), 'utf8')
if (html.includes(SENTINEL)) leaked = true

// The entry, then whatever it imports statically (not import(), which loads later).
const STATIC = /\bimport\s*(?:[\w$*{}\s,]*?from\s*)?["']\.\/([^"']+\.js)["']/g
const first = new Set()
const queue = [...html.matchAll(/<script[^>]+src="\/assets\/([^"]+\.js)"/g), ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/assets\/([^"]+\.js)"/g)].map((m) => m[1])
while (queue.length) {
  const name = queue.pop()
  if (first.has(name) || !sizes.has(name)) continue
  first.add(name)
  for (const m of sizes.get(name).code.matchAll(STATIC)) queue.push(m[1])
}

const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' KB'
let firstTotal = 0
let allTotal = 0
for (const [name, { raw, gz }] of [...sizes].sort((a, b) => b[1].gz - a[1].gz)) {
  allTotal += gz
  if (first.has(name)) firstTotal += gz
  console.log(`${kb(gz)} gz  ${kb(raw)} raw  ${first.has(name) ? 'first ' : 'later '} ${name}`)
}
const pct = (n, of) => `${((n / of) * 100).toFixed(0)}%`
console.log(`\nFirst load, gzipped: ${kb(firstTotal).trim()} of ${FIRST_BUDGET / 1024} KB (${pct(firstTotal, FIRST_BUDGET)})`)
console.log(`Everything, gzipped: ${kb(allTotal).trim()} of ${ALL_BUDGET / 1024} KB (${pct(allTotal, ALL_BUDGET)})`)
if (leaked) console.error('FAIL: dev sample data found in dist')
if (firstTotal > FIRST_BUDGET) console.error('FAIL: first load is over 100 KB')
if (allTotal > ALL_BUDGET) console.error('FAIL: everything together is over 200 KB')
process.exit(leaked || firstTotal > FIRST_BUDGET || allTotal > ALL_BUDGET ? 1 : 0)
