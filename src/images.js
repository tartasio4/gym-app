// Reduce una foto en el propio móvil antes de subirla: lado mayor `max` px, JPEG.
// createImageBitmap respeta la orientación EXIF de las fotos del iPhone.
export async function shrinkImage(file, max = 1000, quality = 0.82) {
  let src
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch {
    src = await new Promise((ok, ko) => {
      const img = new Image()
      img.onload = () => ok(img)
      img.onerror = () => ko(new Error('No se pudo leer la imagen.'))
      img.src = URL.createObjectURL(file)
    })
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight
  const k = Math.min(1, max / Math.max(w0, h0))
  const w = Math.round(w0 * k), h = Math.round(h0 * k)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
  ctx.drawImage(src, 0, 0, w, h)
  src.close?.()
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('No se pudo procesar la imagen.'))), 'image/jpeg', quality))
}

export const blobToBase64 = (blob) => new Promise((ok, ko) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1])
  r.onerror = () => ko(new Error('No se pudo leer la imagen.'))
  r.readAsDataURL(blob)
})

// Imagen lista para la IA: { media_type, data }
export const imageForAi = async (file, max = 1568) => ({ media_type: 'image/jpeg', data: await blobToBase64(await shrinkImage(file, max, 0.85)) })
