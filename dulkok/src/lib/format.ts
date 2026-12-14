import { format, parseISO } from 'date-fns'
import { ko } from 'date-fns/locale'

export function newId(): string {
  return crypto.randomUUID()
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
