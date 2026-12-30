import { useEffect, useState } from 'react'

/** Dev only: `dispatchEvent(new Event('rok:crash'))` makes the app crash mid-use, to check the crash screen. */
export function DevCrash() {
  const [boom, setBoom] = useState(false)
  useEffect(() => {
    const on = () => setBoom(true)
    addEventListener('rok:crash', on)
    return () => removeEventListener('rok:crash', on)
  }, [])
  if (boom) throw new Error('Forced crash (dev only)')
  return null
}
