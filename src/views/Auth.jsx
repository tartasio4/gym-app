import { useState } from 'react'
import { supabase } from '../store'

export default function Auth() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const redirect = window.location.origin
    let res
    if (mode === 'login') res = await supabase.auth.signInWithPassword({ email, password })
    else if (mode === 'signup') res = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
    else res = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect })
    setBusy(false)
    if (res.error) {
      const m = res.error.message
      setMsg({ err: true, text: /Invalid login/i.test(m) ? 'Email o contraseña incorrectos.' : /not confirmed/i.test(m) ? 'Confirma tu email antes de entrar (revisa tu bandeja de entrada).' : /rate limit/i.test(m) ? 'Demasiados intentos. Prueba de nuevo en unos minutos.' : m })
    } else if (mode === 'signup' && !res.data.session) setMsg({ text: 'Te hemos enviado un email para confirmar tu cuenta. Ábrelo y vuelve aquí para entrar.' })
    else if (mode === 'reset') setMsg({ text: 'Si el email existe, recibirás un enlace para cambiar la contraseña.' })
  }

  return (
    <div className="auth">
      <img src="/icon.svg" alt="" width="72" height="72" />
      <h1>Gym App</h1>
      <p className="muted">Tus entrenamientos, en el móvil y en el ordenador.</p>
      <form onSubmit={submit} className="card">
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        {mode !== 'reset' && (
          <label>Contraseña<input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        )}
        <button className="btn primary block" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Crear cuenta' : 'Enviar enlace'}
        </button>
        {msg && <p className={msg.err ? 'error' : 'ok'}>{msg.text}</p>}
      </form>
      <div className="row center gap">
        {mode !== 'login' && <button className="link" onClick={() => setMode('login')}>Ya tengo cuenta</button>}
        {mode !== 'signup' && <button className="link" onClick={() => setMode('signup')}>Crear cuenta</button>}
        {mode === 'login' && <button className="link" onClick={() => setMode('reset')}>He olvidado la contraseña</button>}
      </div>
    </div>
  )
}
