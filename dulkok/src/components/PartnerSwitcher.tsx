import { Link } from 'react-router'
import { useCouple } from '../hooks/data'
import { useCurrentPartner } from '../hooks/currentPartner'
import { PARTNER_THEME } from '../lib/constants'

/** 헤더 오른쪽 "나" 표시. 각자 계정이라 전환은 없고 누르면 우리 탭으로 간다 */
export function PartnerSwitcher() {
  const couple = useCouple()
  const { me } = useCurrentPartner()
  if (!couple) return null
  const p = couple.partners[me]
  const theme = PARTNER_THEME[me]
  return (
    <Link
      to="/profile"
      title="내 프로필"
      className={`flex items-center gap-1.5 rounded-full border-2 ${theme.border} ${theme.tint} py-1 pr-3 pl-1.5 text-[13px] font-bold ${theme.text}`}
    >
      <span className="text-base leading-none">{p.avatarEmoji}</span>
      <span className="max-w-16 truncate">{p.name}</span>
    </Link>
  )
}
