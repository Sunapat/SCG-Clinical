import type { ExamRecord } from '../types'
import { useLanguage } from '../context/LanguageContext'
import { useTheme } from '../context/ThemeContext'

interface TrendChartProps {
  exams: ExamRecord[]
}

export default function TrendChart({ exams }: TrendChartProps) {
  const { t } = useLanguage()
  const { theme } = useTheme()

  const sorted = [...exams].sort((a, b) => a.visitNumber - b.visitNumber).slice(-10)
  const values: number[] = []
  sorted.forEach((e) => {
    if (e.left?.volumeCm3) values.push(e.left.volumeCm3)
    if (e.right?.volumeCm3) values.push(e.right.volumeCm3)
  })

  if (sorted.length === 0 || values.length === 0) {
    return <div className="empty-box">{t.trend.empty}</div>
  }

  const w = 680
  const h = 230
  const padL = 62
  const padR = 26
  const padT = 24
  const padB = 42

  const minV = Math.floor(Math.min(...values) * 0.92)
  const maxV = Math.ceil(Math.max(...values) * 1.06)
  const spanV = Math.max(10, maxV - minV)

  const xAt = (i: number) =>
    sorted.length === 1
      ? (padL + w - padR) / 2
      : padL + (i / (sorted.length - 1)) * (w - padL - padR)
  const yAt = (v: number) => padT + (1 - (v - minV) / spanV) * (h - padT - padB)

  const yTicks = [0, 0.33, 0.66, 1].map((tk) => Math.round(minV + tk * spanV))

  const leftPts = sorted
    .map((e, i) => (e.left?.volumeCm3 ? { x: xAt(i), y: yAt(e.left.volumeCm3), v: e.left.volumeCm3 } : null))
    .filter((p): p is { x: number; y: number; v: number } => p !== null)

  const rightPts = sorted
    .map((e, i) => (e.right?.volumeCm3 ? { x: xAt(i), y: yAt(e.right.volumeCm3), v: e.right.volumeCm3 } : null))
    .filter((p): p is { x: number; y: number; v: number } => p !== null)

  const leftColor = theme === 'dark' ? '#89B6F9' : '#3B82F6'
  const rightColor = theme === 'dark' ? '#34D399' : '#10B981'
  const gridColor = theme === 'dark' ? 'rgba(226, 236, 253, 0.12)' : 'rgba(15, 23, 42, 0.08)'
  const axisColor = theme === 'dark' ? 'rgba(226, 236, 253, 0.25)' : 'rgba(15, 23, 42, 0.18)'
  const labelColor = theme === 'dark' ? '#94A3B8' : '#64748B'

  const leftArea =
    leftPts.length > 1
      ? `M ${leftPts[0].x},${h - padB} ` +
        leftPts.map((p) => `L ${p.x},${p.y}`).join(' ') +
        ` L ${leftPts[leftPts.length - 1].x},${h - padB} Z`
      : ''

  return (
    <div className="trend-chart-box">
      <div className="row-between" style={{ marginBottom: 10 }}>
        <strong>{t.trend.title}</strong>
        <div className="legend-row">
          <span className="legend-item">
            <span className="legend-dot" style={{ background: leftColor }} /> {t.trend.leftLeg}
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: rightColor }} /> {t.trend.rightLeg}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg" role="img" aria-label={t.trend.title}>
        <defs>
          <linearGradient id="leftAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={leftColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={leftColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {yTicks.map((tv) => {
          const y = yAt(tv)
          return (
            <g key={tv}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke={gridColor} strokeDasharray="4 4" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill={labelColor}>
                {tv}
              </text>
            </g>
          )
        })}

        <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke={axisColor} />

        {leftArea && <path d={leftArea} fill="url(#leftAreaGrad)" />}

        {leftPts.length > 1 && (
          <polyline
            fill="none"
            stroke={leftColor}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={leftPts.map((p) => `${p.x},${p.y}`).join(' ')}
          />
        )}
        {rightPts.length > 1 && (
          <polyline
            fill="none"
            stroke={rightColor}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={rightPts.map((p) => `${p.x},${p.y}`).join(' ')}
          />
        )}

        {leftPts.map((p, idx) => (
          <g key={`l-${idx}`}>
            <circle cx={p.x} cy={p.y} r="4.8" fill={leftColor} stroke={theme === 'dark' ? '#0F172A' : '#FFFFFF'} strokeWidth="2" />
            <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="11" fontWeight="600" fill={leftColor}>
              {p.v.toFixed(0)}
            </text>
          </g>
        ))}

        {rightPts.map((p, idx) => (
          <g key={`r-${idx}`}>
            <circle cx={p.x} cy={p.y} r="4.8" fill={rightColor} stroke={theme === 'dark' ? '#0F172A' : '#FFFFFF'} strokeWidth="2" />
            <text x={p.x} y={p.y + 19} textAnchor="middle" fontSize="11" fontWeight="600" fill={rightColor}>
              {p.v.toFixed(0)}
            </text>
          </g>
        ))}

        {sorted.map((e, i) => (
          <text key={e.id} x={xAt(i)} y={h - 14} textAnchor="middle" fontSize="11" fill={labelColor}>
            {t.trend.visitPrefix} {e.visitNumber} ({e.date.slice(5)})
          </text>
        ))}
      </svg>
    </div>
  )
}
