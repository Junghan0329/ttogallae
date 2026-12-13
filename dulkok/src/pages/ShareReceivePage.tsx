import { CalendarClock, ClipboardPaste, ExternalLink, Link2, MapPin, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Card, EmptyState, PrimaryButton, TopBar } from '../components/ui'
import { useCurrentPartner } from '../hooks/currentPartner'
import { useCouple, useSharedPlace } from '../hooks/data'
import { downloadCalendarAlarm } from '../lib/calendarAlarm'
import { describeLink, normalizeUrl } from '../lib/links'
import {
  parseKoreanOpenTime,
  clearPendingShare,
  parseSharedText,
  peekPendingShare,
  toDateTimeLocalValue,
} from '../lib/sharedText'
import { sharedPlaceRepository } from '../repositories/sharedPlaceRepository'
import type { SharedPlace, SharedPlaceSource } from '../types'

const QUICK_NOTES = [
  '화요일 9시 30분 예약 오픈!',
  '여기 꼭 같이 가보자 💗',
  '웨이팅 미리 걸어두기 ⏳',
  '창가 자리 추천이래 ✨',
]

function formatSuggestedTime(date: Date): string {
  const days = ['일', '월', '화', '수', '목', '금', '토']
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} (${days[date.getDay()]}) ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function ShareReceivePage() {
  const { id } = useParams()
  const couple = useCouple()
  const existing = useSharedPlace(id)
  if (!couple) return null
  if (id && existing === undefined) return null
  if (id && existing === null) {
    return (
      <>
        <TopBar back title="공유 장소 수정" />
        <EmptyState emoji="🫥" title="공유한 장소를 찾을 수 없어" description="삭제됐거나 없는 항목이야" />
      </>
    )
  }
  return <ShareForm key={id ?? 'new'} existing={existing ?? undefined} />
}

function ShareForm({ existing }: { existing?: SharedPlace }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { membership } = useCurrentPartner()
  const isEdit = Boolean(existing)

  // 안드로이드 share_target URL 파라미터 또는 로그인 전 임시 저장분 파싱
  // 초기화 함수는 개발 모드(StrictMode)에서 두 번 불릴 수 있어서 여기선 읽기만 하고, 지우는 건 아래 effect 에서
  const [initialParsed] = useState(() => {
    if (existing) return null
    const title = searchParams.get('title') ?? ''
    const text = searchParams.get('text') ?? ''
    const url = searchParams.get('url') ?? ''
    if (title || text || url) {
      return parseSharedText({ title, text, url })
    }
    const pending = peekPendingShare()
    if (pending && (pending.title || pending.text || pending.url)) {
      return parseSharedText(pending)
    }
    return null
  })
  useEffect(() => {
    if (!existing) clearPendingShare()
  }, [existing])

  const [pasteBox, setPasteBox] = useState('')
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(
    initialParsed ? '지도 앱에서 공유한 내용을 자동으로 채워 넣었어! ✨' : null,
  )

  const [placeName, setPlaceName] = useState(existing?.placeName ?? initialParsed?.placeName ?? '')
  const [region, setRegion] = useState(existing?.region ?? initialParsed?.region ?? '')
  const [address, setAddress] = useState(existing?.address ?? initialParsed?.address ?? '')
  const [mapUrl, setMapUrl] = useState(existing?.mapUrl ?? initialParsed?.mapUrl ?? '')
  const [reservationUrl, setReservationUrl] = useState(
    existing?.reservationUrl ?? initialParsed?.reservationUrl ?? '',
  )
  const [note, setNote] = useState(existing?.note ?? initialParsed?.note ?? '')
  const [openAtLocal, setOpenAtLocal] = useState(() =>
    existing?.openAt ? toDateTimeLocalValue(new Date(existing.openAt)) : '',
  )
  const [source, setSource] = useState<SharedPlaceSource>(existing?.source ?? initialParsed?.source ?? 'manual')
  const [addToCalendar, setAddToCalendar] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const parsedTimeFromNote = useMemo(() => parseKoreanOpenTime(note), [note])
  const resPreview = reservationUrl.trim() ? describeLink(reservationUrl) : null
  const mapPreview = mapUrl.trim() ? describeLink(mapUrl) : null

  function applyRawText(raw: string) {
    if (!raw.trim()) return
    const parsed = parseSharedText({ text: raw })
    if (parsed.placeName) setPlaceName(parsed.placeName)
    if (parsed.region) setRegion(parsed.region)
    if (parsed.address) setAddress(parsed.address)
    if (parsed.mapUrl) setMapUrl(parsed.mapUrl)
    if (parsed.reservationUrl) setReservationUrl(parsed.reservationUrl)
    if (parsed.note && !note.trim()) setNote(parsed.note)
    if (parsed.source !== 'manual') setSource(parsed.source)
    setPasteFeedback(
      parsed.placeName || parsed.mapUrl || parsed.reservationUrl
        ? '공유 텍스트에서 장소와 링크를 자동으로 뽑아냈어! 💗'
        : '링크나 장소명을 찾지 못했어. 아래 칸에 직접 입력해줘',
    )
  }

  async function handleClipboardPaste() {
    setError(null)
    try {
      if (!navigator.clipboard?.readText) {
        setPasteFeedback('아래 입력창에 길게 눌러 붙여넣기 해줘!')
        return
      }
      const clip = await navigator.clipboard.readText()
      if (!clip.trim()) {
        setPasteFeedback('클립보드가 비어 있어. 네이버 지도나 카카오맵에서 먼저 링크를 복사해줘')
        return
      }
      setPasteBox(clip)
      applyRawText(clip)
    } catch {
      setPasteFeedback('클립보드 권한이 막혀 있어. 아래 칸에 직접 붙여넣기 해줘!')
    }
  }

  async function handleSubmit() {
    setError(null)
    if (!membership) return setError('커플 연결 정보를 불러오지 못했어. 새로고침해줘')
    if (!placeName.trim()) return setError('장소 이름을 적어줘')

    const cleanRes = reservationUrl.trim() ? (normalizeUrl(reservationUrl) ?? undefined) : undefined
    if (reservationUrl.trim() && !cleanRes) return setError('예약 링크 주소 형식을 다시 확인해줘')

    const cleanMap = mapUrl.trim() ? (normalizeUrl(mapUrl) ?? undefined) : undefined
    if (mapUrl.trim() && !cleanMap) return setError('지도 링크 주소 형식을 다시 확인해줘')

    let openAtIso: string | null = null
    if (openAtLocal) {
      const parsedDate = new Date(openAtLocal)
      if (Number.isNaN(parsedDate.getTime())) return setError('예약 오픈 시각이 올바르지 않아')
      openAtIso = parsedDate.toISOString()
    }

    setSaving(true)
    try {
      if (isEdit && existing) {
        await sharedPlaceRepository.update(
          existing.id,
          {
            placeName,
            region,
            address,
            // 빈 값은 ''로 넘겨야 저장소가 '지움'으로 처리한다 (undefined 는 '안 바꿈')
            mapUrl: cleanMap ?? '',
            reservationUrl: cleanRes ?? '',
            note,
            openAt: openAtIso,
          },
          membership.coupleId,
        )
      } else {
        await sharedPlaceRepository.create(
          {
            placeName,
            region,
            address,
            mapUrl: cleanMap,
            reservationUrl: cleanRes,
            note,
            openAt: openAtIso,
            source,
          },
          membership,
        )
      }

      if (addToCalendar && openAtIso) {
        downloadCalendarAlarm({
          placeName: placeName.trim(),
          openAt: new Date(openAtIso),
          note: note.trim() || undefined,
          reservationUrl: cleanRes,
          mapUrl: cleanMap,
          address: address.trim() || undefined,
        })
      }

      navigate('/shared', { replace: true })
    } catch (e) {
      setError(`저장하지 못했어: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <TopBar back title={isEdit ? '공유 장소 고치기' : '짝꿍에게 장소 공유 💌'} />

      <div className="space-y-4 px-4 pt-3 pb-10">
        {/* 네이버 지도·카카오맵 복사 텍스트 원탭 자동 파싱 */}
        {!isEdit && (
          <Card className="bg-gradient-to-br from-primary-tint/70 via-surface to-sage-tint/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-serif text-[17px] text-ink">🗺️ 지도 앱 공유 내용 붙여넣기</p>
              <button
                type="button"
                onClick={handleClipboardPaste}
                className="squish inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white shadow-card"
              >
                <ClipboardPaste size={13} /> 원탭 붙여넣기
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-sub">
              네이버 지도·카카오맵·캐치테이블에서 공유/복사한 내용을 넣으면 장소명·주소·링크를 자동으로 채워줘
            </p>
            <textarea
              value={pasteBox}
              onChange={(e) => {
                setPasteBox(e.target.value)
                if (e.target.value.includes('http') || e.target.value.includes('\n')) {
                  applyRawText(e.target.value)
                }
              }}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text')
                if (pasted) {
                  e.preventDefault()
                  setPasteBox(pasted)
                  applyRawText(pasted)
                }
              }}
              rows={2}
              placeholder="예: [네이버 지도] 성수 오마카세 하루 / https://naver.me/..."
              className="mt-2.5 w-full resize-none rounded-2xl border border-line bg-surface/95 px-3 py-2 text-xs text-ink outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            {pasteFeedback && <p className="mt-1.5 text-xs font-bold text-primary-dark">{pasteFeedback}</p>}
          </Card>
        )}

        {/* 기본 장소 정보 */}
        <Card className="space-y-3 p-4">
          <h2 className="font-serif text-[18px] text-ink">📍 어디 가고 싶어?</h2>
          <input
            value={placeName}
            onChange={(e) => setPlaceName(e.target.value)}
            maxLength={60}
            placeholder="장소 이름 (필수)"
            className="w-full rounded-2xl border border-line bg-paper px-3.5 py-3 text-[15px] font-bold text-ink outline-none placeholder:font-normal placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              maxLength={30}
              placeholder="동네 (예: 성수동)"
              className="min-w-0 rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={120}
              placeholder="주소 (선택)"
              className="min-w-0 rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
          </div>
        </Card>

        {/* 예약 링크 + 지도 링크 */}
        <Card className="space-y-3 p-4">
          <div>
            <h2 className="font-serif text-[18px] text-ink">📅 바로 이동할 예약 링크</h2>
            <p className="text-xs text-ink-sub">네이버 예약·캐치테이블·테이블링 링크를 걸어두면 알림에서 바로 열려</p>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-primary-dark">
              <Link2 size={13} /> 예약 링크 (선택)
            </label>
            <input
              type="url"
              inputMode="url"
              value={reservationUrl}
              onChange={(e) => setReservationUrl(e.target.value)}
              placeholder="https://app.catchtable.co.kr/... 또는 네이버 예약 주소"
              className="w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            {resPreview && (
              <p className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2.5 py-1 text-[11px] font-bold text-primary-dark">
                <span>{resPreview.emoji}</span> {resPreview.label} 링크로 인식됐어
                <ExternalLink size={11} />
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-ink-sub">
              <MapPin size={13} /> 지도 링크 (선택 · 네이버 지도 / 카카오맵)
            </label>
            <input
              type="url"
              inputMode="url"
              value={mapUrl}
              onChange={(e) => setMapUrl(e.target.value)}
              placeholder="https://naver.me/... 또는 https://place.map.kakao.com/..."
              className="w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            {mapPreview && (
              <p className="inline-flex items-center gap-1 rounded-full bg-sage-tint px-2.5 py-1 text-[11px] font-bold text-sage">
                <span>{mapPreview.emoji}</span> {mapPreview.label}
              </p>
            )}
          </div>
        </Card>

        {/* 연인에게 한마디 + 예약 오픈 시간 (선택) */}
        <Card className="space-y-3 p-4">
          <div>
            <h2 className="font-serif text-[18px] text-ink">💬 짝꿍에게 남길 한마디</h2>
            <p className="text-xs text-ink-sub">예약 오픈 시간이나 꼭 기억할 팁을 같이 남겨줘</p>
          </div>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="예: 화요일 9시 30분 예약 오픈! 창가 자리 같이 도전하자"
            className="w-full resize-none rounded-2xl border border-line bg-paper px-3.5 py-3 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />

          <div className="flex flex-wrap gap-1.5">
            {QUICK_NOTES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setNote(sample)}
                className="squish rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-bold text-ink-sub hover:border-primary-soft hover:text-primary-dark"
              >
                {sample}
              </button>
            ))}
          </div>

          {/* 2순위: 필요 시 예약 오픈 시각 + 캘린더 알람 */}
          <div className="space-y-2 border-t border-line/70 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="open-at" className="flex items-center gap-1.5 text-xs font-bold text-ink-sub">
                <CalendarClock size={14} className="text-amber-dark" /> 예약 오픈 시각 (선택 · 알람용)
              </label>
              {parsedTimeFromNote && !openAtLocal && (
                <button
                  type="button"
                  onClick={() => setOpenAtLocal(toDateTimeLocalValue(parsedTimeFromNote))}
                  className="squish inline-flex items-center gap-1 rounded-full bg-amber-tint px-2.5 py-1 text-[11px] font-bold text-amber-dark"
                >
                  <Sparkles size={11} /> {formatSuggestedTime(parsedTimeFromNote)} 자동 채우기
                </button>
              )}
            </div>

            <input
              id="open-at"
              type="datetime-local"
              value={openAtLocal}
              onChange={(e) => setOpenAtLocal(e.target.value)}
              className="min-h-[44px] w-full rounded-2xl border border-line bg-paper px-3.5 text-sm text-ink tabular outline-none focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />

            {openAtLocal && (
              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-amber-tint/60 px-3.5 py-2.5 text-xs font-bold text-amber-dark">
                <span>⏰ 저장하면서 내 폰 캘린더 알람(.ics)도 바로 받기</span>
                <input
                  type="checkbox"
                  checked={addToCalendar}
                  onChange={(e) => setAddToCalendar(e.target.checked)}
                  className="size-4 accent-primary"
                />
              </label>
            )}
          </div>
        </Card>

        {error && <p className="text-center text-sm font-bold text-primary-dark">{error}</p>}

        <PrimaryButton type="button" onClick={handleSubmit} disabled={saving} className="w-full">
          {saving ? '보내는 중…' : isEdit ? '수정 저장하기 💗' : '💌 짝꿍에게 보내고 저장하기'}
        </PrimaryButton>
      </div>
    </>
  )
}
