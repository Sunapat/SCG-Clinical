import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark'

const THEME_STORAGE_KEY = 'leg_swelling_theme_v3'
const GLASS_STORAGE_KEY = 'leg_swelling_glass_v3'
const CONTRAST_STORAGE_KEY = 'leg_swelling_contrast_v3'

interface ThemeContextValue {
  theme: ThemeMode
  setTheme: (next: ThemeMode) => void
  toggleTheme: () => void
  /** 0 = Solid frosted, 100 = Crystal Liquid Glass */
  glassTransparency: number
  setGlassTransparency: (val: number) => void
  highContrast: boolean
  setHighContrast: (next: boolean) => void
  toggleHighContrast: () => void
  resetAppearance: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY)
      if (saved === 'light' || saved === 'dark') return saved
    } catch {
      // ignore storage errors
    }
    return 'light'
  })

  const [glassTransparency, setGlassTransparencyState] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(GLASS_STORAGE_KEY)
      if (raw !== null) {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) return parsed
      }
    } catch {
      // ignore
    }
    return 44
  })

  const [highContrast, setHighContrastState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CONTRAST_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', theme)
    root.setAttribute('data-contrast', highContrast ? 'high' : 'normal')

    // Apple HIG 3-Layer Legibility Separation:
    // Chrome (sidebar, utility bar, frame) responds smoothly to Liquid Glass Transparency.
    // Content cards stay crisp & high-contrast so clinical tables & volumes remain effortless to read.
    const t = Math.max(0, Math.min(100, glassTransparency)) / 100
    const chromeAlpha = highContrast
      ? +(0.98 - t * 0.14).toFixed(3)
      : +(0.96 - t * 0.36).toFixed(3)
    const contentAlpha = highContrast
      ? 1
      : +(0.99 - t * 0.08).toFixed(3)
    const blurPx = Math.round(12 + t * 18)

    root.style.setProperty('--glass-chrome-alpha', String(chromeAlpha))
    root.style.setProperty('--glass-content-alpha', String(contentAlpha))
    root.style.setProperty('--glass-blur', `${blurPx}px`)

    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
      localStorage.setItem(GLASS_STORAGE_KEY, String(glassTransparency))
      localStorage.setItem(CONTRAST_STORAGE_KEY, String(highContrast))
    } catch {
      // ignore
    }
  }, [theme, glassTransparency, highContrast])

  const setTheme = (next: ThemeMode) => setThemeState(next)
  const toggleTheme = () => setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'))
  const setGlassTransparency = (val: number) =>
    setGlassTransparencyState(Math.max(0, Math.min(100, Math.round(val))))
  const setHighContrast = (next: boolean) => setHighContrastState(next)
  const toggleHighContrast = () => setHighContrastState((prev) => !prev)
  const resetAppearance = () => {
    setThemeState('light')
    setGlassTransparencyState(44)
    setHighContrastState(false)
  }

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        glassTransparency,
        setGlassTransparency,
        highContrast,
        setHighContrast,
        toggleHighContrast,
        resetAppearance,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
