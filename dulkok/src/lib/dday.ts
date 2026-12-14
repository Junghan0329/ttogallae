import { addDays, addYears, differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns'

/** 사귄 날을 1일로 세는 한국식 일수. 사귄 날 이전이면 0 이하. */
export function dayCount(anniversaryYmd: string, onYmd?: string): number {
  const base = parseISO(anniversaryYmd)
  const on = onYmd ? parseISO(onYmd) : startOfDay(new Date())
  return differenceInCalendarDays(on, base) + 1
}

/** 커플 D-day 표기: 사귄 날이 D+1, 그 전날이 D-1 (D+0 없이) */
export function ddayLabel(days: number): string {
  return days >= 1 ? `D+${days}` : `D${days - 1}`
}

/** 기록 날짜 옆 표시: 사귄 날부터는 '만난 지 N일째', 그 전(썸 타던 때)이면 '사귀기 N일 전' */
export function visitDayLabel(anniversaryYmd: string, onYmd: string): string {
  const n = dayCount(anniversaryYmd, onYmd)
  return n >= 1 ? `만난 지 ${n}일째` : `사귀기 ${1 - n}일 전`
}

/**
 * 100일 단위·주년이면 기념일 이름, 아니면 null.
 * tolerance 1(기본) = 그날 앞뒤 하루까지 (기록 카드·상세 리본), 0 = 딱 그날만 (캘린더 칸)
 */
export function anniversaryLabel(anniversaryYmd: string, onYmd: string, tolerance: 0 | 1 = 1): string | null {
  const n = dayCount(anniversaryYmd, onYmd)
  if (n < 2) return null
  for (let d = n - tolerance; d <= n + tolerance; d++) {
    if (d >= 100 && d % 100 === 0) return `${d}일`
  }
  const base = parseISO(anniversaryYmd)
  const on = parseISO(onYmd)
  for (let y = 1; y <= 60; y++) {
    const diff = differenceInCalendarDays(on, addYears(base, y))
    if (Math.abs(diff) <= tolerance) return `${y}주년`
    if (diff < -tolerance) break
  }
  return null
}

export interface UpcomingAnniversary {
  label: string // '300일', '1주년'
  date: string // 'yyyy.MM.dd'
  daysLeft: number // 0이면 오늘
}

/** 오늘 이후(오늘 포함) 다가오는 기념일 n개 (100일 단위 + 주년) */
export function upcomingAnniversaries(anniversaryYmd: string, n = 3): UpcomingAnniversary[] {
  const base = parseISO(anniversaryYmd)
  const today = startOfDay(new Date())
  const items: { label: string; at: Date }[] = []
  for (let d = 100; d <= 10000; d += 100) items.push({ label: `${d}일`, at: addDays(base, d - 1) })
  for (let y = 1; y <= 30; y++) items.push({ label: `${y}주년`, at: addYears(base, y) })
  return items
    .map((it) => ({ ...it, daysLeft: differenceInCalendarDays(it.at, today) }))
    .filter((it) => it.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, n)
    .map((it) => ({ label: it.label, daysLeft: it.daysLeft, date: format(it.at, 'yyyy.MM.dd') }))
}
