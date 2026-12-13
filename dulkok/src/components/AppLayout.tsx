import { CalendarHeart, Home, MapPinned, Plus, UserRound, WifiOff } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { signOut, useSession } from '../hooks/auth'
import { retryActiveQueries, retryMe, useGate, type GateState } from '../hooks/data'
import { hasPendingShare, savePendingShare } from '../lib/sharedText'
import { isDemo } from '../lib/supabase'
import { SharedPlaceAlert } from './SharedPlaceAlert'

const TABS = [
  { to: '/', label: '홈', icon: Home, end: true },
  { to: '/map', label: '지도', icon: MapPinned },
  { to: '/new', label: '기록', icon: Plus, primary: true },
  { to: '/calendar', label: '캘린더', icon: CalendarHeart },
  { to: '/profile', label: '정보', icon: UserRound },
]

/** 로그인·프로필·커플 연결이 끝나야 들어갈 수 있게 */
function gateRedirect(gate: GateState): ReactNode | null {
  if (gate === 'loading')
    return (
      <AppFrame>
        <LoadingNotice />
      </AppFrame>
    )
  if (gate === 'error') return <ErrorNotice />
  if (gate === 'unconfigured') return <SetupNotice />
  if (gate === 'signedOut') return <Navigate to="/login" replace />
  if (gate === 'noProfile' || gate === 'noCouple') return <Navigate to="/onboarding" replace />
  return null
}

/** 로그인 전에 /share 로 공유 텍스트가 들어온 경우 임시 저장해 둔다 */
function usePreserveIncomingShare(gate: GateState) {
  const location = useLocation()
  useEffect(() => {
    if (location.pathname !== '/share') return
    if (gate !== 'signedOut' && gate !== 'noProfile' && gate !== 'noCouple') return
    const sp = new URLSearchParams(location.search)
    const title = sp.get('title') ?? ''
    const text = sp.get('text') ?? ''
    const url = sp.get('url') ?? ''
    if (title || text || url) {
      savePendingShare({ title, text, url })
    }
  }, [gate, location.pathname, location.search])
}

/** 하단 탭이 있는 화면용 프레임 */
export function AppLayout() {
  const gate = useGate()
  const redirect = gateRedirect(gate)
  if (redirect) return redirect
  if (hasPendingShare()) return <Navigate to="/share" replace />
  return (
    <AppFrame>
      <SharedPlaceAlert />
      <main className="flex-1 pb-24">
        <Outlet />
      </main>
      <BottomNav />
    </AppFrame>
  )
}

/** 탭 없는 전체화면(작성 폼·상세)용 프레임. requireCouple=false 면 로그인·온보딩처럼 누구나 */
export function BareLayout({ requireCouple = true }: { requireCouple?: boolean }) {
  const gate = useGate()
  usePreserveIncomingShare(gate)
  if (requireCouple) {
    const redirect = gateRedirect(gate)
    if (redirect) return redirect
  } else if (gate === 'unconfigured') {
    return <SetupNotice />
  }
  return (
    <AppFrame>
      {requireCouple && <SharedPlaceAlert />}
      <Outlet />
    </AppFrame>
  )
}

/** 데스크톱에서도 휴대폰 비율로 보이게 하는 앱 프레임 */
export function AppFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col overflow-x-clip bg-paper shadow-frame">
      {isDemo && (
        // 고정 배지는 헤더 버튼을 가려서, 맨 위 얇은 띠로 둔다 (스크롤하면 사라짐)
        <p className="bg-ink/70 py-0.5 text-center text-[10px] font-bold text-white">미리보기 모드 · 가짜 데이터</p>
      )}
      {children}
    </div>
  )
}

/** .env.local 에 Supabase 키가 없을 때 */
function SetupNotice() {
  return (
    <AppFrame>
      <div className="flex flex-1 flex-col justify-center px-6 text-center">
        <p className="font-serif text-4xl font-bold text-primary">또갈래</p>
        <p className="mt-6 font-bold">서버 연결 설정이 아직 없어 🔌</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-sub">
          <code className="rounded bg-line/60 px-1">dulkok/.env.local</code> 에 <br />
          <code className="rounded bg-line/60 px-1">VITE_SUPABASE_URL</code>,{' '}
          <code className="rounded bg-line/60 px-1">VITE_SUPABASE_ANON_KEY</code> 를 넣고 다시 실행해줘
        </p>
      </div>
    </AppFrame>
  )
}

/** 요청 시간 제한(12초)보다 조금 길게. 이만큼 지나도 확인 중이면 탈출 버튼을 보여준다 */
const SLOW_LOADING_MS = 15_000

/**
 * 불러오는 중 화면 (프레임 없이 내용만).
 * 15초가 지나도 안 끝나면 "연결이 느려" 안내와 [다시 시도]·[새로고침] 버튼을 띄운다.
 * 아직 로그인 확인(세션) 단계면 다시 시도할 요청이 없어서 새로고침만 보여준다
 */
export function LoadingNotice() {
  const session = useSession()
  const [slow, setSlow] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_LOADING_MS)
    return () => clearTimeout(t)
  }, [])
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <span aria-hidden className="text-4xl animate-heartbeat">
        💗
      </span>
      <p className="mt-3 text-sm font-bold text-ink-sub">불러오는 중…</p>
      {slow && (
        <>
          <p className="mt-6 font-bold">연결이 느려서 오래 걸리고 있어 🐢</p>
          <p className="mt-1 text-sm text-ink-sub">인터넷 연결을 확인하고 다시 시도해줘</p>
          {session && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                await retryActiveQueries().catch(() => undefined)
                setBusy(false)
              }}
              className="mt-5 rounded-2xl bg-primary px-6 py-3 text-[15px] font-bold text-white disabled:opacity-50"
            >
              {busy ? '다시 불러오는 중…' : '다시 시도'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={
              session
                ? 'mt-4 text-xs text-ink-muted underline'
                : 'mt-5 rounded-2xl bg-primary px-6 py-3 text-[15px] font-bold text-white'
            }
          >
            새로고침
          </button>
        </>
      )}
    </div>
  )
}

/** 내 정보를 못 받아왔을 때 (오프라인 등) */
export function ErrorNotice() {
  const [busy, setBusy] = useState(false)
  return (
    <AppFrame>
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <WifiOff size={40} className="text-ink-muted" />
        <p className="mt-4 font-bold">연결이 불안정해서 불러오지 못했어</p>
        <p className="mt-1 text-sm text-ink-sub">인터넷 연결을 확인하고 다시 시도해줘</p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await retryMe().catch(() => undefined)
            setBusy(false)
          }}
          className="mt-6 rounded-2xl bg-primary px-6 py-3 text-[15px] font-bold text-white disabled:opacity-50"
        >
          {busy ? '다시 불러오는 중…' : '다시 시도'}
        </button>
        <button
          type="button"
          onClick={() => signOut().catch(() => undefined)}
          className="mt-4 text-xs text-ink-muted underline"
        >
          로그아웃
        </button>
      </div>
    </AppFrame>
  )
}

function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[430px] rounded-t-3xl border-t border-line bg-surface/95 pb-safe shadow-[0_-6px_20px_rgba(236,78,125,0.08)] backdrop-blur">
      <ul className="grid h-16 grid-cols-5">
        {TABS.map(({ to, label, icon: Icon, end, primary }) => (
          <li key={to} className="grid place-items-center">
            {primary ? (
              <NavLink
                to={to}
                aria-label="새 기록 남기기"
                className="squish relative grid size-14 -translate-y-4 place-items-center rounded-full bg-gradient-to-br from-primary-soft to-primary text-white shadow-pop ring-4 ring-surface"
              >
                <Icon size={26} strokeWidth={2.8} />
              </NavLink>
            ) : (
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `squish relative flex flex-col items-center gap-0.5 pb-1 text-[11px] font-bold ${isActive ? 'text-primary' : 'text-ink-muted'}`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={22} strokeWidth={isActive ? 2.5 : 2} />
                    {label}
                    {isActive && <span className="absolute -bottom-1.5 text-[8px] leading-none">💗</span>}
                  </>
                )}
              </NavLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
