import { ImagePlus, Link2, Loader2, MapPin, Search, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { LocationPicker } from '../components/MiniMap'
import { NaverPlaceImport, type PickedNaverPlace } from '../components/NaverPlaceImport'
import { PhotoImg } from '../components/PhotoImg'
import { PlaceSearch, type PickedPlace } from '../components/PlaceSearch'
import {
  draftError,
  draftFromReview,
  draftToReview,
  EMPTY_DRAFT,
  isDraftEmpty,
  ReviewEditor,
  type ReviewDraft,
} from '../components/ReviewEditor'
import { EmptyState, PrimaryButton, TopBar } from '../components/ui'
import { useBlobUrl, useCouple, useSharedPlace, useVisit } from '../hooks/data'
import { useCurrentPartner } from '../hooks/currentPartner'
import { usePreferredMapApp } from '../hooks/mapApp'
import { CATEGORIES, MAX_PHOTOS, MOOD_TAGS, otherPartner } from '../lib/constants'
import { dayCount } from '../lib/dday'
import { newId, todayYmd } from '../lib/format'
import { resizeImage } from '../lib/image'
import { describeLink, normalizeUrl } from '../lib/links'
import { orderedMapApps } from '../lib/mapApps'
import { sharedPlaceRepository } from '../repositories/sharedPlaceRepository'
import { visitRepository, type NewPhoto, type PhotoSlot, type VisitInput } from '../repositories/visitRepository'
import type { CoupleProfile, PlaceCategory, PlaceLink, PlaceVisit, SharedPlace } from '../types'

type Slot = { key: string } & PhotoSlot
type LinkRow = { key: string; url: string; label: string }
const MAX_LINKS = 5

export default function VisitFormPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const fromSharedId = !id ? (searchParams.get('fromShared') ?? undefined) : undefined
  const couple = useCouple()
  const visit = useVisit(id)
  const fromShared = useSharedPlace(fromSharedId)
  if (!couple) return null
  if (id && visit === undefined) return null
  if (fromSharedId && fromShared === undefined) return null
  if (id && visit === null)
    return (
      <>
        <TopBar back title="기록 수정" />
        <EmptyState emoji="🫥" title="기록을 찾을 수 없어" />
      </>
    )
  // key로 대상이 바뀌면 폼 상태를 새로 만든다
  return (
    <VisitForm
      key={id ?? (fromShared ? `shared-${fromShared.id}` : 'new')}
      couple={couple}
      visit={visit ?? undefined}
      fromShared={fromShared ?? undefined}
    />
  )
}

function VisitForm({ couple, visit, fromShared }: { couple: CoupleProfile; visit?: PlaceVisit; fromShared?: SharedPlace }) {
  const navigate = useNavigate()
  const { me, membership } = useCurrentPartner()
  const preferredMap = usePreferredMapApp()
  const other = otherPartner(me)
  const isEdit = !!visit
  const [searching, setSearching] = useState(false)
  const [importingNaver, setImportingNaver] = useState(false)
  const [pickingLocation, setPickingLocation] = useState(false)
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(
    visit?.lat != null && visit?.lng != null ? { lat: visit.lat, lng: visit.lng } : null,
  )
  const [kakaoPlaceId, setKakaoPlaceId] = useState<string | undefined>(visit?.kakaoPlaceId)

  const [slots, setSlots] = useState<Slot[]>(() =>
    (visit?.photoIds ?? []).map((pid) => ({ key: pid, kind: 'existing' as const, id: pid })),
  )
  const [processing, setProcessing] = useState(0)
  const [placeName, setPlaceName] = useState(visit?.placeName ?? fromShared?.placeName.slice(0, 40) ?? '')
  const [region, setRegion] = useState(visit?.region ?? fromShared?.region.slice(0, 20) ?? '')
  const [visitDate, setVisitDate] = useState(visit?.visitDate ?? todayYmd())
  const [category, setCategory] = useState<PlaceCategory | null>(visit?.category ?? null)
  const [address, setAddress] = useState(visit?.address ?? fromShared?.address?.slice(0, 80) ?? '')
  const [phone, setPhone] = useState(visit?.phone ?? '')
  const [links, setLinks] = useState<LinkRow[]>(() => {
    if (visit?.links) return visit.links.map((l) => ({ key: newId(), url: l.url, label: l.label ?? '' }))
    const initial: LinkRow[] = []
    if (fromShared?.reservationUrl) initial.push({ key: newId(), url: fromShared.reservationUrl, label: '' })
    if (fromShared?.mapUrl && fromShared.mapUrl !== fromShared.reservationUrl) {
      initial.push({ key: newId(), url: fromShared.mapUrl, label: '' })
    }
    return initial
  })
  const [infoNote, setInfoNote] = useState(visit?.infoNote ?? fromShared?.note.slice(0, 120) ?? '')
  const [tags, setTags] = useState<string[]>(visit?.tags ?? [])
  const [customTag, setCustomTag] = useState('')
  const [draft, setDraft] = useState<ReviewDraft>(() => draftFromReview(visit?.reviews[me]))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const tagOptions = [...MOOD_TAGS, ...tags.filter((t) => !MOOD_TAGS.includes(t))]
  const days = visitDate ? dayCount(couple.anniversaryDate, visitDate) : null

  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    const room = MAX_PHOTOS - slots.length
    const list = Array.from(files).slice(0, room)
    if (files.length > room) setError(`사진은 최대 ${MAX_PHOTOS}장까지야`)
    setProcessing((n) => n + list.length)
    for (const f of list) {
      try {
        const photo = await resizeImage(f)
        setSlots((prev) => [...prev, { key: newId(), kind: 'new', photo }])
      } catch {
        setError('읽을 수 없는 사진이 있어서 뺐어')
      } finally {
        setProcessing((n) => n - 1)
      }
    }
  }

  function makeCover(key: string) {
    setSlots((prev) => {
      const s = prev.find((p) => p.key === key)
      return s ? [s, ...prev.filter((p) => p.key !== key)] : prev
    })
  }

  /** 카카오 장소 검색에서 고른 곳으로 이름·주소·전화·위치를 채운다 (이미 쓴 값은 덮지 않는 것도 있음) */
  function applyPicked(p: PickedPlace) {
    setPlaceName(p.placeName.slice(0, 40))
    if (p.region) setRegion(p.region.slice(0, 20))
    if (p.address) setAddress(p.address.slice(0, 80))
    if (p.phone && !phone.trim()) setPhone(p.phone.slice(0, 20))
    if (p.categoryHint && !category) setCategory(p.categoryHint)
    setPos({ lat: p.lat, lng: p.lng })
    setKakaoPlaceId(p.kakaoPlaceId)
    // 카카오 장소 페이지 링크도 하나 넣어준다 (없을 때만)
    const placeUrl = p.placeUrl ? normalizeUrl(p.placeUrl) : null
    if (placeUrl && !links.some((l) => normalizeUrl(l.url) === placeUrl) && links.length < MAX_LINKS) {
      setLinks((prev) => [...prev, { key: newId(), url: placeUrl, label: '' }])
    }
    setSearching(false)
  }

  /** 네이버 지도 공유 텍스트에서 가져온 장소 정보를 채운다 */
  function applyNaverPicked(p: PickedNaverPlace) {
    if (p.placeName) setPlaceName(p.placeName.slice(0, 40))
    if (p.region) setRegion(p.region.slice(0, 20))
    if (p.address) setAddress(p.address.slice(0, 80))
    if (p.note && !infoNote.trim()) setInfoNote(p.note.slice(0, 120))
    // 다른 장소를 가져왔으니 예전 카카오 장소 id 는 버리고, 좌표를 못 찾았으면 예전 핀도 지운다
    setKakaoPlaceId(undefined)
    setPos(typeof p.lat === 'number' && typeof p.lng === 'number' ? { lat: p.lat, lng: p.lng } : null)
    const toAdd = [p.reservationUrl, p.mapUrl]
      .map((u) => (u ? normalizeUrl(u) : null))
      .filter((u): u is string => Boolean(u))
    if (toAdd.length > 0) {
      setLinks((prev) => {
        const next = [...prev]
        for (const u of toAdd) {
          if (next.length >= MAX_LINKS) break
          if (!next.some((l) => normalizeUrl(l.url) === u)) {
            next.push({ key: newId(), url: u, label: '' })
          }
        }
        return next
      })
    }
    setImportingNaver(false)
  }

  function toggleTag(t: string) {
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))
  }

  function addCustomTag() {
    const t = customTag.trim().replace(/^#+/, '').replace(/\s+/g, '')
    if (t && !tags.includes(t)) setTags((prev) => [...prev, t])
    setCustomTag('')
  }

  async function save() {
    setError(null)
    if (!placeName.trim()) return setError('장소 이름을 적어줘')
    if (!category) return setError('카테고리를 골라줘')
    if (!visitDate) return setError('방문 날짜를 골라줘')
    const cleanLinks: PlaceLink[] = []
    for (const [i, l] of links.entries()) {
      if (!l.url.trim()) continue
      const url = normalizeUrl(l.url)
      if (!url) return setError(`${i + 1}번째 링크 주소를 확인해줘`)
      cleanLinks.push({ url, label: l.label.trim() || undefined })
    }
    const err = draftError(draft, couple.partners[me].name)
    if (err) return setError(err)
    if (!membership) return setError('커플 연결 정보를 불러오지 못했어. 새로고침해줘')
    // 내 후기: 비어 있으면 새 기록에선 안 남기고, 수정에선 원래 있던 걸 지운다
    const myReview = isDraftEmpty(draft)
      ? visit?.reviews[me]
        ? null
        : undefined
      : draftToReview(draft, me)

    const input: VisitInput = {
      placeName,
      region,
      address,
      phone,
      links: cleanLinks,
      infoNote,
      lat: pos?.lat,
      lng: pos?.lng,
      kakaoPlaceId: pos ? kakaoPlaceId : undefined,
      category,
      visitDate,
      tags,
      myReview,
    }
    const photoSlots: PhotoSlot[] = slots.map((s) =>
      s.kind === 'existing' ? { kind: 'existing', id: s.id } : { kind: 'new', photo: s.photo },
    )
    setSaving(true)
    try {
      if (visit) {
        await visitRepository.update(visit.id, input, photoSlots, membership)
        navigate(`/places/${visit.id}`, { replace: true })
      } else {
        const createdId = await visitRepository.create(input, photoSlots, membership)
        if (fromShared) {
          await sharedPlaceRepository.markVisited(fromShared.id, createdId, membership.coupleId).catch(() => undefined)
        }
        navigate(`/places/${createdId}`, { replace: true })
      }
    } catch (e) {
      setError(`저장하지 못했어: ${(e as Error).message}`)
      setSaving(false)
    }
  }

  return (
    <>
      <TopBar back title={isEdit ? '기록 수정 ✏️' : '새 데이트 기록 💌'} />
      <div className="space-y-6 px-4 pt-4 pb-32">
        {/* 사진 */}
        <section>
          <SectionTitle hint={`${slots.length}/${MAX_PHOTOS} · 누르면 대표 사진`}>사진</SectionTitle>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {slots.map((s, i) => (
              <div key={s.key} className="relative shrink-0">
                <button type="button" onClick={() => makeCover(s.key)} className="block" aria-label="대표 사진으로">
                  {s.kind === 'existing' ? (
                    <PhotoImg photoId={s.id} className="size-24 rounded-2xl" />
                  ) : (
                    <NewPhotoThumb photo={s.photo} />
                  )}
                </button>
                {i === 0 && (
                  <span className="absolute bottom-1.5 left-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-white">
                    대표
                  </span>
                )}
                <button
                  type="button"
                  aria-label="사진 빼기"
                  onClick={() => setSlots((prev) => prev.filter((p) => p.key !== s.key))}
                  className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-white shadow"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            {Array.from({ length: processing }).map((_, i) => (
              <div key={`p${i}`} className="grid size-24 shrink-0 place-items-center rounded-2xl bg-primary-tint">
                <Loader2 className="animate-spin text-ink-muted" size={22} />
              </div>
            ))}
            {slots.length + processing < MAX_PHOTOS && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="squish grid size-24 shrink-0 place-items-center rounded-2xl border-2 border-dashed border-primary-soft bg-primary-tint/40 text-primary transition-colors hover:bg-primary-tint"
              >
                <span className="flex flex-col items-center gap-1 text-xs font-medium">
                  <ImagePlus size={24} />
                  사진 추가
                </span>
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </section>

        {/* 기본 정보 */}
        <section className="space-y-3">
          <SectionTitle>어디 다녀왔어?</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {orderedMapApps(preferredMap).map((app) =>
              app === 'kakao' ? (
                <button
                  key="kakao"
                  type="button"
                  onClick={() => setSearching(true)}
                  className="squish flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#FEE500] px-3 py-2.5 text-[13px] font-bold text-[#191919] shadow-card"
                >
                  <Search size={15} /> 카카오맵 찾기
                </button>
              ) : (
                <button
                  key="naver"
                  type="button"
                  onClick={() => setImportingNaver(true)}
                  className="squish flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#03C75A] px-3 py-2.5 text-[13px] font-bold text-white shadow-card"
                >
                  <Search size={15} /> 네이버 지도 찾기
                </button>
              ),
            )}
          </div>
          <input
            value={placeName}
            onChange={(e) => setPlaceName(e.target.value)}
            maxLength={40}
            placeholder="장소 이름 (직접 입력도 돼)"
            className="w-full rounded-2xl border border-line bg-surface px-3.5 py-3 text-[15px] font-bold outline-none placeholder:font-normal placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />
          <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-sm">
            <MapPin size={16} className={pos ? 'text-primary' : 'text-ink-muted'} />
            <span className={`min-w-0 flex-1 truncate ${pos ? 'text-ink' : 'text-ink-muted'}`}>
              {pos ? (kakaoPlaceId ? '카카오맵 위치로 지정됨' : '지도에서 고른 위치') : '지도 위치 없음'}
            </span>
            <button
              type="button"
              onClick={() => setPickingLocation(true)}
              className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-bold text-ink-sub"
            >
              {pos ? '위치 바꾸기' : '지도에서 고르기'}
            </button>
            {pos && (
              <button
                type="button"
                aria-label="위치 지우기"
                onClick={() => {
                  setPos(null)
                  setKakaoPlaceId(undefined)
                }}
                className="grid size-7 shrink-0 place-items-center rounded-full text-ink-muted"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              maxLength={20}
              placeholder="동네 (예: 성수동)"
              className="min-w-0 rounded-2xl border border-line bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            <input
              type="date"
              value={visitDate}
              max={todayYmd()}
              onChange={(e) => setVisitDate(e.target.value)}
              className="min-w-0 rounded-2xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
          </div>
          {days !== null && days >= 1 && (
            <p className="font-serif text-[13px] text-primary">💕 만난 지 {days}일째 되는 날이었어</p>
          )}
          <div className="grid grid-cols-4 gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`squish flex flex-col items-center gap-0.5 rounded-2xl border py-2.5 text-xs font-bold transition-colors ${
                  category === c.id ? 'border-primary bg-primary text-white shadow-pop' : 'border-line bg-surface text-ink-sub'
                }`}
              >
                <span className="text-xl">{c.emoji}</span>
                {c.label}
              </button>
            ))}
          </div>
        </section>

        {/* 장소 정보 */}
        <section className="space-y-2">
          <SectionTitle hint="선택 · 나중에 공유할 때 같이 보내져">예약 링크 · 주소</SectionTitle>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            maxLength={80}
            placeholder="🏠 주소 (예: 서울 성동구 연무장길 00)"
            className="w-full rounded-2xl border border-line bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            maxLength={20}
            inputMode="tel"
            placeholder="☎️ 전화번호"
            className="w-full rounded-2xl border border-line bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />
          {links.map((l, i) => (
            <LinkEditor
              key={l.key}
              row={l}
              index={i}
              onChange={(patch) => setLinks((prev) => prev.map((x) => (x.key === l.key ? { ...x, ...patch } : x)))}
              onRemove={() => setLinks((prev) => prev.filter((x) => x.key !== l.key))}
            />
          ))}
          {links.length < MAX_LINKS && (
            <button
              type="button"
              onClick={() => setLinks((prev) => [...prev, { key: newId(), url: '', label: '' }])}
              className="squish flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-primary-soft py-3 text-[13px] font-medium text-ink-sub"
            >
              <Link2 size={15} /> {links.length ? '링크 하나 더' : '예약·인스타·홈페이지 링크 추가'}
            </button>
          )}
          <textarea
            value={infoNote}
            onChange={(e) => setInfoNote(e.target.value)}
            maxLength={120}
            rows={2}
            placeholder="💡 예약 팁 (예: 매달 1일 10시 예약 오픈, 창가 자리 요청하기)"
            className="w-full resize-none rounded-2xl border border-line bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />
        </section>

        {/* 태그 */}
        <section>
          <SectionTitle>분위기 태그</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {tagOptions.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => toggleTag(t)}
                className={`squish rounded-full border px-3 py-1.5 text-[13px] font-bold transition-colors ${
                  tags.includes(t) ? 'border-primary bg-primary-tint text-primary-dark' : 'border-line bg-surface text-ink-sub'
                }`}
              >
                #{t}
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                addCustomTag()
              }}
              className="flex"
            >
              <input
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onBlur={addCustomTag}
                maxLength={12}
                placeholder="+ 직접 입력"
                className="w-28 rounded-full border border-dashed border-line bg-transparent px-3 py-1.5 text-[13px] outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
              />
            </form>
          </div>
        </section>

        {/* 후기 */}
        <section className="space-y-3">
          <SectionTitle>우리의 한 줄</SectionTitle>
          <ReviewEditor
            partner={couple.partners[me]}
            title={`내 후기 · ${couple.partners[me].name}`}
            value={draft}
            onChange={setDraft}
          />
          {!isDraftEmpty(draft) && (
            <button
              type="button"
              onClick={() => setDraft(EMPTY_DRAFT)}
              className="px-1 text-xs text-ink-muted underline"
            >
              {visit?.reviews[me] ? '내 후기 지우기 (저장하면 삭제돼)' : '내 후기 비우기'}
            </button>
          )}
          <p className="px-1 text-xs text-ink-muted">
            {couple.partners[other].avatarEmoji} {couple.partners[other].name}의 후기는 짝꿍이 자기 계정에서 채울 거야
          </p>
        </section>

      {searching && (
        <PlaceSearch initialQuery={placeName} onPick={applyPicked} onClose={() => setSearching(false)} />
      )}
      {importingNaver && (
        <NaverPlaceImport
          initialQuery={placeName}
          onPick={applyNaverPicked}
          onClose={() => setImportingNaver(false)}
        />
      )}
      {pickingLocation && (
        <LocationPicker
          initial={pos ?? undefined}
          onPick={(p) => {
            setPos(p)
            setKakaoPlaceId(undefined)
            setPickingLocation(false)
          }}
          onClose={() => setPickingLocation(false)}
        />
      )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[430px] border-t border-line bg-paper/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur">
        {error && <p className="mb-2 text-center text-[13px] font-medium text-primary-dark">{error}</p>}
        <PrimaryButton className="w-full" disabled={saving || processing > 0} onClick={save}>
          {saving ? '콕 남기는 중… 💗' : isEdit ? '수정 완료 💗' : '우리 기록에 콕 남기기 💗'}
        </PrimaryButton>
      </div>
    </>
  )
}

function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <h2 className="font-serif text-[18px] text-ink">{children}</h2>
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </div>
  )
}

function LinkEditor({
  row,
  index,
  onChange,
  onRemove,
}: {
  row: LinkRow
  index: number
  onChange: (patch: Partial<LinkRow>) => void
  onRemove: () => void
}) {
  const url = row.url.trim() ? normalizeUrl(row.url) : null
  const info = url ? describeLink(url) : null
  return (
    <div className="rounded-2xl border border-line bg-surface p-2.5">
      <div className="flex items-center gap-2">
        <span className="w-6 shrink-0 text-center text-lg">{info?.emoji ?? '🔗'}</span>
        <input
          value={row.url}
          onChange={(e) => onChange({ url: e.target.value })}
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="링크 붙여넣기"
          aria-label={`${index + 1}번째 링크 주소`}
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-ink-muted"
        />
        <button
          type="button"
          aria-label="링크 빼기"
          onClick={onRemove}
          className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-line/50"
        >
          <X size={16} />
        </button>
      </div>
      <div className="mt-1 flex items-center gap-2 pl-8">
        {row.url.trim() && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
              !info
                ? 'bg-amber-tint text-amber-dark'
                : info.isReservation
                  ? 'bg-primary-tint text-primary-dark'
                  : 'bg-paper text-ink-sub'
            }`}
          >
            {info ? info.label : '주소 확인 필요'}
          </span>
        )}
        <input
          value={row.label}
          onChange={(e) => onChange({ label: e.target.value })}
          maxLength={20}
          placeholder="이름 붙이기 (선택)"
          className="min-w-0 flex-1 bg-transparent py-1 text-xs outline-none placeholder:text-ink-muted"
        />
      </div>
    </div>
  )
}

function NewPhotoThumb({ photo }: { photo: NewPhoto }) {
  const url = useBlobUrl(photo.blob)
  return url ? (
    <img src={url} alt="" className="size-24 rounded-2xl object-cover" />
  ) : (
    <div className="size-24 rounded-2xl bg-primary-tint" />
  )
}
