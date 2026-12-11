import clsx from 'clsx'
import { Archive, BarChart3, ListOrdered, LogOut, MonitorSmartphone, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { Button, Field, Logo, Spinner, inputCls } from '../components/ui'
import { ApiError } from '../lib/api'
import { useAuth } from './auth'

export function StaffLayout() {
  const { user, loading, logout } = useAuth()
  const loc = useLocation()
  if (loading)
    return (
      <div className="grid h-full place-items-center">
        <Spinner className="size-8 text-ink-soft" />
      </div>
    )
  if (!user) return <Navigate to="/staff/login" state={{ from: loc.pathname }} replace />

  const nav = [
    { to: '/staff/queue', label: 'Teller queue', icon: ListOrdered },
    { to: '/staff/records', label: 'Signed records', icon: Archive },
    ...(user.role === 'manager' ? [{ to: '/staff/manager', label: 'Branch overview', icon: BarChart3 }] : []),
  ]
  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col bg-ink text-white">
        <div className="tibeb h-2" aria-hidden />
        <div className="px-5 py-6">
          <Logo dark />
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors',
                  isActive ? 'bg-white/10 font-medium text-white' : 'text-white/60 hover:bg-white/5 hover:text-white',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <n.icon className={clsx('size-5', isActive && 'text-gold')} />
                  {n.label}
                </>
              )}
            </NavLink>
          ))}
          <Link to="/kiosk" target="_blank" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] text-white/60 hover:bg-white/5 hover:text-white">
            <MonitorSmartphone className="size-5" /> Open kiosk
          </Link>
        </nav>
        <div className="m-3 rounded-2xl bg-white/5 p-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-full bg-gold font-semibold text-ink">
              {user.full_name
                .split(' ')
                .map((p) => p[0])
                .join('')}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{user.full_name}</div>
              <div className="text-xs capitalize text-white/50">
                {user.role}
                {user.counter && ` · ${user.counter}`}
              </div>
            </div>
          </div>
          <button onClick={logout} className="mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-white/60 hover:bg-white/10 hover:text-white">
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  )
}

export function Login() {
  const { user, login } = useAuth()
  const loc = useLocation()
  const [username, setU] = useState('')
  const [password, setP] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (user) return <Navigate to={(loc.state as { from?: string })?.from ?? (user.role === 'manager' ? '/staff/manager' : '/staff/queue')} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await login(username, password)
    } catch (e) {
      setErr(e instanceof ApiError ? String(e.detail) : 'Cannot reach the server')
    } finally {
      setBusy(false)
    }
  }
  const demo = [
    { u: 'teller', p: 'teller123', label: 'Teller · Counter 1' },
    { u: 'teller2', p: 'teller123', label: 'Teller · Counter 2' },
    { u: 'manager', p: 'manager123', label: 'Branch manager' },
  ]

  return (
    <div className="grid h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-white lg:flex">
        <div className="tibeb absolute inset-x-0 top-0 h-3" aria-hidden />
        <Logo dark />
        <div>
          <h1 className="max-w-md text-5xl font-bold leading-tight tracking-tight">
            Every form arrives <span className="text-gold">complete</span>, signed and ready to verify.
          </h1>
          <p className="mt-6 max-w-md text-lg text-white/60">
            Customers prepare deposit, withdrawal and transfer slips in Amharic at the kiosk. You verify identity, check the account and
            complete the transaction — the system keeps a signed, tamper-evident PDF.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-white/40">
          <ShieldCheck className="size-4" /> Academic prototype · synthetic data only · no money is moved
        </div>
      </div>
      <div className="flex items-center justify-center p-8">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight">Staff sign in</h2>
            <p className="mt-1 text-muted">Tellers and branch managers</p>
          </div>
          <Field label="Username">
            <input className={inputCls} value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoFocus />
          </Field>
          <Field label="Password" error={err}>
            <input className={inputCls} type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!username || !password}>
            Sign in
          </Button>
          <div className="rounded-2xl border border-dashed border-line-strong p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Demo accounts</div>
            <div className="space-y-1.5">
              {demo.map((d) => (
                <button
                  type="button"
                  key={d.u}
                  onClick={() => {
                    setU(d.u)
                    setP(d.p)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-paper-2"
                >
                  <span>{d.label}</span>
                  <span className="font-mono text-xs text-muted">
                    {d.u} / {d.p}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
