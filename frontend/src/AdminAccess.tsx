import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Admin from './Admin'
import { api, ApiError } from './adminApi'

export default function AdminAccess() {
  const [status, setStatus] = useState<'checking' | 'signed-out' | 'signed-in' | 'error'>('checking')
  const [opened, setOpened] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const passwordInput = useRef<HTMLInputElement>(null)
  const signedOut = useCallback(() => {
    clearTimeout(timer.current)
    setStatus('signed-out')
    setError('Please log in to continue. Any open album selection has been kept.')
  }, [])
  const accept = useCallback((session: { expires_in: number }) => {
    setStatus('signed-in')
    setOpened(true)
    setError('')
    clearTimeout(timer.current)
    timer.current = setTimeout(signedOut, session.expires_in * 1000)
  }, [signedOut])

  const check = useCallback(async (signal?: AbortSignal) => {
    try {
      const session = await api('/api/admin/session', { signal })
      if (!signal?.aborted) accept(session)
    }
    catch (failure) {
      if (signal?.aborted) return
      if (failure instanceof ApiError && failure.status === 401) setStatus('signed-out')
      else {
        setStatus('error')
        setError(failure instanceof ApiError ? failure.message : 'Could not check your session. Check the backend connection and retry.')
      }
    }
  }, [accept])

  useEffect(() => {
    const controller = new AbortController()
    // check only updates state after the session HTTP request settles.
    // oxlint-disable-next-line react/set-state-in-effect
    void check(controller.signal)
    window.addEventListener('owner-session-expired', signedOut)
    return () => { controller.abort(); clearTimeout(timer.current); window.removeEventListener('owner-session-expired', signedOut) }
  }, [check, signedOut])
  useEffect(() => { if (status === 'signed-out') passwordInput.current?.focus() }, [status])

  async function login(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      accept(await api('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) }))
      setPassword('')
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not log in. Check the backend connection and retry.')
      passwordInput.current?.focus()
    } finally { pending.current = false; setBusy(false) }
  }

  async function logout() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await api('/api/admin/logout', { method: 'POST' })
      signedOut()
    } catch {
      setError('Logout could not be confirmed. Retry logout when the backend is reachable.')
    } finally { pending.current = false; setBusy(false) }
  }

  return <>
    {status !== 'signed-in' && <main className="admin admin-login">
      <header className="admin-header"><h1>Owner access</h1><a href="/">View gallery</a></header>
      {status === 'checking' && <p role="status">Checking session…</p>}
      {error && <p id="login-error" className="admin-error" role="alert">{error}</p>}
      {status === 'error' && <button onClick={() => { setStatus('checking'); setError(''); void check() }}>Retry session check</button>}
      {status === 'signed-out' && <form onSubmit={login} aria-busy={busy}>
        <label htmlFor="owner-password">Password</label>
        <input ref={passwordInput} id="owner-password" name="password" type="password" autoComplete="current-password" required maxLength={1024} value={password} aria-describedby={error ? 'login-error' : undefined} onChange={event => setPassword(event.target.value)} />
        <p><button disabled={busy} type="submit">{busy ? 'Logging in…' : 'Log in'}</button></p>
      </form>}
    </main>}
    {status === 'signed-in' && error && <p className="admin admin-error" role="alert">{error}</p>}
    {opened && <div hidden={status !== 'signed-in'} inert={status !== 'signed-in' || busy}>
      <Admin active={status === 'signed-in'} onLogout={() => void logout()} loggingOut={busy} />
    </div>}
  </>
}
