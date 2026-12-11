import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { staff, tokenStore } from '../lib/api'
import type { StaffUser } from '../lib/types'

interface AuthCtx {
  user: StaffUser | null
  loading: boolean
  login: (u: string, p: string) => Promise<void>
  logout: () => void
}
const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null)
  const [loading, setLoading] = useState(!!tokenStore.get())

  useEffect(() => {
    if (!tokenStore.get()) return
    staff
      .me()
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('cbs:logout', onLogout)
    return () => window.removeEventListener('cbs:logout', onLogout)
  }, [])

  const login = useCallback(async (u: string, p: string) => {
    const r = await staff.login(u, p)
    tokenStore.set(r.token)
    setUser(r.user)
  }, [])
  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
  }, [])

  return <Ctx.Provider value={{ user, loading, login, logout }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside provider')
  return c
}
