# Gym App

PWA de entrenamiento: Vite + React 19, Supabase (auth y datos), despliegue en Vercel. Producción (Vercel) se despliega desde la rama `claude/jolly-knuth-ilbfmy`.

## Iconos (norma obligatoria)

- Usa SIEMPRE los iconos del pack **Flaticon Uicons "Regular Rounded"** (`uicons-regular-rounded`). No uses emojis ni símbolos como ✓ ✕ ⚠ ▶ ‹ › en la interfaz, ni otros paquetes de iconos.
- Los iconos viven en `src/icons/<nombre>.svg` y se pintan con el componente `src/components/Icon.jsx`:
  ```jsx
  import Icon from '../components/Icon'
  <Icon n="check" />
  ```
  Heredan el color y el tamaño del texto (`currentColor`, 1.15em).
- Nombres disponibles ahora: home, routines, exercises, places, history, plus, check, close, back, next, up, down, right, play, swap, redo, trash, bulb, warn, bolt, calendar, trophy, book, link, trend, note, fire, sparkles, flag, party, muscle, minus, alarm, bell, info, chart, refresh, grip, pause, stopwatch, layers, copy, search.
- Para añadir uno nuevo: copia el SVG del pack (`svg/fi-rr-<nombre>.svg`) a `src/icons/` con un nombre corto en inglés. Si no tienes los SVG, se pueden extraer de la fuente `uicons-regular-rounded` del paquete npm `@flaticon/flaticon-uicons` (código del glifo en `css/all/all.css`, `.fi-rr-<nombre>:before`). Se carga solo (`import.meta.glob`); no hay que registrarlo. Si el pack no está a mano, pide al usuario que lo suba de nuevo; si no hay un icono que encaje, elige el más parecido del pack y dilo.
- Excepción: texto que sale de la app, como el título del evento de calendario en `Reminders.jsx`, donde un emoji es texto plano.
- El pack suele pedir atribución a Flaticon en su licencia gratuita: consulta las condiciones antes de publicar.

## Convenciones

- Interfaz en español. Navegación por hash (`#/vista/param`) en `src/App.jsx`.
- Las rutinas guardan ejercicios como `{ exercise_id, sets, reps, rest, weight?, note?, circuit?, scheme?, amrap?, dist? }`. En ejercicios de tiempo/cardio, `reps` son segundos.
- Rutinas por bloques (`src/blocks.js`): cada ejercicio lleva `block: { id, type, name, rounds?, rest?, restRound?, minutes?, every?, cap?, work? }` con la configuración de su bloque, y `circuit = block.id` si el bloque se hace en grupo. Tipos: calentamiento, normal, circuito, emom, amrap, fortime, tabata, estiramiento. `restCustom: true` marca una pausa cambiada a mano en un circuito. `toBlocks`/`fromBlocks` convierten entre la lista plana y los bloques (también las rutinas antiguas sin `block`). Calentamiento y estiramiento no se guardan en el historial.
- Programas (`src/programs.js`, vista `src/views/Program.jsx`, `#/programa/<id|nuevo>`): tabla `programs` (id, name, notes) y en cada rutina `program_id`, `program_day` (orden) y `weekday` (1 = lunes … 7 = domingo, opcional). Sin clave foránea a propósito (cola sin conexión). `programToday` decide qué toca hoy (por día de la semana o la siguiente a la última hecha). `saveTemplate` conserva los campos del programa si no se pasan.
- La sesión en marcha está en `src/views/Session.jsx` (ejercicios sueltos) y `src/views/BlockRunner.jsx` (bloques). Audio, cuenta atrás y pantalla encendida: `src/components/timer.jsx`. Arrastrar y soltar con puntero: `src/components/dnd.jsx`.
- En pantallas de 1000 px o más, las pestañas pasan a un menú lateral y el editor de rutinas muestra la biblioteca de ejercicios a la derecha.
- La biblioteca de sesiones prediseñadas está en `src/library.js` y solo debe usar ids de ejercicio que existan en el catálogo de Supabase.
- Ejercicios propios: filas de `exercises` con `created_by` = usuario e id `u_…` (`saveExercise`/`deleteExercise` en `store.jsx`, formulario en `src/components/ExerciseForm.jsx`). Sus fotos van al bucket público `exercise-images` de Supabase Storage (carpeta = id del usuario) y en `images[]` se guarda la URL completa; usa `imgSrc()` de `data.js` para pintar cualquier foto.
- IA: Edge Function `supabase/functions/coach` (`kind`: `generate`, `describe` = ficha de un ejercicio, `import` = rutinas desde enlace/texto/capturas; lectura de enlaces en `source.ts`). Se despliega aparte de Vercel (Supabase, `verify_jwt` desactivado porque valida el token ella misma). Pantalla de importar: `src/views/Import.jsx` (`#/importar`, admite `#/importar/<url>`).
- Verifica con `npx vite build` antes de subir.
