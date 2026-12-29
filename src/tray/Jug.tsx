// The jug is the only pixel-art element. Paths are copied verbatim from design/jug.svg
// and design/jug-small.svg. Always draw at whole multiples of the grid (33×26, 23×18)
// with crispEdges so the pixels stay sharp.
import type { CSSProperties } from 'react'

type Layer = [fill: string, d: string]

const LARGE: Layer[] = [
  ['#0f3d29', 'M12 0h9v1h-9zM10 1h2v1h-2zM21 1h2v1h-2zM9 2h1v1h-1zM23 2h1v1h-1zM8 3h1v1h-1zM24 3h1v1h-1zM7 4h1v1h-1zM25 4h1v1h-1zM6 5h1v1h-1zM26 5h1v1h-1zM5 6h1v1h-1zM27 6h1v1h-1zM5 7h1v1h-1zM27 7h1v1h-1zM4 8h1v1h-1zM28 8h1v1h-1zM3 9h1v1h-1zM15 9h3v1h-3zM29 9h1v1h-1zM2 10h1v1h-1zM12 10h3v1h-3zM18 10h3v1h-3zM30 10h1v1h-1zM1 11h1v1h-1zM11 11h1v1h-1zM21 11h1v1h-1zM31 11h1v1h-1zM1 12h1v1h-1zM10 12h1v1h-1zM22 12h1v1h-1zM31 12h1v1h-1zM0 13h1v1h-1zM10 13h1v1h-1zM22 13h1v1h-1zM32 13h1v1h-1zM0 14h1v1h-1zM4 14h3v1h-3zM9 14h1v1h-1zM23 14h1v1h-1zM26 14h3v1h-3zM32 14h1v1h-1zM0 15h1v1h-1zM3 15h1v1h-1zM5 15h1v1h-1zM7 15h1v1h-1zM9 15h1v1h-1zM23 15h1v1h-1zM25 15h1v1h-1zM27 15h1v1h-1zM29 15h1v1h-1zM32 15h1v1h-1zM0 16h1v1h-1zM3 16h5v1h-5zM9 16h1v1h-1zM23 16h1v1h-1zM25 16h5v1h-5zM32 16h1v1h-1zM0 17h1v1h-1zM3 17h1v1h-1zM5 17h1v1h-1zM7 17h1v1h-1zM10 17h1v1h-1zM22 17h1v1h-1zM25 17h1v1h-1zM27 17h1v1h-1zM29 17h1v1h-1zM32 17h1v1h-1zM0 18h1v1h-1zM4 18h3v1h-3zM11 18h1v1h-1zM21 18h1v1h-1zM26 18h3v1h-3zM32 18h1v1h-1zM1 19h1v1h-1zM12 19h1v1h-1zM20 19h1v1h-1zM31 19h1v1h-1zM1 20h1v1h-1zM13 20h7v1h-7zM31 20h1v1h-1zM2 21h1v1h-1zM30 21h1v1h-1zM3 22h1v1h-1zM29 22h1v1h-1zM4 23h2v1h-2zM27 23h2v1h-2zM6 24h4v1h-4zM23 24h4v1h-4zM10 25h13v1h-13z'],
  ['#3dbd85', 'M12 1h9v1h-9zM10 2h13v1h-13zM9 3h15v1h-15zM8 4h17v1h-17zM7 5h19v1h-19zM6 6h21v1h-21zM6 7h7v1h-7zM14 7h1v1h-1zM16 7h1v1h-1zM18 7h1v1h-1zM20 7h7v1h-7zM5 8h5v1h-5zM11 8h1v1h-1zM13 8h1v1h-1zM15 8h1v1h-1zM17 8h1v1h-1zM19 8h1v1h-1zM21 8h1v1h-1zM23 8h5v1h-5zM4 9h5v1h-5zM10 9h1v1h-1zM12 9h1v1h-1zM14 9h1v1h-1zM18 9h1v1h-1zM20 9h1v1h-1zM22 9h1v1h-1zM24 9h5v1h-5zM3 10h5v1h-5zM9 10h1v1h-1zM11 10h1v1h-1zM21 10h1v1h-1zM23 10h1v1h-1zM25 10h5v1h-5zM2 11h5v1h-5zM8 11h1v1h-1zM10 11h1v1h-1zM22 11h1v1h-1zM24 11h1v1h-1zM26 11h5v1h-5zM3 12h5v1h-5zM9 12h1v1h-1zM23 12h1v1h-1zM25 12h5v1h-5zM2 13h5v1h-5zM8 13h1v1h-1zM24 13h1v1h-1zM26 13h5v1h-5zM1 14h3v1h-3zM7 14h2v1h-2zM24 14h2v1h-2zM29 14h3v1h-3zM2 15h1v1h-1zM8 15h1v1h-1zM24 15h1v1h-1zM30 15h1v1h-1zM1 16h2v1h-2zM8 16h1v1h-1zM24 16h1v1h-1zM30 16h2v1h-2zM2 17h1v1h-1zM8 17h2v1h-2zM23 17h2v1h-2zM30 17h1v1h-1zM1 18h1v1h-1zM3 18h1v1h-1zM7 18h4v1h-4zM22 18h4v1h-4zM29 18h1v1h-1zM31 18h1v1h-1zM2 19h1v1h-1zM4 19h8v1h-8zM21 19h8v1h-8zM30 19h1v1h-1zM3 20h1v1h-1zM5 20h8v1h-8zM20 20h8v1h-8zM29 20h1v1h-1zM4 21h1v1h-1zM6 21h1v1h-1zM8 21h1v1h-1zM10 21h13v1h-13zM24 21h1v1h-1zM26 21h1v1h-1zM28 21h1v1h-1zM5 22h1v1h-1zM7 22h1v1h-1zM9 22h1v1h-1zM11 22h1v1h-1zM13 22h1v1h-1zM15 22h1v1h-1zM17 22h1v1h-1zM19 22h1v1h-1zM21 22h1v1h-1zM23 22h1v1h-1zM25 22h1v1h-1zM27 22h1v1h-1zM6 23h1v1h-1zM8 23h1v1h-1zM10 23h1v1h-1zM12 23h1v1h-1zM14 23h1v1h-1zM16 23h1v1h-1zM18 23h1v1h-1zM20 23h1v1h-1zM22 23h1v1h-1zM24 23h1v1h-1zM26 23h1v1h-1zM11 24h1v1h-1zM13 24h1v1h-1zM15 24h1v1h-1zM17 24h1v1h-1zM19 24h1v1h-1zM21 24h1v1h-1z'],
  ['#1f8757', 'M13 7h1v1h-1zM15 7h1v1h-1zM17 7h1v1h-1zM19 7h1v1h-1zM10 8h1v1h-1zM12 8h1v1h-1zM14 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM20 8h1v1h-1zM22 8h1v1h-1zM9 9h1v1h-1zM11 9h1v1h-1zM13 9h1v1h-1zM19 9h1v1h-1zM21 9h1v1h-1zM23 9h1v1h-1zM8 10h1v1h-1zM10 10h1v1h-1zM22 10h1v1h-1zM24 10h1v1h-1zM7 11h1v1h-1zM9 11h1v1h-1zM23 11h1v1h-1zM25 11h1v1h-1zM2 12h1v1h-1zM8 12h1v1h-1zM24 12h1v1h-1zM30 12h1v1h-1zM1 13h1v1h-1zM7 13h1v1h-1zM9 13h1v1h-1zM23 13h1v1h-1zM25 13h1v1h-1zM31 13h1v1h-1zM1 15h1v1h-1zM31 15h1v1h-1zM1 17h1v1h-1zM31 17h1v1h-1zM2 18h1v1h-1zM30 18h1v1h-1zM3 19h1v1h-1zM29 19h1v1h-1zM2 20h1v1h-1zM4 20h1v1h-1zM28 20h1v1h-1zM30 20h1v1h-1zM3 21h1v1h-1zM5 21h1v1h-1zM7 21h1v1h-1zM9 21h1v1h-1zM23 21h1v1h-1zM25 21h1v1h-1zM27 21h1v1h-1zM29 21h1v1h-1zM4 22h1v1h-1zM6 22h1v1h-1zM8 22h1v1h-1zM10 22h1v1h-1zM12 22h1v1h-1zM14 22h1v1h-1zM16 22h1v1h-1zM18 22h1v1h-1zM20 22h1v1h-1zM22 22h1v1h-1zM24 22h1v1h-1zM26 22h1v1h-1zM28 22h1v1h-1zM7 23h1v1h-1zM9 23h1v1h-1zM11 23h1v1h-1zM13 23h1v1h-1zM15 23h1v1h-1zM17 23h1v1h-1zM19 23h1v1h-1zM21 23h1v1h-1zM23 23h1v1h-1zM25 23h1v1h-1zM10 24h1v1h-1zM12 24h1v1h-1zM14 24h1v1h-1zM16 24h1v1h-1zM18 24h1v1h-1zM20 24h1v1h-1zM22 24h1v1h-1z'],
  ['#14593a', 'M15 10h3v1h-3zM12 11h9v1h-9zM11 12h11v1h-11zM11 13h11v1h-11zM10 14h13v1h-13zM10 15h13v1h-13zM10 16h13v1h-13zM11 17h11v1h-11zM12 18h9v1h-9zM13 19h7v1h-7z'],
  ['#9cebc6', 'M4 15h1v1h-1zM6 15h1v1h-1zM26 15h1v1h-1zM28 15h1v1h-1zM4 17h1v1h-1zM6 17h1v1h-1zM26 17h1v1h-1zM28 17h1v1h-1z'],
]

const SMALL: Layer[] = [
  ['#0f3d29', 'M8 0h7v1h-7zM6 1h2v1h-2zM15 1h2v1h-2zM5 2h1v1h-1zM17 2h1v1h-1zM5 3h1v1h-1zM17 3h1v1h-1zM4 4h1v1h-1zM18 4h1v1h-1zM3 5h1v1h-1zM19 5h1v1h-1zM2 6h1v1h-1zM9 6h5v1h-5zM20 6h1v1h-1zM1 7h1v1h-1zM8 7h1v1h-1zM14 7h1v1h-1zM21 7h1v1h-1zM1 8h1v1h-1zM7 8h1v1h-1zM15 8h1v1h-1zM21 8h1v1h-1zM0 9h1v1h-1zM6 9h1v1h-1zM16 9h1v1h-1zM22 9h1v1h-1zM0 10h1v1h-1zM3 10h1v1h-1zM6 10h1v1h-1zM16 10h1v1h-1zM19 10h1v1h-1zM22 10h1v1h-1zM0 11h1v1h-1zM2 11h3v1h-3zM6 11h1v1h-1zM16 11h1v1h-1zM18 11h3v1h-3zM22 11h1v1h-1zM0 12h1v1h-1zM3 12h1v1h-1zM6 12h1v1h-1zM16 12h1v1h-1zM19 12h1v1h-1zM22 12h1v1h-1zM1 13h1v1h-1zM7 13h1v1h-1zM15 13h1v1h-1zM21 13h1v1h-1zM1 14h1v1h-1zM8 14h2v1h-2zM13 14h2v1h-2zM21 14h1v1h-1zM2 15h1v1h-1zM10 15h3v1h-3zM20 15h1v1h-1zM3 16h3v1h-3zM17 16h3v1h-3zM6 17h11v1h-11z'],
  ['#3dbd85', 'M8 1h7v1h-7zM6 2h11v1h-11zM6 3h11v1h-11zM5 4h13v1h-13zM4 5h7v1h-7zM12 5h7v1h-7zM3 6h5v1h-5zM15 6h5v1h-5zM2 7h5v1h-5zM16 7h5v1h-5zM2 8h4v1h-4zM17 8h4v1h-4zM1 9h5v1h-5zM17 9h5v1h-5zM1 10h2v1h-2zM4 10h2v1h-2zM17 10h2v1h-2zM20 10h2v1h-2zM1 11h1v1h-1zM5 11h1v1h-1zM17 11h1v1h-1zM21 11h1v1h-1zM1 12h2v1h-2zM4 12h2v1h-2zM17 12h2v1h-2zM20 12h2v1h-2zM2 13h5v1h-5zM16 13h5v1h-5zM3 14h5v1h-5zM15 14h5v1h-5zM4 15h1v1h-1zM6 15h4v1h-4zM13 15h4v1h-4zM18 15h1v1h-1zM7 16h1v1h-1zM9 16h1v1h-1zM11 16h1v1h-1zM13 16h1v1h-1zM15 16h1v1h-1z'],
  ['#1f8757', 'M11 5h1v1h-1zM8 6h1v1h-1zM14 6h1v1h-1zM7 7h1v1h-1zM15 7h1v1h-1zM6 8h1v1h-1zM16 8h1v1h-1zM2 14h1v1h-1zM20 14h1v1h-1zM3 15h1v1h-1zM5 15h1v1h-1zM17 15h1v1h-1zM19 15h1v1h-1zM6 16h1v1h-1zM8 16h1v1h-1zM10 16h1v1h-1zM12 16h1v1h-1zM14 16h1v1h-1zM16 16h1v1h-1z'],
  ['#14593a', 'M9 7h5v1h-5zM8 8h7v1h-7zM7 9h9v1h-9zM7 10h9v1h-9zM7 11h9v1h-9zM7 12h9v1h-9zM8 13h7v1h-7zM10 14h3v1h-3z'],
]

interface Props {
  className?: string
  style?: CSSProperties
}

/** 33×26 grid drawn at 2× (66×52). Used in the tray. */
export function JugLarge({ className, style }: Props) {
  return (
    <svg width="66" height="52" viewBox="0 0 33 26" shapeRendering="crispEdges" aria-hidden="true" className={className} style={style}>
      {LARGE.map(([fill, d]) => (
        <path key={fill} d={d} fill={fill} />
      ))}
    </svg>
  )
}

/** 23×18 grid drawn at 2× (46×36). Used on the calendar and in lists. */
export function JugSmall({ className, style }: Props) {
  return (
    <svg width="46" height="36" viewBox="0 0 23 18" shapeRendering="crispEdges" aria-hidden="true" className={className} style={style}>
      {SMALL.map(([fill, d]) => (
        <path key={fill} d={d} fill={fill} />
      ))}
    </svg>
  )
}
