// A Map-backed Storage for tests. `failWrites` makes setItem throw like a full quota.
export class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  failWrites = false
  writes = 0

  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    this.writes++
    this.map.set(key, String(value))
  }
}
