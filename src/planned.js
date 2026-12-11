// Sesión preparada para luego (una sola, tabla planned_sessions, sincronizada): lo que se ve en Preparar tal cual.
// plan = { name, template_id (la principal), location_id, parts: [{ tpl_id, name }] en orden, items (lista plana) }
// Los ejercicios de la principal no llevan `src`; los de cada rutina añadida, `src` = su id.
import { go } from './nav'

const REVIEW = 'gym:reviewPlan'
export const partOf = (plan, it) => it.src || plan.template_id
export const planName = (parts) => parts.map((p) => p.name).join(' + ')

// Reordenar las rutinas (y sus ejercicios) de la sesión guardada
export function movePart(plan, i, d) {
  const parts = [...plan.parts]
  if (!parts[i] || !parts[i + d]) return plan
  ;[parts[i], parts[i + d]] = [parts[i + d], parts[i]]
  const items = parts.flatMap((p) => plan.items.filter((it) => partOf(plan, it) === p.tpl_id))
  return { ...plan, parts, items, name: planName(parts) }
}

// Quitar una rutina; si es la principal, pasa a serlo la primera que quede
export function removePart(plan, id) {
  const parts = plan.parts.filter((p) => p.tpl_id !== id)
  if (!parts.length) return null
  let items = plan.items.filter((it) => partOf(plan, it) !== id)
  let template_id = plan.template_id
  if (id === template_id) {
    template_id = parts[0].tpl_id
    items = items.map((it) => (it.src === template_id ? (({ src, ...rest }) => rest)(it) : it)) // eslint-disable-line no-unused-vars
  }
  return { ...plan, parts, items, template_id, name: planName(parts) }
}

// «Revisar»: abre Preparar con la sesión guardada cargada
export const reviewPlan = (plan) => { try { sessionStorage.setItem(REVIEW, plan.template_id) } catch { /* */ } go('preparar', plan.template_id) }
export const takeReview = (tplId) => { try { return sessionStorage.getItem(REVIEW) === tplId } catch { return false } }
export const clearReview = () => { try { sessionStorage.removeItem(REVIEW) } catch { /* */ } }
