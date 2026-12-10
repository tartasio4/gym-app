// Iconos Flaticon Uicons (Regular Rounded). Se cargan como SVG en línea y heredan el color del texto.
const raw = import.meta.glob('../icons/*.svg', { query: '?raw', import: 'default', eager: true })
const ICONS = Object.fromEntries(Object.entries(raw).map(([p, s]) => [
  p.split('/').pop().replace('.svg', ''),
  s.replace(/<\?xml[^>]*\?>/, '').replace(/<svg[^>]*>/, (tag) => tag.replace(/\s(id|width|height)="[^"]*"/g, '')),
]))

export default function Icon({ n, className = '' }) {
  const svg = ICONS[n]
  if (!svg) return null
  return <span className={'ico ' + className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}
