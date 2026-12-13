// Lectura de la fuente de una rutina a partir de un enlace: artículos, YouTube, Instagram…
// Todo es "mejor esfuerzo": si algo falla se devuelve lo que se haya podido leer y un aviso.

export type Img = { media_type: string; data: string }
export type Source = { url: string; title: string; text: string; images: Img[]; warnings: string[] }

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const BOT_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
const MAX_TEXT = 40000
const MAX_HTML = 3_000_000
const MAX_IMG = 4_500_000

// Solo direcciones públicas http(s)
export function checkUrl(raw: string): URL {
  let u: URL
  try { u = new URL(raw.trim()) } catch { throw new Error('El enlace no es válido.') }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Solo se admiten enlaces http o https.')
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') && !h.includes(':') ||
    /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || (h.includes(':') && /^(::|f[cd]|fe80)/.test(h)) || /^\d+$/.test(h)) {
    throw new Error('Ese enlace no se puede abrir.')
  }
  return u
}

async function get(url: string, ua = BROWSER_UA, timeout = 12000) {
  // Cookie de consentimiento: sin ella, YouTube muestra su aviso de cookies en la UE
  const cookie: Record<string, string> = /(^|\.)youtube\.com$/.test(new URL(url).hostname) ? { Cookie: 'SOCS=CAI; CONSENT=YES+1' } : {}
  const res = await fetch(url, {
    headers: { ...cookie, 'User-Agent': ua, 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8', Accept: 'text/html,application/xhtml+xml,application/json,image/*;q=0.9,*/*;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  })
  // Tras las redirecciones, la dirección final también debe ser pública
  if (res.url) checkUrl(res.url)
  return res
}

async function readText(res: Response) {
  const len = Number(res.headers.get('content-length') || 0)
  if (len > MAX_HTML) throw new Error('La página es demasiado grande.')
  const buf = await res.arrayBuffer()
  return new TextDecoder().decode(buf.byteLength > MAX_HTML ? buf.slice(0, MAX_HTML) : buf)
}

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function fetchImage(url: string): Promise<Img | null> {
  try {
    checkUrl(url)
    const res = await get(url, BROWSER_UA, 10000)
    if (!res.ok) return null
    const type = (res.headers.get('content-type') || '').split(';')[0].trim()
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return null
    const buf = await res.arrayBuffer()
    if (!buf.byteLength || buf.byteLength > MAX_IMG) return null
    return { media_type: type, data: toBase64(buf) }
  } catch { return null }
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', iexcl: '¡', iquest: '¿', ntilde: 'ñ', Ntilde: 'Ñ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', uuml: 'ü', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', times: '×', deg: '°', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', middot: '·' }
export const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? m)
const safeChar = (n: number) => { try { return String.fromCodePoint(n) } catch { return '' } }

function meta(html: string, key: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i')
  const tag = html.match(re)?.[0]
  const c = tag?.match(/content=(["'])([\s\S]*?)\1/i)?.[2]
  return c ? decode(c).trim() : ''
}

// Etiqueta HTML, aunque algún atributo entre comillas contenga «>»
const TAG = /<\/?[a-zA-Z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/g

// Texto legible de una página HTML (conserva saltos de línea de párrafos y listas)
export function htmlToText(html: string) {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template|form|button|select)\b[\s\S]*?<\/\1>/gi, ' ')
  const main = s.match(/<(article|main)\b[\s\S]*<\/\1>/i)?.[0]
  if (main && main.length > 800) s = main
  s = s
    .replace(/<\/?(nav|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|ul|ol|table|blockquote|pre)>/gi, '\n')
    .replace(/<(td|th)\b[^>]*>/gi, ' | ')
    .replace(TAG, ' ')
  s = decode(s).replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return s
}

export const youtubeId = (u: URL) => {
  const h = u.hostname.replace(/^(www\.|m\.|music\.)/, '')
  if (h === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null
  if (h !== 'youtube.com' && h !== 'youtube-nocookie.com') return null
  if (u.searchParams.get('v')) return u.searchParams.get('v')
  const m = u.pathname.match(/^\/(shorts|live|embed|v)\/([\w-]{6,})/)
  return m ? m[2] : null
}

// JSON incrustado en una página: var x = {...};
function embeddedJson(html: string, name: string) {
  const i = html.indexOf(name)
  if (i < 0) return null
  const start = html.indexOf('{', i)
  if (start < 0) return null
  let depth = 0, inStr = false, esc = false
  for (let k = start; k < html.length && k < start + 3_000_000; k++) {
    const c = html[k]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) { try { return JSON.parse(html.slice(start, k + 1)) } catch { return null } }
  }
  return null
}

async function youtube(id: string, src: Source) {
  src.url = `https://www.youtube.com/watch?v=${id}`
  let player: any = null
  try {
    const html = await readText(await get(src.url + '&hl=es'))
    player = embeddedJson(html, 'ytInitialPlayerResponse')
    if (!player) src.title = meta(html, 'og:title')
  } catch { /* sigue con lo que haya */ }
  const vd = player?.videoDetails
  if (vd) {
    src.title = vd.title || src.title
    src.text = `Canal: ${vd.author || '—'}\nDescripción del vídeo:\n${vd.shortDescription || '(sin descripción)'}`
  }
  if (!src.title) {
    try {
      const o = await (await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(src.url)}`)).json()
      src.title = o.title || ''
      if (o.author_name) src.text = `Canal: ${o.author_name}`
    } catch { /* nada */ }
  }
  // Subtítulos (si el vídeo los tiene y YouTube deja leerlos)
  const tracks: any[] = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || []
  const pick = tracks.find((t) => t.languageCode?.startsWith('es') && t.kind !== 'asr') || tracks.find((t) => t.languageCode?.startsWith('es')) ||
    tracks.find((t) => t.languageCode?.startsWith('en')) || tracks[0]
  let transcript = ''
  if (pick?.baseUrl) {
    try {
      const raw = await readText(await get(pick.baseUrl.replace(/&fmt=[^&]*/, '') + '&fmt=json3'))
      if (raw.trim().startsWith('{')) {
        transcript = (JSON.parse(raw).events || []).map((e: any) => (e.segs || []).map((s: any) => s.utf8).join('')).join(' ')
      } else {
        transcript = [...raw.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => decode(decode(m[1]))).join(' ')
      }
      transcript = transcript.replace(/\s+/g, ' ').trim()
    } catch { /* sin subtítulos */ }
  }
  if (transcript) src.text += `\n\nTranscripción del vídeo (${pick.languageCode}):\n${transcript}`
  else src.warnings.push('No se han podido leer los subtítulos del vídeo: solo se ha usado el título y la descripción.')
  // La miniatura a veces lleva la rutina escrita
  const thumb = await fetchImage(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
  if (thumb) src.images.push(thumb)
}

async function social(u: URL, src: Source) {
  let html = ''
  try { html = await readText(await get(u.href, BOT_UA)) } catch { /* nada */ }
  if (!html || !meta(html, 'og:description')) { try { html = await readText(await get(u.href)) } catch { /* nada */ } }
  const desc = meta(html, 'og:description') || meta(html, 'description')
  src.title = meta(html, 'og:title') || ''
  src.text = desc ? `Texto de la publicación:\n${desc}` : ''
  const img = meta(html, 'og:image')
  if (img) { const i = await fetchImage(new URL(img, u).href); if (i) src.images.push(i) }
  if (!desc) src.warnings.push('La red social no deja leer esta publicación. Si no sale bien, haz capturas de pantalla o copia el texto y pégalo.')
  else src.warnings.push('De las redes sociales solo se puede leer el texto y la imagen de portada. Si la rutina está en el vídeo o en otras fotos del carrusel, añade capturas.')
}

export async function fetchSource(raw: string): Promise<Source> {
  const u = checkUrl(raw)
  const src: Source = { url: u.href, title: '', text: '', images: [], warnings: [] }
  const yt = youtubeId(u)
  if (yt) { await youtube(yt, src); return finish(src) }
  const host = u.hostname.replace(/^www\./, '')
  if (/(^|\.)(instagram\.com|tiktok\.com|facebook\.com|fb\.watch|threads\.net|x\.com|twitter\.com)$/.test(host)) { await social(u, src); return finish(src) }

  let res: Response
  try { res = await get(u.href) } catch { throw new Error('No se ha podido abrir el enlace.') }
  if (!res.ok) throw new Error(`La página respondió con un error (${res.status}).`)
  const type = (res.headers.get('content-type') || '').toLowerCase()
  if (type.startsWith('image/')) {
    const i = await fetchImage(res.url || u.href)
    if (!i) throw new Error('No se ha podido leer la imagen.')
    src.images.push(i); return finish(src)
  }
  if (type.includes('pdf')) throw new Error('Los PDF no se pueden leer desde un enlace: haz capturas de las páginas con la rutina.')
  const html = await readText(res)
  src.title = meta(html, 'og:title') || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()
  src.text = type.includes('html') || /<html|<body/i.test(html) ? htmlToText(html) : html
  // Las webs de recetas suelen traer la receta en JSON-LD (schema.org/Recipe): más fiel que el texto de la página
  const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim()).filter((j) => /"@type"\s*:\s*\[?\s*"Recipe"/.test(j))
  if (ld.length) src.text = `Datos estructurados de la receta (JSON-LD):\n${ld.join('\n').slice(0, 15000)}\n\n${src.text}`
  if (src.text.length < 600) {
    const d = meta(html, 'og:description')
    if (d && !src.text.includes(d)) src.text = d + '\n' + src.text
    const img = meta(html, 'og:image')
    if (img) { const i = await fetchImage(new URL(img, u).href); if (i) src.images.push(i) }
  }
  return finish(src)
}

function finish(src: Source) {
  if (src.text.length > MAX_TEXT) { src.text = src.text.slice(0, MAX_TEXT); src.warnings.push('La página es muy larga: solo se ha leído el principio.') }
  if (!src.text.trim() && !src.images.length) throw new Error('No se ha podido leer nada de ese enlace. Prueba con capturas de pantalla o pega el texto.')
  return src
}
