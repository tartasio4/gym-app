import { supabase } from './store'

// Llama a la Edge Function "coach" (la clave de la IA vive en el servidor)
async function coach(body) {
  if (!navigator.onLine) throw new Error('Necesitas conexión a internet para usar la IA.')
  const { data, error } = await supabase.functions.invoke('coach', { body })
  if (error) {
    let msg = 'No se pudo contactar con la IA.'
    try { msg = (await error.context.json()).error || msg } catch { /* sin cuerpo */ }
    throw new Error(msg)
  }
  return data
}

// { name, summary, items: [{ exercise_id, sets, reps, weight, rest, note }] }
export const aiGenerateSession = ({ locationId, goal, minutes, focus, notes }) =>
  coach({ kind: 'generate', locationId, goal, minutes, focus, notes })

// Ficha de un ejercicio nuevo a partir del nombre (y, si hay, una foto)
// { name, level, category, metric, primary_muscles, secondary_muscles, equipment, instructions, tips, errors }
export const aiDescribeExercise = ({ name, notes, images }) => coach({ kind: 'describe', name, notes, images })

// Rutinas a partir de un enlace, un texto o capturas
// { source, message, warnings, routines: [{ name, summary, blocks: [{ type, ..., items }] }], new_exercises }
export const aiImportRoutine = ({ url, text, notes, images }) => coach({ kind: 'import', url, text, notes, images })

// Ejercicios extra para la sesión en curso
// { message, blocks: [{ type, name, …, items }] }
export const aiExtendSession = ({ minutes, focus, notes, locationId, done }) => coach({ kind: 'extend', minutes, focus, notes, locationId, done })

// Aparato a partir de una foto: { name, equipment, exercise_ids, new_exercises, message }
export const aiMachine = ({ name, notes, images }) => coach({ kind: 'machine', name, notes, images })
