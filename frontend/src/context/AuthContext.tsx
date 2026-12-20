import { createContext, useContext, useState, type ReactNode } from 'react'
import type { User } from '../types'
import { login as apiLogin } from '../services/api'

const SESSION_KEY = 'leg_swelling_monitor_user_v1'

interface AuthContextValue {
  user: User | null
  login: (username: string, password: string) => Promise<User>
  logout: () => void
  refreshUser: (next: User) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY)
      return raw ? (JSON.parse(raw) as User) : null
    } catch {
      return null
    }
  })

  const login = async (username: string, password: string) => {
    const loggedIn = await apiLogin(username, password)
    setUser(loggedIn)
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(loggedIn))
    return loggedIn
  }

  const logout = () => {
    setUser(null)
    sessionStorage.removeItem(SESSION_KEY)
  }

  const refreshUser = (next: User) => {
    setUser(next)
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
