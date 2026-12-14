import { BellRing, CalendarPlus, CheckCircle2, ExternalLink, MapPin, PencilLine, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Card, EmptyState, PartnerAvatar, primaryLinkClass, TopBar } from '../components/ui'
import { useCurrentPartner } from '../hooks/currentPartner'
import { useCouple, useSharedPlacesQuery } from '../hooks/data'
import { usePreferredMapApp } from '../hooks/mapApp'
import { downloadCalendarAlarm } from '../lib/calendarAlarm'
import { PARTNER_THEME } from '../lib/constants'
import { describeLink } from '../lib/links'
import { MAP_APPS, placeUrl } from '../lib/mapApps'
import { parseKoreanOpenTime, toDateTimeLocalValue } from '../lib/sharedText'
import { sharedPlaceRepository } from '../repositories/sharedPlaceRepository'
import type { CoupleProfile, PartnerId, SharedPlace } from '../types'

type Tab = 'saved' | 'visited'

function formatOpenBadge(iso: string): { label: string; urgent: boolean } {
  const target = new Date(iso)
  const days = ['일', '월', '화', '수', '목', '금', '토']
  const pad = (n: number) => String(n).padStart(2, '0')
  const dateText = `${target.getMonth() + 1}/${target.getDate()} (${days[target.getDay()]}) ${pad(target.getHours())}:${pad(target.getMinutes())}`
  const diffMs = target.getTime() - Date.now()
  if (diffMs < 0) return { label: `⏰ ${dateText} 오픈 지남`, urgent: false }
  const diffHours = diffMs / (1000 * 60 * 60)
  if (diffHours <= 24) return { label: `🔥 곧 오픈 · ${dateText}`, urgent: true }
  const diffDays = Math.ceil(diffHours / 24)
  return { label: `⏰ ${dateText} · D-${diffDays}`, urgent: diffDays <= 2 }
}

function sourceBadge(source: SharedPlace['source']): { emoji: string; label: string } | null {
  if (source === 'naver') return { emoji: '🗺️', label: '네이버 지도' }
  if (source === 'kakao') return { emoji: '📍', label: '카카오맵' }
  return null
}

export default function SharedPlacesPage() {
  const couple = useCouple()
  const { me: mySlot, membership } = useCurrentPartner()
  const { q } = useSharedPlacesQuery()
  const [tab, setTab] = useState<Tab>('saved')
  const [toast, setToast] = useState<string | null>(null)

  const items = q.data?.items
  const schemaMissing = Boolean(q.data?.schemaMissing)

  const savedItems = useMemo(() => (items ?? []).filter((i) => i.status === 'saved'), [items])
  const visitedItems = useMemo(() => (items ?? []).filter((i) => i.status === 'visited'), [items])

  const unreadIds = useMemo(
    () =>
      (items ?? [])
        .filter((i) => i.status === 'saved' && i.createdBySlot !== mySlot && !i.seenByPartnerAt)
        .map((i) => i.id),
    [items, mySlot],
  )

  // 공유함을 열어 확인하면 1.5초 뒤 안 읽음 배지를 읽음 처리 (방금 온 NEW 카드는 잠깐 눈에 띄게)
  const unreadKey = unreadIds.join(',')
  useEffect(() => {
    if (!membership || unreadIds.length === 0) return
    const timer = window.setTimeout(() => {
      void sharedPlaceRepository.markSeen(unreadIds, membership.coupleId).catch(() => undefined)
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [membership, unreadKey]) // eslint-disable-line react-hooks/exhaustive-deps

  function notify(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2600)
  }

  if (!couple || items === undefined) {
    return (
      <>
        <TopBar back title="가고 싶은 곳 💌" />
        <div className="space-y-3 px-4 pt-4">
          <div className="h-12 animate-pulse rounded-full bg-primary-tint/60" />
          <div className="h-40 animate-pulse rounded-3xl border border-line bg-surface" />
        </div>
      </>
    )
  }

  const list = tab === 'saved' ? savedItems : visitedItems

  return (
    <>
      <TopBar
        back
        title="가고 싶은 곳 💌"
        right={
          <Link
            to="/share"
            className="squish inline-flex min-h-9 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white shadow-card"
          >
            <Plus size={14} strokeWidth={2.8} /> 공유하기
          </Link>
        }
      />

      <div className="space-y-4 px-4 pt-3 pb-10">
        {schemaMissing && (
          <Card className="border-amber bg-amber-tint/70 p-4 text-xs leading-relaxed text-amber-dark">
            <p className="font-bold">⚠️ Supabase에 공유함 테이블이 아직 없어</p>
            <p className="mt-1">
              Supabase SQL Editor에서 최신 <code className="rounded bg-surface/80 px-1">schema.sql</code>을 한 번만
              실행하면 공유함과 실시간 알림이 바로 켜져!
            </p>
          </Card>
        )}

        {/* 세그먼트 탭 */}
        <div className="grid grid-cols-2 gap-1.5 rounded-full border border-line bg-surface p-1 shadow-card">
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`squish rounded-full py-2 text-xs font-bold transition ${
              tab === 'saved' ? 'bg-primary text-white shadow-pop' : 'text-ink-sub'
            }`}
          >
            📌 가기 전 ({savedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('visited')}
            className={`squish rounded-full py-2 text-xs font-bold transition ${
              tab === 'visited' ? 'bg-primary text-white shadow-pop' : 'text-ink-sub'
            }`}
          >
            ✅ 다녀온 곳 ({visitedItems.length})
          </button>
        </div>

        {toast && (
          <div
            role="status"
            className="animate-pop-in flex items-center justify-between gap-2 rounded-2xl border border-sage/30 bg-sage-tint px-3.5 py-2.5 text-xs font-bold text-sage"
          >
            <span>{toast}</span>
            <button type="button" aria-label="알림 닫기" onClick={() => setToast(null)}>
              <X size={14} />
            </button>
          </div>
        )}

        {tab === 'saved' && savedItems.length > 1 && (
          <Link
            to="/roulette?from=shared"
            className="squish flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-primary-soft bg-primary-tint/60 text-[13px] font-bold text-primary-dark"
          >
            🎲 고민되면 여기서 골라줘
          </Link>
        )}

        {list.length === 0 ? (
          <EmptyState
            emoji={tab === 'saved' ? '💌' : '📸'}
            title={tab === 'saved' ? '아직 공유한 장소가 없어' : '아직 다녀온 공유 장소가 없어'}
            description={
              tab === 'saved'
                ? '네이버 지도·카카오맵에서 가고 싶은 곳을 복사해서 예약 링크와 한마디를 짝꿍에게 보내봐!'
                : '공유한 곳에 다녀오면 "다녀왔어" 버튼으로 바로 데이트 기록으로 옮길 수 있어'
            }
            action={
              tab === 'saved' ? (
                <Link to="/share" className={primaryLinkClass}>
                  💌 첫 장소 공유하기
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {list.map((item) => (
              <SharedPlaceCard
                key={item.id}
                item={item}
                couple={couple}
                mySlot={mySlot}
                coupleId={membership?.coupleId ?? couple.id}
                onNotify={notify}
              />
            ))}
          </div>
        )}

        {/* 지도 앱에서 공유하는 팁 */}
        <Card className="bg-primary-tint/40 p-4 text-xs leading-relaxed text-ink-sub">
          <p className="flex items-center gap-1.5 font-serif text-[15px] text-ink">
            <BellRing size={15} className="text-primary" /> 지도 앱에서 바로 공유하는 팁
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>
              <strong className="text-ink">안드로이드</strong>: 브라우저 메뉴에서 <b>홈 화면에 추가</b>하면 네이버
              지도·카카오맵의 <b>공유</b> 목록에 <b>또갈래</b>가 바로 떠!
            </li>
            <li>
              <strong className="text-ink">아이폰</strong>: 지도 앱에서 <b>링크 복사</b> → 위 <b>+ 공유하기</b>에서{' '}
              <b>원탭 붙여넣기</b>를 누르면 주소와 링크가 자동으로 들어가!
            </li>
          </ul>
        </Card>
      </div>
    </>
  )
}

function SharedPlaceCard({
  item,
  couple,
  mySlot,
  coupleId,
  onNotify,
}: {
  item: SharedPlace
  couple: CoupleProfile
  mySlot: PartnerId
  coupleId: string
  onNotify: (msg: string) => void
}) {
  const preferredMap = usePreferredMapApp()
  const sender = couple.partners[item.createdBySlot]
  const theme = PARTNER_THEME[item.createdBySlot]
  const isUnread = item.status === 'saved' && item.createdBySlot !== mySlot && !item.seenByPartnerAt
  const src = sourceBadge(item.source)
  const resInfo = item.reservationUrl ? describeLink(item.reservationUrl) : null
  const openBadge = item.openAt ? formatOpenBadge(item.openAt) : null

  const [pickingAlarm, setPickingAlarm] = useState(false)
  const [alarmLocal, setAlarmLocal] = useState(() => {
    if (item.openAt) return toDateTimeLocalValue(new Date(item.openAt))
    const guessed = parseKoreanOpenTime(item.note)
    return guessed ? toDateTimeLocalValue(guessed) : toDateTimeLocalValue(new Date(Date.now() + 24 * 60 * 60 * 1000))
  })
  const [deleting, setDeleting] = useState(false)

  const mapHref =
    item.mapUrl ||
    placeUrl(preferredMap, {
      placeName: item.placeName,
      region: item.region,
      lat: undefined,
      lng: undefined,
      kakaoPlaceId: undefined,
    })

  function handleCalendarClick() {
    if (item.openAt) {
      downloadCalendarAlarm({
        placeName: item.placeName,
        openAt: new Date(item.openAt),
        note: item.note || undefined,
        reservationUrl: item.reservationUrl,
        mapUrl: mapHref,
        address: item.address,
      })
      onNotify('캘린더 알람 파일(.ics)을 저장했어! 열어서 일정 추가해줘 ⏰')
      return
    }
    setPickingAlarm((prev) => !prev)
  }

  async function handleConfirmAlarm() {
    const dt = new Date(alarmLocal)
    if (Number.isNaN(dt.getTime())) return
    downloadCalendarAlarm({
      placeName: item.placeName,
      openAt: dt,
      note: item.note || undefined,
      reservationUrl: item.reservationUrl,
      mapUrl: mapHref,
      address: item.address,
    })
    setPickingAlarm(false)
    // 선택한 오픈 시각도 기록에 같이 저장해 두면 짝꿍도 D-day 를 볼 수 있다
    void sharedPlaceRepository.update(item.id, { openAt: dt.toISOString() }, coupleId).catch(() => undefined)
    onNotify('캘린더 알람 파일(.ics)을 저장하고 오픈 시각도 함께 기록했어 ⏰')
  }

  async function handleDelete() {
    if (!window.confirm(`'${item.placeName}' 공유 항목을 지울까?`)) return
    setDeleting(true)
    try {
      await sharedPlaceRepository.remove(item.id, coupleId)
      onNotify('공유 항목을 지웠어')
    } catch (e) {
      onNotify(`지우지 못했어: ${(e as Error).message}`)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card className={`p-4 ${isUnread ? 'ring-2 ring-primary/60' : ''}`}>
      {/* 상단: 보낸 사람 + 출처 + 수정/삭제 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <PartnerAvatar partner={sender} size={28} />
          <span className={`truncate text-xs font-bold ${theme.text}`}>
            {sender.name}
            {item.createdBySlot === mySlot ? ' (나)' : '가 보냄'}
          </span>
          {isUnread && (
            <span className="animate-pop-in rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">
              NEW 💌
            </span>
          )}
          {src && (
            <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-bold text-ink-sub">
              {src.emoji} {src.label}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <Link
            to={`/shared/${item.id}/edit`}
            aria-label="수정"
            className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-paper hover:text-ink"
          >
            <PencilLine size={15} />
          </Link>
          <button
            type="button"
            aria-label="삭제"
            disabled={deleting}
            onClick={handleDelete}
            className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-paper hover:text-primary-dark disabled:opacity-50"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* 장소명 · 주소 */}
      <div className="mt-2">
        <h3 className="font-serif text-[21px] leading-snug text-ink">{item.placeName}</h3>
        {(item.region || item.address) && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-sub">
            <MapPin size={12} className="shrink-0 text-primary" />
            <span className="truncate">{[item.region, item.address].filter(Boolean).join(' · ')}</span>
          </p>
        )}
      </div>

      {/* 한마디 메모 + 예약 오픈 배지 */}
      {(item.note || openBadge) && (
        <div className="mt-2.5 space-y-1.5 rounded-2xl bg-amber-tint/75 px-3 py-2.5">
          {item.note && <p className="text-[13px] leading-relaxed font-bold text-ink">💬 {item.note}</p>}
          {openBadge && (
            <span
              className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular ${
                openBadge.urgent ? 'bg-primary text-white shadow-sm' : 'bg-surface text-amber-dark'
              }`}
            >
              {openBadge.label}
            </span>
          )}
        </div>
      )}

      {/* 바로 이동 가능한 예약 링크 버튼 */}
      {item.reservationUrl && (
        <a
          href={item.reservationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="squish mt-3 flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-primary-soft to-primary px-4 py-2.5 text-sm font-bold text-white shadow-pop"
        >
          <span>{resInfo?.emoji ?? '📅'}</span>
          <span>{resInfo?.isReservation ? `${resInfo.label} 바로가기` : '예약 링크 바로가기'}</span>
          <ExternalLink size={15} />
        </a>
      )}

      {/* 보조 액션: 지도 열기 · 캘린더 알람 · 다녀왔어 */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <a
          href={mapHref}
          target="_blank"
          rel="noopener noreferrer"
          className="squish inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full border border-line bg-paper px-3 text-xs font-bold text-ink"
        >
          {item.mapUrl ? '🗺️ 지도 열기' : `${MAP_APPS[preferredMap].emoji} ${MAP_APPS[preferredMap].label}`}
          <ExternalLink size={11} />
        </a>

        {item.status === 'saved' && (
          <button
            type="button"
            onClick={handleCalendarClick}
            className="squish inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full border border-amber/50 bg-amber-tint/60 px-3 text-xs font-bold text-amber-dark"
          >
            <CalendarPlus size={13} /> 캘린더 알람
          </button>
        )}

        {item.status === 'saved' ? (
          <Link
            to={`/new?fromShared=${item.id}`}
            className="squish inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-full bg-sage-tint px-3 text-xs font-bold text-sage"
          >
            <CheckCircle2 size={13} /> 다녀왔어! 데이트 기록으로 옮기기
          </Link>
        ) : item.convertedVisitId ? (
          <Link
            to={`/places/${item.convertedVisitId}`}
            className="squish inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full bg-primary-tint px-3 text-xs font-bold text-primary-dark"
          >
            💗 남긴 기록 보러가기
          </Link>
        ) : null}
      </div>

      {/* 오픈 시각이 아직 없을 때 인라인 캘린더 알람 시간 선택기 */}
      {pickingAlarm && (
        <div className="mt-2.5 space-y-2 rounded-2xl border border-amber/40 bg-paper p-3">
          <p className="text-xs font-bold text-ink">⏰ 예약 오픈 시각을 골라줘 (10분 전 + 정각 알람)</p>
          <input
            type="datetime-local"
            value={alarmLocal}
            onChange={(e) => setAlarmLocal(e.target.value)}
            className="min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink tabular outline-none focus:border-primary-soft"
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setPickingAlarm(false)}
              className="squish flex-1 rounded-full border border-line bg-surface py-2 text-xs font-bold text-ink-sub"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleConfirmAlarm}
              className="squish flex-1 rounded-full bg-primary py-2 text-xs font-bold text-white shadow-card"
            >
              알람 파일 받기 (.ics)
            </button>
          </div>
        </div>
      )}
    </Card>
  )
}
