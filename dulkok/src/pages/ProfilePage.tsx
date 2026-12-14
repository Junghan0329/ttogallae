import type { UserIdentity } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { Bell, CalendarHeart, Check, Download, KeyRound, Link2, LogOut, Pencil, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Card, CoupleHearts, EmojiPicker, HeartBurst, PartnerAvatar, PrimaryButton, TopBar } from '../components/ui'
import { signOut, useSession } from '../hooks/auth'
import { useOAuthRelease } from '../hooks/useOAuthRelease'
import { errorMessage, fetchEnabledOAuthProviders, isDemo, supabase, type OAuthProvider } from '../lib/supabase'
import { setPreferredMapApp, usePreferredMapApp } from '../hooks/mapApp'
import { useCouple, useMe, useVisits } from '../hooks/data'
import { setSecretReviewEnabled, useSecretReviewEnabled, useVisitMasker } from '../hooks/secretReview'
import { useCurrentPartner } from '../hooks/currentPartner'
import { CATEGORY_MAP, PARTNER_IDS, PARTNER_THEME } from '../lib/constants'
import { dayCount, ddayLabel, upcomingAnniversaries } from '../lib/dday'
import { formatDate, formatRating, todayYmd } from '../lib/format'
import { AccountMergeForm } from '../components/AccountMergeForm'
import { appUrl } from '../lib/invite'
import { MAP_APP_IDS, MAP_APPS } from '../lib/mapApps'
import {
  enableDeviceNotifications,
  getDeviceNotificationStatus,
  turnOffDeviceNotifications,
  type DeviceNotificationStatus,
} from '../lib/notifications'
import { qk } from '../lib/queryClient'
import { copyText } from '../lib/share'
import { computeCoupleStats, computeTasteSync, TASTE_SYNC_MIN } from '../lib/stats'
import { backupRepository } from '../repositories/backupRepository'
import { coupleRepository, profileRepository } from '../repositories/coupleRepository'
import type { CoupleProfile, PartnerId } from '../types'

interface Notice {
  kind: 'success' | 'error'
  text: string
}

/** 소셜 계정 연결 실패로 돌아온 주소(#error=… / ?error=…)를 한국어 알림으로 */
function readLinkError(): Notice | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(window.location.search)
  const code = hash.get('error_code') ?? query.get('error_code')
  const err = hash.get('error') ?? query.get('error')
  const desc = hash.get('error_description') ?? query.get('error_description')
  if (!code && !err) return null
  const text =
    code === 'identity_already_exists'
      ? '이 소셜 계정은 이미 다른 계정에 연결돼 있어'
      : code === 'manual_linking_disabled'
        ? '서버에 소셜 계정 연결 설정이 아직 꺼져 있어'
        : code === 'single_identity_not_deletable'
          ? '로그인 수단이 하나뿐이라 연결을 끊을 수 없어'
          : err === 'access_denied'
            ? '소셜 계정 연결이 취소됐어'
            : desc
              ? errorMessage({ message: desc })
              : '소셜 계정을 연결하지 못했어. 다시 해줘'
  return { kind: 'error', text }
}

const LINKING_KEY = 'ttogallae.linkingProvider'
const OPEN_MERGE_KEY = 'ttogallae.openMergeForm'

/** 안내 카드에서 소셜 로그인하러 갔다가 돌아온 경우 한 번만 true (합치기 칸을 맨 위에 펼친다) */
function takeOpenMergeFlag(): boolean {
  try {
    const on = window.sessionStorage.getItem(OPEN_MERGE_KEY) === '1'
    window.sessionStorage.removeItem(OPEN_MERGE_KEY)
    return on
  } catch {
    return false
  }
}

function rememberLinkingProvider(provider: OAuthProvider) {
  try {
    window.localStorage.setItem(LINKING_KEY, provider)
  } catch {
    /* 저장소가 막혀 있으면 기본값(구글)으로 제안한다 */
  }
}

/** 연결하려던 소셜 계정이 이미 다른 또갈래 계정에 붙어 있어서 돌아왔으면 그 공급자 (계정 합치기 제안용) */
function readLinkConflict(): OAuthProvider | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(window.location.search)
  if ((hash.get('error_code') ?? query.get('error_code')) !== 'identity_already_exists') return null
  let stored: string | null = null
  try {
    stored = window.localStorage.getItem(LINKING_KEY)
  } catch {
    /* 무시 */
  }
  return stored === 'kakao' ? 'kakao' : 'google'
}

/** 이미 다른 또갈래 계정에 붙은 소셜 계정: 그 계정으로 로그인해서 이 계정으로 합치는 방법을 안내 */
function AccountMergeOffer({ provider, onClose }: { provider: OAuthProvider; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = PROVIDER_LABEL[provider]
  // 구글·카카오 화면에서 뒤로 돌아오면 "이동 중…" 버튼을 푼다
  const markOAuthStart = useOAuthRelease(() => setBusy(false))

  // 그 소셜 계정(= 따로 생긴 계정)으로 로그인하러 간다. 돌아오면 첫 화면이나 정보 탭에 '이메일 계정으로 합치기' 칸이 있다
  const start = async () => {
    markOAuthStart()
    try {
      window.sessionStorage.setItem(OPEN_MERGE_KEY, '1')
    } catch {
      /* 못 남겨도 정보 탭 아래 로그인 연결에서 찾을 수 있다 */
    }
    setBusy(true)
    setError(null)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${appUrl()}profile`,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
        },
      })
      if (error) throw error
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Card className="space-y-2 p-4">
      <p className="text-sm font-bold text-ink">이 {label} 계정으로 만든 또갈래 계정이 따로 있어</p>
      <p className="text-xs leading-relaxed text-ink-sub">
        예전에 {label}로 로그인하면서 계정이 하나 더 생긴 거야. 아래 버튼으로 그 {label} 계정에 로그인한 다음,
        첫 화면이나 정보 탭에 뜨는 '이메일 계정으로 합치기'에 이 계정의 이메일·비밀번호를 넣으면 하나로 합쳐져.
      </p>
      {error && <p className="text-xs font-bold text-primary-dark">{error}</p>}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="squish min-h-[40px] flex-1 rounded-full border border-line bg-surface text-xs font-bold text-ink-sub"
        >
          나중에
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void start()}
          className="squish min-h-[40px] flex-1 rounded-full bg-primary text-xs font-bold text-white shadow-pop disabled:opacity-50"
        >
          {busy ? '이동 중…' : `${label}로 로그인하러 가기`}
        </button>
      </div>
    </Card>
  )
}

export default function ProfilePage() {
  const couple = useCouple()
  const visits = useVisits()
  const mask = useVisitMasker() // 시크릿 후기로 가린 짝꿍 후기는 성향 리포트에도 넣지 않는다
  const me = useMe()
  const { me: mySlot } = useCurrentPartner()
  const qc = useQueryClient()
  const photoCount = visits?.reduce((n, v) => n + v.photoIds.length, 0)
  const [today] = useState(() => todayYmd())

  // 각자 계정이라 내 애칭·이모지만 고칠 수 있고, 사귄 날은 둘 다 고칠 수 있다
  const [editing, setEditing] = useState(false)
  const [myName, setMyName] = useState('')
  const [myEmoji, setMyEmoji] = useState('🐻')
  const [annivDate, setAnnivDate] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  const [burst, setBurst] = useState(0)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  // 소셜 계정 연결에 실패하고 돌아오면 Supabase 가 주소 뒤에 #error=… 만 붙여 두고 알려주지 않는다.
  // 처음 그릴 때 읽어서 한국어로 알려 주고, 주소는 바로 깨끗이 정리한다
  // 이미 다른 계정에 붙은 소셜 계정이면 오류 한 줄 대신 아래 합치기 제안 카드가 설명한다
  const [mergeOffer, setMergeOffer] = useState<OAuthProvider | null>(readLinkConflict)
  const [openMergeForm] = useState(takeOpenMergeFlag) // 안내 카드로 로그인하고 돌아왔으면 합치기 칸을 맨 위에
  const [notice, setNotice] = useState<Notice | null>(() => (mergeOffer ? null : readLinkError()))
  useEffect(() => {
    if (!readLinkError()) return
    window.history.replaceState(window.history.state, '', window.location.pathname)
    try {
      window.localStorage.removeItem(LINKING_KEY) // 결과를 읽었으니 기억해 둔 공급자는 필요 없다
    } catch {
      /* 무시 */
    }
  }, [])

  const startEditing = (c: CoupleProfile) => {
    setMyName(c.partners[mySlot].name)
    setMyEmoji(c.partners[mySlot].avatarEmoji)
    setAnnivDate(c.anniversaryDate)
    setEditing(true)
    setNotice(null)
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    if (!me || !couple) return
    if (!myName.trim() || !annivDate) {
      setNotice({ kind: 'error', text: '애칭이랑 사귄 날을 모두 넣어줘' })
      return
    }
    if (annivDate > today) {
      setNotice({ kind: 'error', text: '사귄 날은 오늘보다 뒤일 수 없어' })
      return
    }
    setSavingProfile(true)
    try {
      await profileRepository.saveMine(me.userId, { name: myName, avatarEmoji: myEmoji })
      if (annivDate !== couple.anniversaryDate) await coupleRepository.updateAnniversary(couple.id, annivDate)
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.me(me.userId) }),
        qc.invalidateQueries({ queryKey: qk.couple(couple.id) }),
      ])
      setEditing(false)
      setBurst((n) => n + 1)
      setNotice({ kind: 'success', text: '저장했어! 짝꿍 화면에도 바로 반영돼 💗' })
    } catch (err) {
      setNotice({ kind: 'error', text: `저장하지 못했어: ${(err as Error).message}` })
    } finally {
      setSavingProfile(false)
    }
  }

  const handleCopyAppLink = async () => {
    const ok = await copyText(appUrl())
    setNotice(ok ? { kind: 'success', text: '앱 링크를 복사했어! 💌' } : { kind: 'error', text: '복사하지 못했어' })
  }

  const handleExport = async () => {
    if (!couple || !visits) return
    setBusyAction('export')
    setNotice(null)
    try {
      const { blob, missing } = await backupRepository.exportAll(couple, visits)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `ttogallae-backup-${format(new Date(), 'yyyyMMdd')}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setNotice(
        missing
          ? { kind: 'error', text: `백업 파일을 저장했는데 사진 ${missing}장은 못 담았어. 연결을 확인하고 다시 해줘` }
          : { kind: 'success', text: '백업 파일을 저장했어 🎀' },
      )
    } catch {
      setNotice({ kind: 'error', text: '백업 파일을 만드는 중 오류가 생겼어' })
    } finally {
      setBusyAction(null)
    }
  }

  const handleSignOut = async () => {
    if (!window.confirm('로그아웃할까? 기록은 서버에 그대로 남아 있어.')) return
    setBusyAction('logout')
    try {
      await signOut()
    } catch {
      setNotice({ kind: 'error', text: '로그아웃하지 못했어. 연결을 확인하고 다시 해줘' })
    } finally {
      setBusyAction(null)
    }
  }

  if (!couple || visits === undefined) {
    return (
      <>
        <TopBar title="정보" />
        <div className="space-y-4 px-4 pt-4">
          <div className="h-44 animate-pulse rounded-3xl border border-line bg-surface" />
          <div className="h-36 animate-pulse rounded-3xl border border-line bg-surface" />
          <div className="h-52 animate-pulse rounded-3xl border border-line bg-surface" />
        </div>
      </>
    )
  }

  const days = dayCount(couple.anniversaryDate)
  const anniversaries = upcomingAnniversaries(couple.anniversaryDate, 3)
  const maskedVisits = visits.map(mask)
  const stats = computeCoupleStats(maskedVisits, photoCount)
  const sealedCount = (pid: PartnerId) => maskedVisits.filter((v) => v.sealedPartner === pid).length
  // 싱크로율은 둘 다 쓴 곳만 비교하므로 원본을 써도 가린 후기가 새지 않는다
  const taste = computeTasteSync(visits)
  const partnerA = couple.partners.partner_a
  const partnerB = couple.partners.partner_b

  return (
    <>
      <TopBar title="정보" />

      <div className="space-y-4 px-4 pt-4">
        {/* 상태 알림 배너 */}
        {notice && (
          <div
            role="status"
            className={`flex items-center justify-between gap-2 rounded-3xl border px-4 py-3 text-[13px] font-bold ${
              notice.kind === 'success'
                ? 'border-sage/30 bg-sage-tint text-sage'
                : 'border-primary/30 bg-primary-tint text-primary-dark'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              aria-label="알림 닫기"
              onClick={() => setNotice(null)}
              className="squish grid size-7 shrink-0 place-items-center rounded-full opacity-70 hover:opacity-100"
            >
              <X size={15} />
            </button>
          </div>
        )}
        {mergeOffer && <AccountMergeOffer provider={mergeOffer} onClose={() => setMergeOffer(null)} />}
        {openMergeForm && <AccountMergeForm defaultOpen />}

        {/* 1. 커플 배너 카드 (CoupleHearts + HeartBurst) */}
        <Card className="relative overflow-hidden bg-gradient-to-br from-primary-tint via-surface to-sage-tint p-5">
          <span aria-hidden className="pointer-events-none absolute -top-3 -left-2 -rotate-12 text-5xl opacity-20">
            💕
          </span>
          <span aria-hidden className="pointer-events-none absolute right-4 bottom-3 rotate-12 text-3xl opacity-25">
            🍓
          </span>
          <HeartBurst trigger={burst} />

          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : startEditing(couple))}
            className="squish absolute top-3 right-3 z-10 inline-flex min-h-[40px] items-center gap-1 rounded-full border border-line bg-surface/90 px-3 text-xs font-bold text-ink-sub backdrop-blur transition hover:text-primary-dark"
          >
            {editing ? (
              <>
                <X size={14} /> 닫기
              </>
            ) : (
              <>
                <Pencil size={13} /> 수정
              </>
            )}
          </button>

          <div className="relative flex flex-col items-center pt-3 text-center">
            <CoupleHearts a={partnerA} b={partnerB} size={56} />

            <p className="mt-2.5 flex items-center gap-1.5 text-sm font-bold">
              <span className="max-w-24 truncate text-primary">{partnerA.name}</span>
              <span aria-hidden className="text-xs">
                💕
              </span>
              <span className="max-w-24 truncate text-sage">{partnerB.name}</span>
            </p>

            <button
              type="button"
              onClick={() => setBurst((n) => n + 1)}
              aria-label="하트 날리기"
              className="squish mt-2 rounded-full px-3 py-0.5 font-serif text-[36px] leading-none text-primary tabular"
            >
              {ddayLabel(days)}
            </button>
            <p className="mt-1 rounded-full bg-surface/80 px-3 py-1 text-xs font-bold text-ink-sub tabular">
              {formatDate(couple.anniversaryDate)}부터 함께하는 중 <span aria-hidden>✨</span>
            </p>
          </div>
        </Card>

        {/* 2. 커플 정보 인라인 수정 폼 */}
        {editing && (
          <Card className="p-4">
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h2 className="font-serif text-[18px] text-ink">우리 정보 고치기 🎀</h2>

              <div className="space-y-2">
                <label htmlFor="my-name" className={`block text-xs font-bold ${PARTNER_THEME[mySlot].text}`}>
                  내 애칭 & 이모지 <span className="font-medium text-ink-muted">(짝꿍 것은 짝꿍 계정에서 고쳐)</span>
                </label>
                <input
                  id="my-name"
                  type="text"
                  maxLength={10}
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  placeholder="내 애칭"
                  className="min-h-[44px] w-full rounded-full border border-line bg-paper px-4 text-sm font-medium text-ink outline-none focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
                />
                <EmojiPicker value={myEmoji} onChange={setMyEmoji} partner={mySlot} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="couple-anniv" className="block text-xs font-bold text-ink-sub">
                  처음 만난 날 (사귄 날짜)
                </label>
                <input
                  id="couple-anniv"
                  type="date"
                  value={annivDate}
                  max={today}
                  onChange={(e) => setAnnivDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-full border border-line bg-paper px-4 text-sm font-medium text-ink tabular outline-none focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="squish min-h-[44px] flex-1 rounded-full border border-line bg-surface text-sm font-bold text-ink-sub"
                >
                  취소
                </button>
                <PrimaryButton
                  type="submit"
                  disabled={savingProfile}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 py-2.5 text-sm"
                >
                  <Check size={16} />
                  {savingProfile ? '저장 중…' : '저장하기'}
                </PrimaryButton>
              </div>
            </form>
          </Card>
        )}

        {/* 3. 다가오는 기념일 */}
        <Card className="overflow-hidden p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <CalendarHeart size={18} className="text-primary" />
              <h2 className="font-serif text-[18px] text-ink">다가오는 기념일</h2>
            </div>
            <span aria-hidden className="text-base animate-wiggle">
              🎂
            </span>
          </div>

          {anniversaries.length > 0 ? (
            <ul className="space-y-2">
              {anniversaries.map((item, idx) => {
                const isNext = idx === 0
                const isYear = item.label.endsWith('주년')
                return (
                  <li
                    key={`${item.label}-${item.date}`}
                    className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 ${
                      isNext ? 'bg-amber-tint/80 ring-1 ring-amber/40' : 'bg-paper'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span aria-hidden className="text-lg">
                        {isYear ? '💍' : isNext ? '🎂' : '🎀'}
                      </span>
                      <div>
                        <p className="font-serif text-[16px] leading-tight text-ink">{item.label}</p>
                        <p className="text-xs text-ink-sub tabular">{item.date}</p>
                      </div>
                    </div>
                    {item.daysLeft === 0 ? (
                      <span className="animate-pop-in rounded-full bg-primary px-3 py-1 text-xs font-bold text-white shadow-pop">
                        오늘! 🎉
                      </span>
                    ) : (
                      <span
                        className={`rounded-full px-3 py-1 font-serif text-xs tabular ${
                          isNext ? 'bg-surface text-amber-dark shadow-sm' : 'bg-primary-tint text-primary-dark'
                        }`}
                      >
                        D-{item.daysLeft}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-sub">표시할 기념일이 없어</p>
          )}
        </Card>

        {/* 4. 데이트 성향 리포트 */}
        <Card className="p-4">
          <h2 className="mb-3 font-serif text-[18px] text-ink">우리의 데이트 성향 리포트 ✨</h2>

          {/* 핵심 수치 3종 */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-primary-tint/55 px-2 py-3 text-center">
              <p className="text-[11px] font-bold text-primary-dark">함께한 장소</p>
              <p className="mt-1 font-serif text-xl text-ink tabular">{stats.totalVisits}곳</p>
            </div>
            <div className="rounded-2xl bg-sage-tint/70 px-2 py-3 text-center">
              <p className="text-[11px] font-bold text-sage">쌓인 사진</p>
              <p className="mt-1 font-serif text-xl text-ink tabular">{stats.totalPhotos}장</p>
            </div>
            <div className="rounded-2xl bg-amber-tint/80 px-2 py-3 text-center">
              <p className="text-[11px] font-bold text-amber-dark">최애 코스</p>
              {stats.topCategory ? (
                <p className="mt-1 truncate font-serif text-[15px] text-ink">
                  {CATEGORY_MAP[stats.topCategory.category].emoji}{' '}
                  {CATEGORY_MAP[stats.topCategory.category].label}
                </p>
              ) : (
                <p className="mt-1 font-serif text-xl text-ink-muted">-</p>
              )}
            </div>
          </div>

          {/* 2인 평점 성향 비교 */}
          <div className="mt-4 space-y-4 border-t border-line/70 pt-4">
            {PARTNER_IDS.map((pid) => {
              const partner = couple.partners[pid]
              const pStats = stats.partners[pid]
              const theme = PARTNER_THEME[pid]
              const pct = pStats.avgRating !== null ? Math.min(100, (pStats.avgRating / 5) * 100) : 0
              const persona =
                pStats.avgRating !== null
                  ? pStats.personaLabel
                  : sealedCount(pid) > 0
                    ? '내 후기 남기면 공개 🔒'
                    : '아직 첫 후기를 기다리는 중 💌'

              return (
                <div key={pid} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PartnerAvatar partner={partner} size={26} />
                      <span className="text-sm font-bold text-ink">{partner.name}</span>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${theme.tint} ${theme.text}`}>
                      {persona}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-paper ring-1 ring-line">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${theme.bg}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-serif text-[15px] text-amber-dark tabular">
                      ★ {pStats.avgRating !== null ? formatRating(pStats.avgRating) : '-'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-ink-sub tabular">
                    <span>
                      남긴 후기 {pStats.reviewCount}개
                      {sealedCount(pid) > 0 && <span className="text-ink-muted"> (봉인 {sealedCount(pid)}개 🔒)</span>}
                    </span>
                    <span>
                      <span aria-hidden>💗</span> 또 갈래 비율{' '}
                      <strong className="text-ink">
                        {pStats.revisitYesRatio !== null ? `${pStats.revisitYesRatio}%` : '-'}
                      </strong>
                    </span>
                  </div>
                </div>
              )
            })}
          </div>

          <TasteSyncSection taste={taste} />
        </Card>

        <SecretReviewSetting />

        <MapAppSetting />

        <NotificationSetting userId={me?.userId} />

        <LoginLinkSetting userId={me?.userId} hideMergeForm={openMergeForm} />

        {/* 5. 계정 · 데이터 관리 */}
        <Card className="overflow-hidden">
          <div className="border-b border-line/70 px-4 py-3">
            <h2 className="font-serif text-[18px] text-ink">계정 · 데이터</h2>
            <p className="mt-0.5 text-xs text-ink-sub">
              {me?.email ? `${me.email} 로 로그인 중 · ` : ''}기록은 서버에 저장돼서 둘 다 볼 수 있어
            </p>
          </div>

          <div className="divide-y divide-line/70">
            <button
              type="button"
              onClick={handleCopyAppLink}
              className="squish flex min-h-[54px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-paper/80"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sage-tint text-sage">
                <Link2 size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">앱 링크 복사</p>
                <p className="truncate text-xs text-ink-sub">{appUrl()}</p>
              </div>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExport}
              className="squish flex min-h-[54px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-paper/80 disabled:opacity-50"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-primary">
                <Download size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">
                  {busyAction === 'export' ? '백업 파일 만드는 중…' : 'JSON 백업 내보내기'}
                </p>
                <p className="text-xs text-ink-sub">기록과 사진을 내 기기에 파일 하나로 보관해</p>
              </div>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSignOut}
              className="squish flex min-h-[54px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-paper/80 disabled:opacity-50"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lilac-tint text-lilac">
                <LogOut size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">{busyAction === 'logout' ? '로그아웃 중…' : '로그아웃'}</p>
              </div>
            </button>
          </div>
        </Card>
      </div>
    </>
  )
}

/** 장소를 열 때 먼저 쓸 지도 앱 (기기별 저장) */
function MapAppSetting() {
  const mapApp = usePreferredMapApp()
  return (
    <Card className="p-4">
      <h2 className="font-serif text-[18px] text-ink">지도 앱 🗺️</h2>
      <p className="mt-0.5 text-xs text-ink-sub">장소를 열 때 먼저 쓸 앱이야. 이 기기에만 저장돼</p>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="기본 지도 앱">
        {MAP_APP_IDS.map((app) => {
          const active = app === mapApp
          return (
            <button
              key={app}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setPreferredMapApp(app)}
              className={`squish flex min-h-[44px] items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-bold transition ${
                active ? `${MAP_APPS[app].className} shadow-pop` : 'border border-line bg-surface text-ink-sub'
              }`}
            >
              {active && <Check size={14} />}
              {MAP_APPS[app].emoji} {MAP_APPS[app].label}
            </button>
          )
        })}
      </div>
    </Card>
  )
}

/** 켜고 끄는 스위치 (정보 탭 설정 카드들이 같이 쓴다) */
function ToggleSwitch({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`squish relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-primary' : 'bg-line'}`}
    >
      <span
        className={`absolute top-1 left-1 size-6 rounded-full bg-white shadow-sm transition-transform ${on ? 'translate-x-6' : ''}`}
      />
    </button>
  )
}

/** 공유함 알림 설정 (1순위 앱 내 알림 · 2순위 캘린더 알람 · 3순위 기기/Web Push 알림) */
function NotificationSetting({ userId }: { userId?: string }) {
  const { membership } = useCurrentPartner()
  const [status, setStatus] = useState<DeviceNotificationStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  // 설정 앱에서 알림을 다시 허용하고 돌아와도 바로 반영되게, 화면에 돌아올 때마다 다시 읽는다
  useEffect(() => {
    const refresh = () => void getDeviceNotificationStatus().then(setStatus)
    refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  async function turnOn() {
    if (!membership || !userId) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await enableDeviceNotifications(membership, userId)
      setFeedback(res.message)
    } catch (e) {
      setFeedback((e as Error).message)
    } finally {
      setStatus(await getDeviceNotificationStatus())
      setBusy(false)
    }
  }

  async function turnOff() {
    if (!userId) return
    setBusy(true)
    setFeedback(null)
    try {
      await turnOffDeviceNotifications(userId)
      setFeedback('이 기기 알림을 껐어. 앱 안 알림 배너는 그대로 보여')
    } finally {
      setStatus(await getDeviceNotificationStatus())
      setBusy(false)
    }
  }

  const on = Boolean(status?.enabled)
  // 로그아웃했다 다시 들어오면 잠금화면 Push 구독이 풀려 있을 수 있어서 다시 연결할 수 있게
  const pushMissing = on && status?.vapidConfigured && !status.pushSubscribed

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-serif text-[18px] text-ink">
            <Bell size={17} className="text-primary" /> 이 기기 알림
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-sub">
            {!status
              ? '확인 중…'
              : !status.supported
                ? '아이폰은 사파리에서 "홈 화면에 추가"한 앱에서 켤 수 있어'
                : status.permission === 'denied'
                  ? '브라우저에서 알림이 차단돼 있어. 설정에서 또갈래 알림을 허용해줘'
                  : on
                    ? status.pushSubscribed
                      ? '켜짐 · 앱을 닫아도 잠금화면으로 알려줘'
                      : '켜짐 · 앱이 열려 있을 때 기기 알림으로 알려줘'
                    : '꺼짐 · 짝꿍이 장소를 공유해도 앱 안에서만 알려줘'}
          </p>
        </div>
        <ToggleSwitch
          on={on}
          label="이 기기 알림"
          disabled={busy || !status?.supported || status.permission === 'denied' || !userId}
          onChange={(next) => void (next ? turnOn() : turnOff())}
        />
      </div>

      {pushMissing && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void turnOn()}
          className="squish mt-2.5 min-h-[36px] rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink-sub disabled:opacity-50"
        >
          🔔 잠금화면 Push 다시 연결
        </button>
      )}

      {feedback && <p className="mt-2 text-xs font-bold text-primary-dark">{feedback}</p>}

      <div className="mt-3 space-y-1.5 rounded-2xl bg-paper p-3 text-xs text-ink-sub">
        <p>✅ 앱 안 실시간 배너 & 홈 알림은 항상 켜져 있어</p>
        <p>⏰ 공유함 카드에서 원탭으로 캘린더 알람(.ics)도 추가할 수 있어</p>
      </div>
    </Card>
  )
}

const PROVIDER_LABEL: Record<OAuthProvider, string> = { kakao: '카카오', google: 'Google' }

/**
 * 구글·카카오로만 가입한 계정에 비밀번호를 붙인다.
 * 그러면 같은 이메일 + 비밀번호로 로그인해도 새 계정이 아니라 이 계정으로 들어온다.
 * (이메일로 먼저 가입한 뒤 같은 이메일의 구글로 로그인하는 반대 경우는 Supabase 가 자동으로 같은 계정에 붙인다)
 */
function PasswordSetupRow({
  email,
  hasPassword,
  disabled,
  onDone,
}: {
  email: string
  hasPassword: boolean
  disabled: boolean
  onDone: (notice: Notice) => void
}) {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [saving, setSaving] = useState(false)
  const [justSet, setDone] = useState(false)
  const done = justSet || hasPassword
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (pw.length < 6) return setError('비밀번호는 6자 이상이어야 해')
    if (pw !== pw2) return setError('비밀번호 두 개가 서로 달라')
    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: pw })
      if (error) throw error
      await supabase.auth.refreshSession().catch(() => undefined) // 로그인 수단 목록을 새로 받아 둔다
      setOpen(false)
      setPw('')
      setPw2('')
      setDone(true)
      onDone({ kind: 'success', text: `비밀번호를 만들었어. 이제 ${email} + 비밀번호로 로그인해도 이 계정이야` })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const input =
    'w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint'

  return (
    <div>
      <div className="flex min-h-[54px] items-center gap-3 px-4 py-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-base">
          ✉️
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">이메일 · 비밀번호</p>
          <p className="truncate text-xs text-ink-sub">
            {email} · {done ? '비밀번호 설정됨' : '비밀번호를 만들면 이메일로도 로그인돼'}
          </p>
        </div>
        {!open && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setOpen(true)
              setError(null)
            }}
            className="squish min-h-[36px] shrink-0 rounded-full bg-primary px-3.5 text-xs font-bold text-white shadow-pop disabled:opacity-50"
          >
            {done ? '비밀번호 바꾸기' : '비밀번호 설정'}
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={save} className="space-y-2 px-4 pb-3">
          <input
            type="password"
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="새 비밀번호 (6자 이상)"
            className={input}
          />
          <input
            type="password"
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            placeholder="비밀번호 한 번 더"
            className={input}
          />
          {error && <p className="text-xs font-bold text-primary-dark">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setPw('')
                setPw2('')
                setError(null)
              }}
              className="squish min-h-[40px] flex-1 rounded-full border border-line bg-surface text-xs font-bold text-ink-sub"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="squish min-h-[40px] flex-1 rounded-full bg-primary text-xs font-bold text-white shadow-pop disabled:opacity-50"
            >
              {saving ? '저장 중…' : '저장'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

/** 로그인 연결: 이메일로 가입한 뒤 구글·카카오 계정을 붙이거나 떼기 (어느 쪽으로 로그인해도 같은 계정) */
function LoginLinkSetting({ userId, hideMergeForm = false }: { userId?: string; hideMergeForm?: boolean }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Notice | null>(null)
  const sessionUser = useSession()?.user
  const accountEmail = sessionUser?.email
  // 비밀번호를 붙여도 identities 에 email 줄이 안 생길 수 있어서, 세션의 로그인 수단 목록도 같이 본다
  const hasPasswordLogin = (sessionUser?.app_metadata?.providers as string[] | undefined)?.includes('email') ?? false
  // 구글·카카오 화면에서 뒤로 돌아오면 "이동 중…" 버튼을 푼다
  const markOAuthStart = useOAuthRelease(() => setBusy((b) => (b?.startsWith('link:') ? null : b)))

  const providersQuery = useQuery({
    queryKey: ['oauthProviders'],
    queryFn: fetchEnabledOAuthProviders,
    staleTime: 10 * 60_000,
    enabled: !isDemo,
  })
  const providers = providersQuery.data ?? []
  const checkingProviders = providersQuery.isPending // 켜진 공급자를 확인하는 동안 '준비 중'으로 깜빡이지 않게
  const identitiesQuery = useQuery({
    queryKey: ['identities', userId],
    queryFn: async (): Promise<UserIdentity[]> => {
      const { data, error } = await supabase.auth.getUserIdentities()
      if (error) throw error
      return data.identities
    },
    enabled: !!userId && !isDemo,
    staleTime: 0, // 다른 탭에서 연결하고 돌아와도 바로 최신 상태로
  })
  const identities = identitiesQuery.data ?? []

  if (isDemo || !userId) return null

  const find = (p: string) => identities.find((i) => i.provider === p)
  const emailIdentity = find('email')
  const canUnlink = identities.length > 1
  // 카카오·구글은 항상 보여 준다. 서버에서 아직 안 켠 공급자는 '준비 중'으로 두고, 켜지면 바로 연결할 수 있다
  const shown = ['kakao', 'google'] as const

  async function link(provider: OAuthProvider) {
    setFeedback(null)
    markOAuthStart()
    setBusy(`link:${provider}`)
    try {
      rememberLinkingProvider(provider) // 이미 다른 계정에 붙어 있어 돌아오면 합치기 제안에 쓴다
      const { error } = await supabase.auth.linkIdentity({
        provider,
        options: { redirectTo: `${appUrl()}profile` },
      })
      if (error) throw error
    } catch (e) {
      setFeedback({ kind: 'error', text: errorMessage(e) })
      setBusy(null)
    }
  }

  async function unlink(identity: UserIdentity) {
    const label = PROVIDER_LABEL[identity.provider as OAuthProvider] ?? identity.provider
    if (!window.confirm(`${label} 연결을 끊을까? 앞으로는 다른 방법으로 로그인해야 해.`)) return
    setFeedback(null)
    setBusy(`unlink:${identity.provider}`)
    try {
      const { error } = await supabase.auth.unlinkIdentity(identity)
      if (error) throw error
      await supabase.auth.refreshSession()
      await qc.invalidateQueries({ queryKey: ['identities', userId] })
      setFeedback({ kind: 'success', text: `${label} 연결을 끊었어` })
    } catch (e) {
      setFeedback({ kind: 'error', text: errorMessage(e) })
    } finally {
      setBusy(null)
    }
  }

  const row = 'flex min-h-[54px] items-center gap-3 px-4 py-3'
  const smallBtn = 'squish min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-bold disabled:opacity-50'

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line/70 px-4 py-3">
        <h2 className="flex items-center gap-1.5 font-serif text-[18px] text-ink">
          <KeyRound size={17} className="text-primary" /> 로그인 연결
        </h2>
        <p className="mt-0.5 text-xs text-ink-sub">구글·카카오를 연결해 두면 그걸로 로그인해도 이 계정으로 들어와</p>
      </div>

      {identitiesQuery.isPending ? (
        <div className="px-4 py-4 text-xs text-ink-muted">연결 상태 확인 중…</div>
      ) : identitiesQuery.isError ? (
        <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-ink-sub">
          연결 상태를 불러오지 못했어
          <button
            type="button"
            onClick={() => void identitiesQuery.refetch()}
            className={`${smallBtn} border border-line bg-surface text-ink-sub`}
          >
            다시 시도
          </button>
        </div>
      ) : (
        <div className="divide-y divide-line/70">
          {emailIdentity && (
            <div className={row}>
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-base"
              >
                ✉️
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">이메일</p>
                <p className="truncate text-xs text-ink-sub">
                  {emailIdentity.identity_data?.email ? `${emailIdentity.identity_data.email as string} · ` : ''}연결됨
                </p>
              </div>
            </div>
          )}
          {!emailIdentity && accountEmail && (
            <PasswordSetupRow
              email={accountEmail}
              hasPassword={hasPasswordLogin}
              disabled={busy !== null}
              onDone={(n) => {
                setFeedback(n)
                void qc.invalidateQueries({ queryKey: ['identities', userId] })
              }}
            />
          )}

          {shown.map((p) => {
            const identity = find(p)
            const email = identity?.identity_data?.email as string | undefined
            return (
              <div key={p} className={row}>
                <span
                  aria-hidden
                  className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${
                    p === 'kakao' ? 'bg-[#FEE500] text-[#191919]' : 'border border-line bg-surface text-[#4285F4]'
                  }`}
                >
                  {p === 'kakao' ? 'K' : 'G'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-ink">{PROVIDER_LABEL[p]}</p>
                  <p className="truncate text-xs text-ink-sub">
                    {identity
                      ? `${email ? `${email} · ` : ''}연결됨`
                      : providers.includes(p)
                        ? '연결 안 됨'
                        : checkingProviders
                          ? '확인 중…'
                          : '준비 중 · 곧 연결할 수 있어'}
                  </p>
                </div>
                {identity ? (
                  <button
                    type="button"
                    disabled={busy !== null || !canUnlink}
                    onClick={() => unlink(identity)}
                    className={`${smallBtn} border border-line bg-surface text-ink-sub`}
                  >
                    {busy === `unlink:${p}` ? '끊는 중…' : '연결 끊기'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null || !providers.includes(p)}
                    onClick={() => link(p)}
                    className={`${smallBtn} ${
                      providers.includes(p)
                        ? 'bg-primary text-white shadow-pop'
                        : 'border border-line bg-paper text-ink-muted'
                    }`}
                  >
                    {busy === `link:${p}`
                      ? '이동 중…'
                      : providers.includes(p)
                        ? '연결하기'
                        : checkingProviders
                          ? '확인 중'
                          : '준비 중'}
                  </button>
                )}
              </div>
            )
          })}

          {!canUnlink && identities.some((i) => i.provider !== 'email') && (
            <p className="px-4 py-2.5 text-[11px] text-ink-muted">로그인 수단이 하나뿐이면 연결을 끊을 수 없어</p>
          )}
          {/* 소셜로만 들어온 계정이면: 원래 이메일 계정으로 합치기 (이메일 계정이면 안 보인다) */}
          {!hideMergeForm && <AccountMergeForm className="mx-3 my-3" />}
        </div>
      )}

      {feedback && (
        <p
          role="status"
          className={`border-t border-line/70 px-4 py-2.5 text-xs font-bold ${
            feedback.kind === 'success' ? 'text-sage' : 'text-primary-dark'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </Card>
  )
}

/** 입맛 싱크로율: 둘 다 후기를 남긴 곳의 별점·또 갈래 의사가 얼마나 비슷한지 */
function TasteSyncSection({ taste }: { taste: ReturnType<typeof computeTasteSync> }) {
  if (taste.percent === null) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-primary-soft bg-primary-tint/30 px-3.5 py-3 text-xs text-ink-sub">
        <p className="font-bold text-ink">💞 입맛 싱크로율</p>
        <p className="mt-0.5">
          둘 다 후기를 남긴 곳이 {TASTE_SYNC_MIN}곳 이상 모이면 열려! (지금 {taste.pairedCount}/{TASTE_SYNC_MIN}곳)
        </p>
      </div>
    )
  }
  const placeRow = (label: string, place: NonNullable<typeof taste.mostAligned>) => (
    <Link
      to={`/places/${place.visit.id}`}
      className="squish flex min-h-[40px] items-center justify-between gap-2 rounded-2xl bg-surface/80 px-3 py-2"
    >
      <span className="shrink-0 text-[11px] font-bold text-ink-sub">{label}</span>
      <span className="min-w-0 truncate text-[13px] font-bold text-ink">{place.visit.placeName}</span>
    </Link>
  )
  return (
    <div className="mt-4 space-y-2 rounded-2xl bg-gradient-to-br from-primary-tint/70 to-lilac-tint/70 p-3.5">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold text-primary-dark">💞 입맛 싱크로율</p>
          <p className="font-serif text-[15px] text-ink">{taste.tier}</p>
        </div>
        <p className="font-serif text-[34px] leading-none text-primary tabular">{taste.percent}%</p>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface ring-1 ring-line">
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary-soft to-primary transition-all duration-700"
          style={{ width: `${taste.percent}%` }}
        />
      </div>
      <p className="text-[11px] text-ink-muted">
        둘 다 후기를 남긴 {taste.pairedCount}곳의 별점 · 또 갈래 의사를 비교했어
      </p>
      {taste.mostAligned && placeRow('💘 제일 잘 맞은 곳', taste.mostAligned)}
      {taste.mostDivergent ? (
        placeRow('🔥 의견이 갈린 곳', taste.mostDivergent)
      ) : (
        <p className="rounded-2xl bg-surface/80 px-3 py-2 text-[12px] font-bold text-ink-sub">
          아직 의견이 갈린 곳이 없어! 완전 소울메이트 💞
        </p>
      )}
    </div>
  )
}

/** 시크릿 후기 켜기/끄기 (기기별) */
function SecretReviewSetting() {
  const on = useSecretReviewEnabled()
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-[18px] text-ink">시크릿 후기 🙈</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-sub">
            내 후기를 남기기 전엔 짝꿍 별점·한 줄을 가려 둬. 서로 영향 안 받고 솔직하게! 이 기기에만 저장돼
          </p>
        </div>
        <ToggleSwitch on={on} label="시크릿 후기" onChange={setSecretReviewEnabled} />
      </div>
    </Card>
  )
}
