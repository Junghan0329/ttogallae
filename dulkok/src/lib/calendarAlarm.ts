export interface CalendarAlarmInput {
  placeName: string
  openAt: Date
  note?: string
  reservationUrl?: string
  mapUrl?: string
  address?: string
}

function formatUtcIcs(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

/**
 * 예약 오픈 시간용 표준 .ics 캘린더 파일 문자열 생성 (iOS Apple Calendar / Android Google·삼성 캘린더 호환).
 * 10분 전 알람 + 오픈 정각 알람 2개를 포함하고, 예약 링크를 URL·설명에 함께 넣는다.
 */
export function buildCalendarIcs(input: CalendarAlarmInput): string {
  const start = input.openAt
  const end = new Date(start.getTime() + 30 * 60_000)
  const now = new Date()
  const uid = `ttogallae-${start.getTime()}-${Math.random().toString(36).slice(2, 8)}@ttogallae`

  const summary = `[또갈래 예약] ${input.placeName}`
  const primaryUrl = input.reservationUrl || input.mapUrl
  const descLines = [
    input.note ? `💬 ${input.note}` : null,
    input.reservationUrl ? `📅 예약 바로가기: ${input.reservationUrl}` : null,
    input.mapUrl ? `🗺️ 지도 보기: ${input.mapUrl}` : null,
    '— 또갈래 예약 알람 💗',
  ].filter(Boolean) as string[]

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ttogallae//Couple Date App//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatUtcIcs(now)}`,
    `DTSTART:${formatUtcIcs(start)}`,
    `DTEND:${formatUtcIcs(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`,
    ...(input.address ? [`LOCATION:${escapeIcsText(input.address)}`] : []),
    ...(primaryUrl ? [`URL:${primaryUrl}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`${input.placeName} 예약 오픈 10분 전!`)}`,
    'TRIGGER:-PT10M',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`${input.placeName} 지금 예약 오픈!`)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  return `${lines.join('\r\n')}\r\n`
}

/** .ics 파일을 내려받아 폰 기본 캘린더에 바로 일정을 추가한다 */
export function downloadCalendarAlarm(input: CalendarAlarmInput) {
  const ics = buildCalendarIcs(input)
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const safeName = input.placeName.replace(/[\\/:*?"<>|]/g, '').trim() || 'reservation'
  const a = document.createElement('a')
  a.href = url
  a.download = `ttogallae-${safeName}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
