import { format, parseISO } from 'date-fns'
import { ko } from 'date-fns/locale'

export function newId(): string {
  return crypto.randomUUID()
}

/** 오늘 날짜 YYYY-MM-DD (로컬 기준) */
export function todayYmd(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

/** 데이트 비용 최대값 (1억 원, DB 검사와 같음) */
export const MAX_COST = 100_000_000

/** 45000 → '45,000원' */
export function formatWon(n: number): string {
  return `${n.toLocaleString('ko-KR')}원`
}

/** 입력칸 글자 → 원 단위 정수. 숫자가 없으면 undefined, 최대값을 넘으면 최대값 */
export function parseWon(text: string): number | undefined {
  const digits = text.replace(/[^0-9]/g, '')
  if (!digits) return undefined
  return Math.min(Number(digits), MAX_COST)
}

/** 같은 날(또는 같은 달) 기록 비용 합계. 비용을 적은 기록이 하나도 없으면 null */
export function sumCost(visits: { cost?: number }[]): number | null {
  let total = 0
  let any = false
  for (const v of visits) {
    if (typeof v.cost === 'number') {
      total += v.cost
      any = true
    }
  }
  return any ? total : null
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
