// Silueta anatómica (vista frontal y trasera) para marcar los músculos de cada ejercicio.
// Cada forma está dibujada para la mitad derecha (x >= 100) y se refleja para la izquierda.
// Las claves coinciden con MUSCLES de data.js.
export const VIEW = { w: 200, h: 392 }

const BASE = [
  'M100 60 L128 62 Q148 64 152 82 L150 114 Q142 150 130 176 L134 206 L100 212 Z', // torso
  'M146 70 Q162 70 164 98 L164 150 Q168 190 170 222 L174 246 L160 248 L151 222 Q146 190 144 152 Z', // brazo
  'M100 208 L136 204 Q148 250 141 294 Q145 332 137 368 L143 386 L112 388 L114 368 Q108 332 110 294 L102 264 Z', // pierna
]

export const FRONT = {
  trapecio: ['M100 56 L116 60 L134 66 L128 74 L108 68 L100 66 Z'],
  hombros: ['M132 68 Q152 66 158 86 Q160 102 152 114 L142 102 Q140 82 132 68 Z'],
  pecho: ['M102 76 L132 74 Q139 92 132 108 Q118 118 102 110 Z'],
  abdominales: ['M102 114 L122 116 L121 170 L102 176 Z'],
  oblicuos: ['M124 116 L135 114 Q133 150 130 174 L123 170 Z'],
  biceps: ['M146 114 Q158 118 160 142 Q156 154 147 150 Q142 132 146 114 Z'],
  antebrazos: ['M148 158 Q162 160 166 200 L160 222 Q151 204 148 158 Z'],
  abductores: ['M134 198 L144 204 Q143 232 137 242 L133 232 Z'],
  aductores: ['M102 208 L112 210 L110 262 L102 272 Z'],
  cuadriceps: ['M113 208 L134 208 Q144 244 139 284 L113 286 Q109 246 113 208 Z'],
  gemelos: ['M114 302 L136 302 Q139 334 132 364 L119 364 Q112 334 114 302 Z'],
}

export const BACK = {
  trapecio: ['M100 56 L116 60 L134 70 L136 88 L100 112 Z'],
  hombros: ['M132 70 Q152 68 158 88 Q160 104 152 116 L142 104 Q140 84 132 70 Z'],
  espalda_media: ['M102 94 L124 92 L120 122 L102 128 Z'],
  dorsales: ['M104 130 L128 112 Q142 130 130 168 L104 170 Z'],
  triceps: ['M146 86 Q158 92 160 130 Q156 152 147 148 Q142 124 146 86 Z'],
  antebrazos: ['M148 158 Q162 160 166 200 L160 222 Q151 204 148 158 Z'],
  lumbares: ['M102 172 L116 172 L116 196 L102 200 Z'],
  gluteos: ['M102 200 L134 198 Q146 214 133 234 L102 232 Z'],
  abductores: ['M136 196 L145 204 Q144 222 139 230 L135 222 Z'],
  isquios: ['M104 238 L133 238 Q140 266 136 292 L108 292 Q103 266 104 238 Z'],
  gemelos: ['M108 300 L136 300 Q142 334 132 366 L114 366 Q104 334 108 300 Z'],
}

// Colores: principal, secundario y sin trabajar
export const COLORS = { primary: '#ff8a1f', secondary: '#9a5a22', off: '#3b4252', base: '#252a35', line: '#171a21' }

// Devuelve, para cada vista, las formas con su color
export function layers(view, primary = [], secondary = []) {
  const all = primary.includes('cuerpo_completo')
  const set = view === 'front' ? FRONT : BACK
  return Object.entries(set).flatMap(([k, paths]) => paths.map((d) => ({
    k, d, color: all || primary.includes(k) ? COLORS.primary : secondary.includes(k) ? COLORS.secondary : COLORS.off,
    on: all || primary.includes(k) || secondary.includes(k),
  })))
}
export const BASE_PATHS = BASE
