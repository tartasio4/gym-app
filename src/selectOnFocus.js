// Al entrar en un campo de números (kilos, repeticiones, segundos…), su contenido queda
// seleccionado para escribir encima sin borrar antes. En iPhone el toque que da el foco
// puede quitar la selección al soltar: se evita ese primer mouseup y se vuelve a seleccionar.
const isNum = (t) => t instanceof HTMLInputElement && !t.readOnly && !t.disabled &&
  (t.type === 'number' || t.inputMode === 'decimal' || t.inputMode === 'numeric')

export function installSelectOnFocus() {
  document.addEventListener('focusin', (e) => {
    const t = e.target
    if (!isNum(t) || t.value === '') return
    const sel = () => { if (document.activeElement === t) { try { t.select() } catch { /* nada */ } } }
    sel()
    setTimeout(sel, 0)
    const up = (ev) => { if (ev.target === t) ev.preventDefault(); sel() }
    t.addEventListener('mouseup', up, { once: true })
    setTimeout(() => t.removeEventListener('mouseup', up), 600)
    keepVisible(t)
  })
}

// Con el teclado abierto, el campo en el que se escribe no debe quedar tapado: si se sale de lo visible, se centra
function keepVisible(t) {
  const vv = window.visualViewport
  if (!vv) return
  const check = () => {
    if (document.activeElement !== t) return
    const r = t.getBoundingClientRect()
    if (r.top < 60 || r.bottom > vv.height - 10) t.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  setTimeout(check, 350) // tras abrirse el teclado
}
