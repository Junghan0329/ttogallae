import { deriveRegion } from './kakao'
import { describeLink, normalizeUrl } from './links'
import type { SharedPlaceSource } from '../types'

export interface SharedTextPayload {
  title?: string
  text?: string
  url?: string
}

export interface ParsedSharedPlace {
  placeName: string
  region: string
  address: string
  mapUrl: string
  reservationUrl: string
  note: string
  source: SharedPlaceSource
}

const PENDING_SHARE_KEY = 'ttogallae.pendingShare'
const URL_IN_TEXT_RE = /https?:\/\/[^\s<>()]+/gi
const SOURCE_TAG_RE = /^\s*\[(?:네이버\s*지도|네이버\s*플레이스|네이버\s*예약|카카오맵|카카오\s*지도|캐치테이블|테이블링)\]\s*/i
// 주소 줄 판정: 시·도로 시작 + 행정구역(시/도/구/군) 단어 + 도로명·번지 숫자가 모두 있어야 한다.
// '서울숲 브런치카페', '제주 흑돼지 본점', '광주식당 2호점' 같은 가게 이름을 주소로 오인하지 않게.
const ADDRESS_HEAD_RE =
  /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주)\S*\s+/
// 세종시는 구·군이 없어서 '세종 한누리대로 2130'처럼 쓰이므로 '세종' 단어 자체도 행정구역으로 본다
const ADDRESS_ADMIN_RE = /(?:^|\s)(?:세종|\S*(?:시|도|구|군))\s/
const ADDRESS_NUMBER_RE = /(?:로|길)\s*\d|\s\d+(?:-\d+)?(?:\s|$)/

export function isAddressLine(line: string): boolean {
  return ADDRESS_HEAD_RE.test(line) && ADDRESS_ADMIN_RE.test(line) && ADDRESS_NUMBER_RE.test(line)
}

function stripTrailingPunctuation(raw: string): string {
  return raw.replace(/[),.;!?]+$/, '')
}

function detectSourceFromRaw(raw: string): SharedPlaceSource {
  if (/네이버|naver\.me|map\.naver\.com|place\.naver\.com/i.test(raw)) return 'naver'
  if (/카카오|kko\.to|kko\.kakao\.com|map\.kakao\.com/i.test(raw)) return 'kakao'
  return 'manual'
}

/**
 * 네이버 지도·카카오맵·캐치테이블·네이버 예약 등에서 공유하거나 복사한 텍스트를 파싱한다.
 * 예:
 * [네이버 지도]
 * 몽글몽글 카페
 * 서울 성동구 연무장길 12
 * https://naver.me/xxxx
 */
export function parseSharedText(payload: SharedTextPayload): ParsedSharedPlace {
  const combined = [payload.title ?? '', payload.text ?? '', payload.url ?? ''].filter(Boolean).join('\n')
  const foundUrls: string[] = []
  const seen = new Set<string>()

  const pushUrl = (candidate: string) => {
    const cleaned = stripTrailingPunctuation(candidate.trim())
    const normalized = normalizeUrl(cleaned)
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized)
      foundUrls.push(normalized)
    }
  }

  if (payload.url) pushUrl(payload.url)
  for (const match of combined.match(URL_IN_TEXT_RE) ?? []) {
    pushUrl(match)
  }

  let mapUrl = ''
  let reservationUrl = ''
  let source: SharedPlaceSource = detectSourceFromRaw(combined)
  // 인스타·유튜브·블로그는 예약 링크가 아니니 한마디 끝에 참고로만 붙인다
  const referenceUrls: string[] = []

  for (const u of foundUrls) {
    const info = describeLink(u)
    if (info.kind === 'instagram' || info.kind === 'youtube' || info.kind === 'blog') {
      referenceUrls.push(u)
      continue
    }
    if (info.isReservation) {
      if (!reservationUrl) reservationUrl = u
      continue
    }
    if (info.kind === 'naver_map') {
      if (!mapUrl) mapUrl = u
      if (source === 'manual') source = 'naver'
      continue
    }
    if (info.kind === 'kakao_map') {
      if (!mapUrl) mapUrl = u
      if (source === 'manual') source = 'kakao'
      continue
    }
    if (!reservationUrl) {
      reservationUrl = u
    } else if (!mapUrl) {
      mapUrl = u
    }
  }

  // URL과 앱 말머리([네이버 지도], [카카오맵] 등)를 정리하고 줄 단위로 분해
  const rawLines = [payload.title ?? '', payload.text ?? '']
    .join('\n')
    .replace(URL_IN_TEXT_RE, '')
    .split(/\r?\n/)
    .map((line) => line.replace(SOURCE_TAG_RE, '').trim())
    .filter((line) => line.length > 0 && !/^(?:네이버\s*지도|카카오맵|공유하기)$/i.test(line))

  // title과 text 첫 줄이 같은 경우 중복 제거
  const lines: string[] = []
  for (const line of rawLines) {
    if (lines[lines.length - 1] !== line) lines.push(line)
  }

  let placeName = ''
  let address = ''
  const noteParts: string[] = []

  for (const line of lines) {
    if (!address && isAddressLine(line)) {
      address = line.slice(0, 120)
      continue
    }
    if (!placeName) {
      placeName = line.slice(0, 60)
      continue
    }
    noteParts.push(line)
  }

  const region = address ? deriveRegion(address, address).slice(0, 30) : ''
  // 참고 링크는 200자 안에 통째로 들어갈 때만 붙인다 (잘린 주소는 쓸모없으니까)
  let note = noteParts.join(' ').slice(0, 200)
  for (const u of referenceUrls) {
    const next = note ? `${note} ${u}` : u
    if (next.length <= 200) note = next
  }

  return {
    placeName,
    region,
    address,
    mapUrl,
    reservationUrl,
    note,
    source,
  }
}

/** 로그인 전에 외부 공유로 들어온 경우 로그인/온보딩 뒤 복원하려고 임시 저장 */
export function savePendingShare(payload: SharedTextPayload) {
  try {
    sessionStorage.setItem(PENDING_SHARE_KEY, JSON.stringify(payload))
  } catch {
    /* 프라이빗 모드 등 무시 */
  }
}

/** 로그인 전에 받아둔 공유 내용 읽기 (지우지 않음 — 렌더 중에 여러 번 불려도 안전) */
export function peekPendingShare(): SharedTextPayload | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SHARE_KEY)
    return raw ? (JSON.parse(raw) as SharedTextPayload) : null
  } catch {
    return null
  }
}

/** 공유 폼에 채운 뒤 임시 저장분 지우기 (effect 에서 호출) */
export function clearPendingShare(): void {
  try {
    sessionStorage.removeItem(PENDING_SHARE_KEY)
  } catch {
    /* 저장소를 못 쓰는 환경이면 무시 */
  }
}

export function hasPendingShare(): boolean {
  try {
    return Boolean(sessionStorage.getItem(PENDING_SHARE_KEY))
  } catch {
    return false
  }
}

const WEEKDAY_MAP: Record<string, number> = {
  일: 0,
  월: 1,
  화: 2,
  수: 3,
  목: 4,
  금: 5,
  토: 6,
}

/**
 * 한마디 메모에서 예약 오픈 시각을 추정한다.
 * 예: "화요일 9시 30분 예약 오픈", "내일 오후 2시 오픈", "12월 20일 10시 30분"
 */
export function parseKoreanOpenTime(note: string, now: Date = new Date()): Date | null {
  const text = note.trim()
  if (!text) return null

  // 시각 추출: "오후 2시 30분", "9시 30분", "09:30", "14시"
  let hour: number | null = null
  let minute = 0
  // "밤 12시" = 다음 날 0시
  let nextDay = false

  const koreanTime = text.match(/(오전|오후|저녁|밤|낮)?\s*(\d{1,2})\s*시(?!간)(?:\s*(\d{1,2})\s*분|\s*(반))?/)
  const colonTime = text.match(/(오전|오후)?\s*(\d{1,2}):(\d{2})/)

  if (koreanTime) {
    const meridiem = koreanTime[1]
    hour = Number(koreanTime[2])
    minute = koreanTime[4] ? 30 : koreanTime[3] ? Number(koreanTime[3]) : 0
    if (meridiem === '밤' && hour === 12) {
      hour = 0
      nextDay = true
    } else if ((meridiem === '오후' || meridiem === '저녁' || meridiem === '밤' || meridiem === '낮') && hour < 12) {
      hour += 12
    } else if (meridiem === '오전' && hour === 12) {
      hour = 0
    }
  } else if (colonTime) {
    const meridiem = colonTime[1]
    hour = Number(colonTime[2])
    minute = Number(colonTime[3])
    if (meridiem === '오후' && hour < 12) hour += 12
    else if (meridiem === '오전' && hour === 12) hour = 0
  }

  if (hour === null || hour > 23 || minute > 59) return null

  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0)
  // 날짜를 정한 뒤 "밤 12시"면 하루 넘긴다 (예: 내일 밤 12시 = 모레 0시)
  const done = (d: Date) => {
    if (nextDay) d.setDate(d.getDate() + 1)
    return d
  }

  // 1) "M월 D일" 또는 "M/D"
  const monthDay = text.match(/(\d{1,2})\s*(?:월|\/)\s*(\d{1,2})\s*일?/)
  if (monthDay) {
    const m = Number(monthDay[1]) - 1
    const d = Number(monthDay[2])
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      target.setMonth(m, d)
      done(target)
      if (target.getTime() < now.getTime() - 60_000) {
        target.setFullYear(target.getFullYear() + 1)
      }
      return target
    }
  }

  // 2) "오늘" / "내일" / "모레"
  if (/모레/.test(text)) {
    target.setDate(target.getDate() + 2)
    return done(target)
  }
  if (/내일/.test(text)) {
    target.setDate(target.getDate() + 1)
    return done(target)
  }
  if (/오늘/.test(text)) {
    return done(target)
  }

  // 3) "화요일" / "다음주 화요일" / "(화)"
  const weekdayMatch = text.match(/(다음\s*주\s*)?([일월화수목금토])(?:요일|\))/)
  if (weekdayMatch) {
    const nextWeek = Boolean(weekdayMatch[1])
    const desired = WEEKDAY_MAP[weekdayMatch[2]]
    let diff = (desired - now.getDay() + 7) % 7
    // 같은 요일이면 이미 지났을 때만 다음 주로 ("화요일 밤 12시"를 화요일 낮에 쓰면 수요일 0시 = 아직 안 지남)
    const effective = target.getTime() + (nextDay ? 86_400_000 : 0)
    if (diff === 0 && effective <= now.getTime()) diff = 7
    if (nextWeek && diff < 7) diff += 7
    target.setDate(target.getDate() + diff)
    return done(target)
  }

  // 날짜 언급 없이 시각만 있으면 오늘(지났으면 내일)
  done(target)
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1)
  }
  return target
}

/** Date → <input type="datetime-local"> 값 (로컬 기준 YYYY-MM-DDTHH:mm) */
export function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
