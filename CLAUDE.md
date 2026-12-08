# Gym App

PWA de entrenamiento: Vite + React 19, Supabase (auth y datos), despliegue en Vercel. Rama de trabajo: `claude/jolly-knuth-ilbfmy`.

## Iconos (norma obligatoria)

- Usa SIEMPRE los iconos del pack **Flaticon Uicons "Regular Rounded"** (`uicons-regular-rounded`). No uses emojis ni símbolos como ✓ ✕ ⚠ ▶ ‹ › en la interfaz, ni otros paquetes de iconos.
- Los iconos viven en `src/icons/<nombre>.svg` y se pintan con el componente `src/components/Icon.jsx`:
  ```jsx
  import Icon from '../components/Icon'
  <Icon n="check" />
  ```
  Heredan el color y el tamaño del texto (`currentColor`, 1.15em).
- Nombres disponibles ahora: home, routines, exercises, places, history, plus, check, close, back, next, up, down, right, play, swap, redo, trash, bulb, warn, bolt, calendar, trophy, book, link, trend, note, fire, sparkles, flag, party, muscle, minus, alarm, bell, info, chart, refresh.
- Para añadir uno nuevo: copia el SVG del pack (`svg/fi-rr-<nombre>.svg`) a `src/icons/` con un nombre corto en inglés. Se carga solo (`import.meta.glob`); no hay que registrarlo. Si el pack no está a mano, pide al usuario que lo suba de nuevo; si no hay un icono que encaje, elige el más parecido del pack y dilo.
- Excepción: texto que sale de la app, como el título del evento de calendario en `Reminders.jsx`, donde un emoji es texto plano.
- El pack suele pedir atribución a Flaticon en su licencia gratuita: consulta las condiciones antes de publicar.

## Convenciones

- Interfaz en español. Navegación por hash (`#/vista/param`) en `src/App.jsx`.
- Las rutinas guardan ejercicios como `{ exercise_id, sets, reps, rest, weight?, note?, circuit?, scheme?, amrap?, dist? }`. En ejercicios de tiempo/cardio, `reps` son segundos.
- La biblioteca de sesiones prediseñadas está en `src/library.js` y solo debe usar ids de ejercicio que existan en el catálogo de Supabase.
- Verifica con `npx vite build` antes de subir.
