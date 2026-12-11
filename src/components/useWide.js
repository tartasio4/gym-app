// Pantalla de ordenador (1000 px o más): menú lateral y paneles a la derecha
import { useEffect, useState } from 'react'

const Q = '(min-width: 1000px)'
export function useWide() {
  const [wide, setWide] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(Q).matches)
  useEffect(() => {
    const m = matchMedia(Q)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}
