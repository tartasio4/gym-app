import { supabase } from './store'

// Llama a la Edge Function "coach" (la clave de la IA vive en el servidor)
export async function aiGenerateSession({ locationId, goal, minutes, focus, notes }) {
  const { data, error } = await supabase.functions.invoke('coach', {
    body: { kind: 'generate', locationId, goal, minutes, focus, notes },
  })
  if (error) {
    let msg = 'No se pudo contactar con la IA.'
    try { msg = (await error.context.json()).error || msg } catch { /* sin cuerpo */ }
    throw new Error(msg)
  }
  return data // { name, summary, items: [{ exercise_id, sets, reps, weight, rest, note }] }
}
