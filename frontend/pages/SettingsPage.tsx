import { Languages, SunMoon } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import { useTheme } from '../context/ThemeContext'
import ThemeControls from '../components/layout/ThemeControls'
import AuthTopbar from '../components/AuthTopbar'

export default function SettingsPage({ publicPage = false }: { publicPage?: boolean }) {
  const { lang, setLang, t } = useLanguage()
  const { theme } = useTheme()
  const th = lang === 'th'
  const content = (
    <section className="v16-settings fig-page">
      <header className="fig-head">
        <h1>{th ? 'การตั้งค่า' : 'Settings'}</h1>
        <p>{th ? 'ปรับภาษาและรูปแบบการแสดงผลบนอุปกรณ์นี้' : 'Manage language and appearance on this device.'}</p>
      </header>
      <section className="card v16-settings-card" aria-labelledby="settings-language">
        <h2 id="settings-language"><Languages size={24} aria-hidden="true" />{th ? 'ภาษา' : 'Language'}</h2>
        <p>{th ? 'เลือกภาษาของหน้าจอ ข้อมูลทางการแพทย์จะไม่ถูกแปลหรือเปลี่ยนแปลง' : 'Choose the interface language. Medical record content is not translated or changed.'}</p>
        <div className="v16-language-options" role="group" aria-labelledby="settings-language">
          <button className="btn" type="button" aria-pressed={lang === 'th'} onClick={() => setLang('th')} lang="th">ภาษาไทย</button>
          <button className="btn" type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en">English</button>
        </div>
      </section>
      <section className="card v16-settings-card" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance"><SunMoon size={24} aria-hidden="true" />{th ? 'รูปแบบการแสดงผล' : 'Appearance'}</h2>
        <p>{th ? 'เลือกรูปแบบการแสดงผลที่ต้องการ การตั้งค่าจะถูกบันทึกบนอุปกรณ์นี้' : 'Choose your preferred appearance. Your selection is saved on this device.'}</p>
        <ThemeControls />
        <p className="settings-current-appearance" aria-live="polite">{th ? 'ปัจจุบัน: ' : 'Current: '}{theme === 'light' ? t.nav.lightMode : t.nav.darkMode}</p>
      </section>
    </section>
  )
  return publicPage ? <div className="auth-page"><AuthTopbar />{content}</div> : content
}
