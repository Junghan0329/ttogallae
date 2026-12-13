import type { Membership, PartnerId } from '../types'
import { useMembership } from './data'

/**
 * 지금 로그인한 사람의 자리(partner_a / partner_b)와 커플 id.
 * 계정이 각자 따로라서 더 이상 작성자를 바꿀 수 없다.
 * 앱 화면들은 커플 연결이 끝난 뒤에만 그려지므로 membership 이 없으면 기본값을 준다.
 */
export function useCurrentPartner(): { me: PartnerId; membership: Membership | null } {
  const m = useMembership()
  return { me: m?.slot ?? 'partner_a', membership: m ?? null }
}
