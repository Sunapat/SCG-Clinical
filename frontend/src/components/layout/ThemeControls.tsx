import { Sun, Moon } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'
import { useLanguage } from '../../context/LanguageContext'

// Equal-sized segments keep the sliding indicator aligned in Settings.
// Visible icons only; localized labels remain available to assistive technology.
export default function ThemeControls() {
  const { theme, setTheme } = useTheme()
  const { lang } = useLanguage()
  const th = lang === 'th'
  const options = [
    { value: 'light', Icon: Sun, label: th ? 'โหมดสว่าง' : 'Light mode' },
    { value: 'dark', Icon: Moon, label: th ? 'โหมดมืด' : 'Dark mode' },
  ] as const
  return (
    <div className="v16-theme-controls" data-selected={theme}
      role="group" aria-label={th ? 'รูปแบบการแสดงผล' : 'Appearance'}>
      {options.map(({ value, Icon, label }) => (
        <button key={value} type="button" aria-pressed={theme === value}
          aria-label={label} title={label} onClick={() => setTheme(value)}>
          <Icon size={23} strokeWidth={2} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
