import { useEffect, useState } from 'react'
import { Image, X } from 'lucide-react'
import type { Lang } from '../i18n/translations'

function PhotoPreview({ file, lang }: { file: File; lang: Lang }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    setFailed(false)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return url && !failed ? <img src={url} alt={file.name} onError={() => setFailed(true)} /> : <div className="supporting-photo-fallback"><Image aria-hidden="true" />{lang === 'th' ? 'ไม่สามารถแสดงตัวอย่าง' : 'Preview unavailable'}</div>
}

export default function SupportingPhotos({ files, disabled, lang, onRemove }: { files: File[]; disabled: boolean; lang: Lang; onRemove?: (index: number) => void }) {
  const th = lang === 'th'
  return <div className="supporting-photos">
    <p role="status">{th ? 'ภาพเพิ่มเติม' : 'Supporting photos'}: {files.length}</p>
    <ul className="supporting-photo-grid">
      {files.map((file, index) => <li key={`${file.name}-${file.lastModified}-${file.size}-${index}`}>
        <PhotoPreview file={file} lang={lang} />
        <span className="supporting-photo-name">{file.name}</span>
        {onRemove && <button className="btn btn-outline" type="button" disabled={disabled} onClick={() => onRemove(index)} aria-label={`${th ? 'นำภาพออก' : 'Remove photo'} ${index + 1}: ${file.name}`}><X size={16} aria-hidden="true" />{th ? 'นำออก' : 'Remove'}</button>}
      </li>)}
    </ul>
  </div>
}
