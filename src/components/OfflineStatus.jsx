import { useEffect, useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { cachedCount, canCache, prefetch, routineImages } from '../offline'

// Línea de Preparar: descarga las fotos de los ejercicios de la sesión para tenerlas sin cobertura
export default function OfflineStatus({ items, locationId }) {
  const { exMap, machines, online } = useStore()
  const urls = routineImages({ items, location_id: locationId }, exMap, machines)
  const key = urls.join('|')
  const [st, setSt] = useState(null) // { have, total, busy, failed }
  const run = async (list) => {
    setSt({ have: await cachedCount(list), total: list.length, busy: true })
    const r = await prefetch(list, () => {})
    setSt({ have: await cachedCount(list), total: list.length, busy: false, failed: r.failed })
  }
  useEffect(() => {
    if (!canCache() || !urls.length) return
    let off = false
    ;(async () => {
      const have = await cachedCount(urls)
      if (off) return
      setSt({ have, total: urls.length, busy: false })
      if (have < urls.length && navigator.onLine) run(urls)
    })()
    return () => { off = true }
  }, [key, online]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!canCache() || !urls.length || !st) return null
  const all = st.have >= st.total
  return (
    <p className={'muted small prep-offline' + (all ? ' ok' : '')}>
      <Icon n={all ? 'check' : st.busy ? 'refresh' : 'info'} />{' '}
      {all ? `Lista para entrenar sin cobertura: fotos y fichas guardadas en el móvil (${st.total} foto${st.total === 1 ? '' : 's'}).`
        : st.busy ? `Guardando las fotos para entrenar sin cobertura… ${st.have} de ${st.total}`
        : <>Sin cobertura verías las fichas, pero faltan {st.total - st.have} de {st.total} fotos.{online && <> <button className="link inline" onClick={() => run(urls)}>Descargar ahora</button></>}</>}
    </p>
  )
}
