// Deleting an exercise goes back to the list, which then offers Undo for 5 seconds.
// The exercise page leaves the offer here; the list takes it when it shows again.

let waiting: { id: string; name: string } | null = null

export function offerUndo(id: string, name: string): void {
  waiting = { id, name }
}

export function takeUndo(): { id: string; name: string } | null {
  const w = waiting
  waiting = null
  return w
}
