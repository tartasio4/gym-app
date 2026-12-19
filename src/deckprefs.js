// Preferencias de la sesión en tarjetas (SessionDeck): se leen en cada pintado, así que cambiarlas se nota al momento
const KEY = 'gym:deck'
const DEFAULTS = { on: true, auto: true } // on: sesión en tarjetas; auto: las series de tiempo arrancan solas
export const deckPrefs = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return { ...DEFAULTS } } }
export const saveDeckPrefs = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* lleno */ } }
