import { Star } from 'lucide-react'
import { formatRating } from '../lib/format'

function StarCell({ fill, size }: { fill: number; size: number }) {
  return (
    <span className="relative inline-block" style={{ width: size, height: size }}>
      <Star size={size} className="absolute inset-0 text-line" fill="currentColor" strokeWidth={0} />
      <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
        <Star size={size} className="text-amber" fill="currentColor" strokeWidth={0} />
      </span>
    </span>
  )
}

/** 읽기 전용 별점 (0.5 단위) */
export function StarDisplay({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-px" aria-label={`별점 ${value}점`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <StarCell key={i} size={size} fill={Math.max(0, Math.min(1, value - i))} />
      ))}
    </span>
  )
}

/** 입력용 별점: 별의 왼쪽 반을 누르면 .5, 오른쪽 반을 누르면 정수 */
export function StarInput({
  value,
  onChange,
  size = 36,
}: {
  value: number
  onChange: (v: number) => void
  size?: number
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="별점">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="relative inline-block transition-transform active:scale-90">
          <StarCell size={size} fill={Math.max(0, Math.min(1, value - i))} />
          <button
            type="button"
            aria-label={`${i + 0.5}점`}
            className="absolute inset-y-0 left-0 w-1/2"
            onClick={() => onChange(i + 0.5)}
          />
          <button
            type="button"
            aria-label={`${i + 1}점`}
            className="absolute inset-y-0 right-0 w-1/2"
            onClick={() => onChange(i + 1)}
          />
        </span>
      ))}
      <span className="ml-2 min-w-9 text-lg font-bold tabular text-ink">{value > 0 ? formatRating(value) : '-'}</span>
    </div>
  )
}
