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

// { name, summary, blocks: [{ type, name, rounds?, …, items: [{ exercise_id, sets, reps, scheme?, dist?, weight?, rest, note? }] }] }
export const aiGenerateSession = async ({ locationId, goal, minutes, focus, notes, format }) => {
  const r = await coach({ kind: 'generate', locationId, goal, minutes, focus, notes, format: format || 'auto' })
  if (!Array.isArray(r.blocks)) throw new Error('La IA devolvió una respuesta antigua. Inténtalo de nuevo en unos minutos.')
  return r
}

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

// Recetas a partir de un enlace, un texto o fotos
// { message, warnings, source, recipes: [{ name, summary, servings, minutes, tags, ingredients: [{ name, qty, unit, note, pantry }], steps }] }
export const aiImportRecipe = ({ url, text, notes, images }) => coach({ kind: 'recipe_import', url, text, notes, images })

// Recetas nuevas propuestas por la IA: { message, recipes } (mismo formato)
export const aiRecipeIdeas = ({ want, have, meal, minutes, servings, count, avoid }) => coach({ kind: 'recipe_ideas', want, have, meal, minutes, servings, count, avoid })
