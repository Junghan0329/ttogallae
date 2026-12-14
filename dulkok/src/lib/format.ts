import { format, parseISO } from 'date-fns'
import { ko } from 'date-fns/locale'

export function newId(): string {
  return crypto.randomUUID()
}

/** 이름 뒤 '는': 받침이 있으면 '이는' (곰돌 → 곰돌이는, 콩이 → 콩이는) — withGa 와 같은 말투 */
export function withNeun(name: string): string {
  const trimmed = name.trim()
  const last = trimmed.charCodeAt(trimmed.length - 1)
  if (last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0) return `${trimmed}이는`
  return `${trimmed}는`
}

/** 한국어 받침 여부에 맞춰 '이가'/'가'를 붙인다 (예: 콩이→콩이가, 곰돌→곰돌이가) */
export function withGa(name: string): string {
  const trimmed = name.trim()
  const last = trimmed.charCodeAt(trimmed.length - 1)
  if (last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0) {
    return `${trimmed}이가`
  }
  return `${trimmed}가`
}

/** 예약 오픈 시각 같은 짧은 날짜·시간: "12/14 (일) 09:30" */
export function formatShortDateTime(date: Date): string {
  return format(date, 'M/d (EEE) HH:mm', { locale: ko })
}

/** 오늘 날짜 YYYY-MM-DD (로컬 기준) */
export function todayYmd(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

/** '2026-11-08' → '2026.11.08' */
export function formatDate(ymd: string): string {
  return format(parseISO(ymd), 'yyyy.MM.dd')
}

/** '2026-11-08' → '11월 8일 (일)' */
export function formatDateKo(ymd: string): string {
  return format(parseISO(ymd), 'M월 d일 (EEE)', { locale: ko })
}

/** 별점 표시: 4 → '4.0', 4.5 → '4.5' */
export function formatRating(n: number): string {
  return n.toFixed(1)
}
