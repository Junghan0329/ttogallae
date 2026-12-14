import { Copy, ExternalLink, Phone, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { describeLink, displayUrl, findReservationLink } from '../lib/links'
import { usePreferredMapApp } from '../hooks/mapApp'
import { MAP_APPS, orderedMapApps, placeUrl } from '../lib/mapApps'
import { copyText, telHref } from '../lib/share'
import type { PlaceVisit } from '../types'
import { Card } from './ui'

/** 상세 화면의 장소 정보: 예약하기 · 주소 · 전화 · 링크 · 예약 팁 · 지도 */
export function PlaceInfoCard({ visit }: { visit: PlaceVisit }) {
  const [toast, setToast] = useState<string | null>(null)
  const links = visit.links ?? []
  const reservation = findReservationLink(links)
  const others = links.filter((l) => l !== reservation)
  const mapApp = usePreferredMapApp()
  const hasInfo = !!(visit.address || visit.phone || links.length || visit.infoNote)

  async function copy(text: string, what: string) {
    const ok = await copyText(text)
    setToast(ok ? `${what} 복사했어` : '복사하지 못했어')
    window.setTimeout(() => setToast(null), 1800)
  }

  return (
    <Card className="relative p-4">
      <h3 className="mb-3 font-serif text-[18px] text-ink">🏠 장소 정보</h3>

      {reservation && (
        <a
          href={reservation.url}
          target="_blank"
          rel="noreferrer"
          className="squish mb-3 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-primary-soft to-primary px-4 py-3 text-white shadow-pop"
        >
          <span className="text-xl">{describeLink(reservation.url).emoji}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">예약하기</span>
            <span className="block truncate text-xs opacity-85">
              {reservation.label || describeLink(reservation.url).label} · {displayUrl(reservation.url)}
            </span>
          </span>
          <ExternalLink size={18} />
        </a>
      )}

      <ul className="divide-y divide-line">
        {visit.address && (
          <InfoRow icon="🏠" text={visit.address}>
            <IconButton label="주소 복사" onClick={() => copy(visit.address!, '주소')}>
              <Copy size={16} />
            </IconButton>
          </InfoRow>
        )}
        {visit.phone && (
          <InfoRow icon="☎️" text={visit.phone}>
            <a
              href={telHref(visit.phone)}
              aria-label="전화 걸기"
              className="grid size-9 place-items-center rounded-full text-ink-sub hover:bg-line/50"
            >
              <Phone size={16} />
            </a>
          </InfoRow>
        )}
        {others.map((l, i) => {
          const info = describeLink(l.url)
          return (
            <li key={`${l.url}-${i}`}>
              <a href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-2.5">
                <span className="w-6 shrink-0 text-center text-lg">{info.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{l.label || info.label}</span>
                  <span className="block truncate text-xs text-ink-muted">{displayUrl(l.url)}</span>
                </span>
                <ExternalLink size={15} className="shrink-0 text-ink-muted" />
              </a>
            </li>
          )
        })}
        {visit.infoNote && (
          <li className="flex gap-3 py-2.5">
            <span className="w-6 shrink-0 text-center text-lg">💡</span>
            <p className="min-w-0 flex-1 text-sm leading-relaxed whitespace-pre-line text-ink">{visit.infoNote}</p>
          </li>
        )}
      </ul>

      {!hasInfo && (
        <Link
          to={`/places/${visit.id}/edit`}
          className="mb-1 flex items-center justify-center gap-1.5 squish rounded-2xl border border-dashed border-primary-soft py-3 text-[13px] font-medium text-ink-sub"
        >
          <Plus size={15} /> 예약 링크·주소 추가하기
        </Link>
      )}

      {/* 정보 탭에서 고른 지도 앱이 앞에 온다 */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {orderedMapApps(mapApp).map((app) => (
          <a
            key={app}
            href={placeUrl(app, visit)}
            target="_blank"
            rel="noreferrer"
            className={`squish flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-bold ${MAP_APPS[app].className}`}
          >
            {MAP_APPS[app].emoji} {MAP_APPS[app].label}
          </a>
        ))}
      </div>

      {toast && (
        <div className="animate-pop-in absolute inset-x-0 -bottom-3 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-paper shadow-card">
          {toast}
        </div>
      )}
    </Card>
  )
}

function InfoRow({ icon, text, children }: { icon: string; text: string; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="w-6 shrink-0 text-center text-lg">{icon}</span>
      <p className="min-w-0 flex-1 text-sm">{text}</p>
      {children}
    </li>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-9 shrink-0 place-items-center rounded-full text-ink-sub hover:bg-line/50"
    >
      {children}
    </button>
  )
}
