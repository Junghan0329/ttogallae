import { ExternalLink, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { subscribeIncomingSharedAlert, useCouple, type IncomingSharedAlert } from '../hooks/data'
import { withGa } from '../lib/format'
import { describeLink } from '../lib/links'

/** 짝꿍이 새 장소를 실시간으로 공유했을 때 화면 맨 위에 뜨는 알림 카드 (1순위 앱 내 알림) */
export function SharedPlaceAlert() {
  const couple = useCouple()
  const [alert, setAlert] = useState<IncomingSharedAlert | null>(null)

  useEffect(() => {
    let timer: number | undefined
    const unsub = subscribeIncomingSharedAlert((incoming) => {
      setAlert(incoming)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setAlert(null), 10_000)
    })
    return () => {
      window.clearTimeout(timer)
      unsub()
    }
  }, [])

  if (!alert || !couple) return null
  const sender = couple.partners[alert.senderSlot]
  const resInfo = alert.reservationUrl ? describeLink(alert.reservationUrl) : null

  return (
    <div
      role="status"
      className="animate-pop-in fixed inset-x-0 top-3 z-50 mx-auto w-full max-w-[430px] px-3"
    >
      <div className="rounded-3xl border-2 border-primary-soft bg-surface p-3.5 shadow-pop">
        <div className="flex items-start gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-tint text-xl">
            {sender.avatarEmoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-primary-dark">
              💌 {withGa(sender.name)} 가고 싶은 곳을 보냈어!
            </p>
            <p className="truncate font-serif text-[17px] leading-snug text-ink">{alert.placeName}</p>
            {alert.note && (
              <p className="mt-1 line-clamp-2 rounded-2xl bg-amber-tint/85 px-2.5 py-1 text-xs font-bold text-amber-dark">
                💬 {alert.note}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setAlert(null)}
            className="grid size-7 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-primary-tint/50 hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-2.5 flex gap-2">
          {alert.reservationUrl && (
            <a
              href={alert.reservationUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setAlert(null)}
              className="squish flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full bg-gradient-to-r from-primary-soft to-primary px-3 text-xs font-bold text-white shadow-card"
            >
              <span>{resInfo?.emoji ?? '📅'}</span>
              예약 바로가기
              <ExternalLink size={12} />
            </a>
          )}
          <Link
            to="/shared"
            onClick={() => setAlert(null)}
            className={`squish flex min-h-9 items-center justify-center rounded-full px-3.5 text-xs font-bold ${
              alert.reservationUrl
                ? 'border border-line bg-paper text-ink'
                : 'flex-1 bg-primary text-white shadow-card'
            }`}
          >
            공유함 보기
          </Link>
        </div>
      </div>
    </div>
  )
}
