import {
  addMonths,
  addYears,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PartnerSwitcher } from '../components/PartnerSwitcher'
import { PhotoImg } from '../components/PhotoImg'
import { Card, primaryLinkClass, TopBar } from '../components/ui'
import { VisitCard } from '../components/VisitCard'
import { useCouple, useVisits } from '../hooks/data'
import { CATEGORY_MAP } from '../lib/constants'
import { dayCount } from '../lib/dday'
import { formatDateKo, formatWon, sumCost, todayYmd } from '../lib/format'
import type { PlaceVisit } from '../types'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

/** 달력 칸에는 ±1일 범위 대신 정확한 100일 단위·주년 당일만 강조한다 */
function exactAnniversaryLabel(anniversaryYmd: string, onYmd: string): string | null {
  const n = dayCount(anniversaryYmd, onYmd)
  if (n >= 100 && n % 100 === 0) return `${n}일`
  const base = parseISO(anniversaryYmd)
  const on = parseISO(onYmd)
  for (let y = 1; y <= 60; y++) {
    const diff = differenceInCalendarDays(on, addYears(base, y))
    if (diff === 0) return `${y}주년`
    if (diff < 0) break
  }
  return null
}

export default function CalendarPage() {
  const couple = useCouple()
  const visits = useVisits()

  const [today] = useState(() => todayYmd())
  const [currentMonthStart] = useState(() => startOfMonth(new Date()))
  const [month, setMonth] = useState<Date>(currentMonthStart)
  // undefined = 사용자가 아직 날짜를 누르지 않은 초기 상태 (오늘 기록이 있으면 자동 선택)
  const [pickedDate, setPickedDate] = useState<string | null | undefined>(undefined)

  const visitsByDate = useMemo(() => {
    const map = new Map<string, PlaceVisit[]>()
    if (!visits) return map
    for (const v of visits) {
      const list = map.get(v.visitDate)
      if (list) list.push(v)
      else map.set(v.visitDate, [v])
    }
    return map
  }, [visits])

  const selectedDate = pickedDate !== undefined ? pickedDate : visitsByDate.has(today) ? today : null

  const monthKey = format(month, 'yyyy-MM')
  const isCurrentMonth = isSameMonth(month, currentMonthStart)

  const { monthVisitCount, monthPhotoCount, monthCost } = useMemo(() => {
    if (!visits) return { monthVisitCount: 0, monthPhotoCount: 0, monthCost: null }
    let count = 0
    let photos = 0
    const inMonth = visits.filter((v) => v.visitDate.startsWith(monthKey))
    for (const v of inMonth) {
      count += 1
      photos += v.photoIds.length
    }
    return { monthVisitCount: count, monthPhotoCount: photos, monthCost: sumCost(inMonth) }
  }, [visits, monthKey])

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 })
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 0 })
    return eachDayOfInterval({ start, end })
  }, [month])

  const selectedVisits = selectedDate ? (visitsByDate.get(selectedDate) ?? []) : []
  // 비용을 적은 기록이 하나라도 있을 때만 합계를 보여준다
  const selectedCost = sumCost(selectedVisits)
  const costCount = selectedVisits.filter((v) => typeof v.cost === 'number').length
  const costLabel =
    costCount < selectedVisits.length
      ? ` (${selectedVisits.length}곳 중 ${costCount}곳)`
      : selectedVisits.length > 1
        ? ` (${selectedVisits.length}곳 합계)`
        : ''

  const handleMoveMonth = (delta: number) => {
    setMonth((prev) => (delta < 0 ? subMonths(prev, 1) : addMonths(prev, 1)))
    setPickedDate(null)
  }

  const handleJumpToday = () => {
    setMonth(currentMonthStart)
    setPickedDate(visitsByDate.has(today) ? today : null)
  }

  const handleSelectDay = (day: Date, ymd: string) => {
    if (!isSameMonth(day, month)) {
      setMonth(startOfMonth(day))
    }
    setPickedDate(ymd)
  }

  if (!couple || visits === undefined) {
    return (
      <>
        <TopBar title="우리 달력" right={<PartnerSwitcher />} />
        <div className="space-y-4 px-4 pt-4">
          <div className="h-80 animate-pulse rounded-3xl border border-line bg-surface" />
          <div className="h-24 animate-pulse rounded-3xl border border-line bg-surface" />
        </div>
      </>
    )
  }

  const selectedDayCount = selectedDate ? dayCount(couple.anniversaryDate, selectedDate) : null
  const selectedAnniv = selectedDate ? exactAnniversaryLabel(couple.anniversaryDate, selectedDate) : null

  return (
    <>
      <TopBar title="우리 달력" right={<PartnerSwitcher />} />

      <div className="space-y-4 px-3 pt-4">
        <Card className="p-3 sm:p-4">
          {/* 월 이동 & 이번 달 요약 */}
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-[22px] leading-none text-ink tabular">
                  {format(month, 'yyyy년 M월')}
                </h2>
                {!isCurrentMonth && (
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="squish rounded-full bg-primary-tint px-2.5 py-1 text-xs font-bold text-primary-dark"
                  >
                    오늘
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs font-medium text-ink-sub tabular">
                이번 달 데이트 <strong className="font-serif text-sm text-primary">{monthVisitCount}</strong>곳 · 사진{' '}
                <strong className="font-serif text-sm text-sage">{monthPhotoCount}</strong>장{' '}
                <span aria-hidden>🍓</span>
              </p>
              {monthCost !== null && (
                <p className="mt-0.5 text-xs font-medium text-ink-sub tabular">
                  <span aria-hidden>💸</span> 이번 달 데이트 비용{' '}
                  <strong className="font-serif text-sm text-amber-dark">{formatWon(monthCost)}</strong>
                </p>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="이전 달"
                onClick={() => handleMoveMonth(-1)}
                className="squish grid size-10 place-items-center rounded-full text-ink transition hover:bg-primary-tint"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                aria-label="다음 달"
                onClick={() => handleMoveMonth(1)}
                className="squish grid size-10 place-items-center rounded-full text-ink transition hover:bg-primary-tint"
              >
                <ChevronRight size={20} />
              </button>
            </div>
          </div>

          {/* 요일 헤더 (일~토) */}
          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-bold">
            {WEEKDAYS.map((dayName, idx) => (
              <div
                key={dayName}
                className={idx === 0 ? 'text-primary-dark' : idx === 6 ? 'text-sage' : 'text-ink-muted'}
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* 날짜 그리드 */}
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((day) => {
              const ymd = format(day, 'yyyy-MM-dd')
              const inMonth = isSameMonth(day, month)
              const dayVisits = visitsByDate.get(ymd) ?? []
              const hasVisits = dayVisits.length > 0
              const firstVisit = dayVisits[0]
              const coverPhotoId = firstVisit?.photoIds[0]
              const isToday = ymd === today
              const isSelected = ymd === selectedDate
              const anniv = inMonth ? exactAnniversaryLabel(couple.anniversaryDate, ymd) : null
              const dow = day.getDay()

              const dayNumColor =
                dow === 0 ? 'text-primary-dark' : dow === 6 ? 'text-sage' : 'text-ink'

              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => handleSelectDay(day, ymd)}
                  aria-label={`${format(day, 'M월 d일')}${anniv ? ` ${anniv} 기념일` : ''}${hasVisits ? ` 데이트 ${dayVisits.length}곳` : ''}`}
                  aria-pressed={isSelected}
                  className={`squish relative aspect-square min-h-[40px] w-full overflow-hidden rounded-2xl transition ${
                    !inMonth ? 'opacity-30' : ''
                  } ${
                    isSelected
                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface'
                      : anniv
                        ? 'ring-2 ring-amber'
                        : isToday
                          ? 'ring-2 ring-primary-soft'
                          : ''
                  } ${
                    hasVisits
                      ? 'bg-primary-tint/50'
                      : isSelected
                        ? 'bg-primary text-white shadow-pop'
                        : anniv
                          ? 'bg-amber-tint'
                          : isToday
                            ? 'bg-primary-tint'
                            : 'hover:bg-paper'
                  }`}
                >
                  {hasVisits ? (
                    <>
                      {coverPhotoId ? (
                        <>
                          <PhotoImg
                            photoId={coverPhotoId}
                            alt={firstVisit.placeName}
                            className="size-full rounded-2xl"
                          />
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink/40 via-transparent to-ink/35" />
                        </>
                      ) : (
                        <div className="grid size-full place-items-center bg-primary-tint text-lg">
                          {CATEGORY_MAP[firstVisit.category].emoji}
                        </div>
                      )}

                      <span
                        className={`absolute top-1 left-1.5 text-[11px] leading-none font-bold tabular ${
                          coverPhotoId ? 'text-white drop-shadow-sm' : 'text-ink'
                        }`}
                      >
                        {day.getDate()}
                      </span>

                      {/* 데이트한 날 하트 도장 (기념일이면 케이크, 복수면 +N) */}
                      {dayVisits.length > 1 ? (
                        <span className="absolute right-1 bottom-1 rounded-full bg-primary/90 px-1.5 py-0.5 text-[9px] leading-none font-bold text-white tabular shadow-sm">
                          💗+{dayVisits.length - 1}
                        </span>
                      ) : (
                        <span
                          aria-hidden
                          className="absolute right-1 bottom-0.5 text-[11px] leading-none drop-shadow-sm"
                        >
                          {anniv ? '🎂' : '💗'}
                        </span>
                      )}
                    </>
                  ) : (
                    <span
                      className={`grid size-full place-items-center text-[13px] font-bold tabular ${
                        isSelected
                          ? 'text-white'
                          : anniv
                            ? 'text-amber-dark'
                            : isToday
                              ? 'text-primary-dark'
                              : dayNumColor
                      }`}
                    >
                      {day.getDate()}
                      {anniv && (
                        <span aria-hidden className="absolute right-0.5 bottom-0.5 text-[10px] leading-none">
                          🎂
                        </span>
                      )}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </Card>

        {/* 선택한 날짜의 기록 영역 */}
        {selectedDate ? (
          <section className="space-y-3 px-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-serif text-[19px] text-ink">{formatDateKo(selectedDate)}</h3>
                {selectedDayCount !== null && selectedDayCount >= 1 && (
                  <span className="text-xs font-bold text-ink-sub tabular">· 만난 지 {selectedDayCount}일째</span>
                )}
                {selectedAnniv && (
                  <span className="rounded-full bg-amber-tint px-2.5 py-0.5 text-[11px] font-bold text-amber-dark">
                    <span aria-hidden>🎂</span> {selectedAnniv} 기념일
                  </span>
                )}
              </div>
              {selectedVisits.length > 0 && (
                <span className="rounded-full bg-primary-tint px-2.5 py-0.5 font-serif text-xs text-primary-dark tabular">
                  {selectedVisits.length}곳 💗
                </span>
              )}
            </div>

            {selectedCost !== null && (
              <div className="flex items-center justify-between rounded-2xl bg-amber-tint px-3.5 py-2.5 text-sm">
                <span className="font-bold text-amber-dark">
                  <span aria-hidden>💸</span> 이날 데이트 비용
                  {costLabel}
                </span>
                <strong className="font-serif text-[17px] text-amber-dark tabular">{formatWon(selectedCost)}</strong>
              </div>
            )}
            {selectedVisits.length > 0 ? (
              <div className="space-y-2.5">
                {selectedVisits.map((visit) => (
                  <VisitCard key={visit.id} visit={visit} couple={couple} compact />
                ))}
              </div>
            ) : (
              <Card className="flex flex-col items-center px-5 py-7 text-center">
                {selectedAnniv ? (
                  <p className="font-serif text-base text-amber-dark">
                    <span aria-hidden>🎂</span> 우리 {selectedAnniv} 기념일이야!
                  </p>
                ) : (
                  <p className="text-sm font-medium text-ink-sub">이 날은 아직 우리 발자국이 없어</p>
                )}
                <Link
                  to="/new"
                  className="squish mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-primary-tint px-4 py-2 text-xs font-bold text-primary-dark"
                >
                  <Plus size={14} strokeWidth={2.5} />이 날 기록 남기기
                </Link>
              </Card>
            )}
          </section>
        ) : (
          <Card className="mx-1 flex flex-col items-center px-5 py-7 text-center">
            {monthVisitCount > 0 ? (
              <>
                <span aria-hidden className="mb-1.5 text-2xl animate-heartbeat">
                  💗
                </span>
                <p className="font-serif text-[17px] text-ink">하트 도장 찍힌 날짜를 콕 눌러봐</p>
                <p className="mt-1 text-xs text-ink-sub">그날 우리가 함께 다녀온 장소랑 두 사람의 한 줄이 열려</p>
              </>
            ) : (
              <>
                <span aria-hidden className="mb-1.5 text-2xl animate-float">
                  🍓
                </span>
                <p className="font-serif text-[17px] text-ink">이번 달엔 아직 우리 기록이 없어</p>
                <p className="mt-1 text-xs text-ink-sub">데이트 사진을 올리면 달력에 예쁜 썸네일이 채워져</p>
                <Link to="/new" className={`${primaryLinkClass} mt-4 px-5 py-2.5 text-sm`}>
                  💗 첫 데이트 기록하기
                </Link>
              </>
            )}
          </Card>
        )}
      </div>
    </>
  )
}
