// Pausa general de la sesión. El instante de la pausa se guarda aparte (localStorage), no en la sesión,
// porque la sesión activa se sincroniza con Supabase y no lleva campos que la tabla no tiene.
// Al seguir, todos los relojes se adelantan lo que duró la pausa: así el tiempo de la sesión, el descanso,
// los relojes de bloque y el ritmo (pace.js) no cuentan el rato parado.
const KEY = 'gym:paused'
export const readPause = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null } catch { return null } }
export const writePause = (p) => { try { p ? localStorage.setItem(KEY, JSON.stringify(p)) : localStorage.removeItem(KEY) } catch { /* lleno */ } }

// Adelanta d ms todas las horas de la sesión (inicio, hora de cada serie hecha, relojes de AMRAP / For time / EMOM / Tabata)
export const shiftSession = (s, d) => ({
  ...s,
  started_at: new Date(+new Date(s.started_at) + d).toISOString(),
  items: s.items.map((i) => {
    const n = { ...i, sets: i.sets.map((x) => (x.at ? { ...x, at: x.at + d } : x)) }
    if (i.amrapStart) n.amrapStart = i.amrapStart + d
    if (i.ftStart) n.ftStart = i.ftStart + d
    if (i.ivStart && !i.ivPaused) n.ivStart = i.ivStart + d // si el bloque ya estaba en pausa propia, su reloj ya está quieto
    return n
  }),
})
