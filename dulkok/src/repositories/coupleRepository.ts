import { errorMessage, supabase } from '../lib/supabase'
import type { CoupleProfile, Membership, Partner, PartnerId, Profile } from '../types'

const PLACEHOLDER: Record<PartnerId, Omit<Partner, 'id'>> = {
  partner_a: { name: '짝꿍', avatarEmoji: '💌' },
  partner_b: { name: '짝꿍', avatarEmoji: '💌' },
}

function fail(e: unknown): never {
  throw new Error(errorMessage(e))
}

export const profileRepository = {
  async getMine(userId: string): Promise<Profile | null> {
    const { data, error } = await supabase.from('profiles').select('id, name, avatar_emoji').eq('id', userId).maybeSingle()
    if (error) fail(error)
    return data ? { id: data.id, name: data.name, avatarEmoji: data.avatar_emoji } : null
  },

  async saveMine(userId: string, p: { name: string; avatarEmoji: string }): Promise<void> {
    const { error } = await supabase
      .from('profiles')
      .upsert({ id: userId, name: p.name.trim(), avatar_emoji: p.avatarEmoji })
    if (error) fail(error)
  },
}

export const coupleRepository = {
  async getMembership(userId: string): Promise<Membership | null> {
    const { data, error } = await supabase
      .from('couple_members')
      .select('couple_id, slot')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) fail(error)
    return data ? { coupleId: data.couple_id, slot: data.slot as PartnerId } : null
  },

  /** 커플 정보 + 두 사람 프로필 */
  async get(coupleId: string): Promise<CoupleProfile | null> {
    const { data: c, error } = await supabase
      .from('couples')
      .select('id, anniversary_date, invite_code, invite_expires_at, created_at, updated_at')
      .eq('id', coupleId)
      .maybeSingle()
    if (error) fail(error)
    if (!c) return null
    const { data: members, error: mErr } = await supabase
      .from('couple_members')
      .select('user_id, slot')
      .eq('couple_id', coupleId)
    if (mErr) fail(mErr)
    const ids = (members ?? []).map((m) => m.user_id)
    const { data: profiles, error: pErr } = ids.length
      ? await supabase.from('profiles').select('id, name, avatar_emoji').in('id', ids)
      : { data: [], error: null }
    if (pErr) fail(pErr)

    const partners = {} as Record<PartnerId, Partner>
    const joined = { partner_a: false, partner_b: false } as Record<PartnerId, boolean>
    for (const pid of ['partner_a', 'partner_b'] as PartnerId[]) {
      const m = members?.find((x) => x.slot === pid)
      const p = m && profiles?.find((x) => x.id === m.user_id)
      partners[pid] = p ? { id: pid, name: p.name, avatarEmoji: p.avatar_emoji } : { id: pid, ...PLACEHOLDER[pid] }
      joined[pid] = !!m
    }
    return {
      id: c.id,
      anniversaryDate: c.anniversary_date,
      inviteCode: c.invite_code,
      inviteExpiresAt: c.invite_expires_at,
      partners,
      joined,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }
  },

  /** 새 기록장 만들기 → 초대 코드 */
  async create(anniversaryDate: string): Promise<{ coupleId: string; inviteCode: string }> {
    const { data, error } = await supabase.rpc('create_couple', { anniversary: anniversaryDate })
    if (error) fail(error)
    const row = Array.isArray(data) ? data[0] : data
    return { coupleId: row.couple_id, inviteCode: row.invite_code }
  },

  /** 초대 코드로 들어가기 */
  async join(code: string): Promise<string> {
    const { data, error } = await supabase.rpc('join_couple', { code })
    if (error) fail(error)
    // 틀린 코드·만료된 코드는 서버가 실패 횟수를 기록하고 null 을 돌려준다
    if (!data) throw new Error('코드가 맞지 않거나 기한(7일)이 지났어. 짝꿍한테 코드를 다시 확인해줘')
    return data as string
  },

  /** 짝꿍이 들어오기 전, 초대 코드 새로 받기 (7일 유효) */
  async regenerateInvite(): Promise<{ inviteCode: string; inviteExpiresAt: string }> {
    const { data, error } = await supabase.rpc('regenerate_invite')
    if (error) fail(error)
    const row = Array.isArray(data) ? data[0] : data
    return { inviteCode: row.invite_code, inviteExpiresAt: row.invite_expires_at }
  },

  async updateAnniversary(coupleId: string, anniversaryDate: string): Promise<void> {
    const { error } = await supabase.from('couples').update({ anniversary_date: anniversaryDate }).eq('id', coupleId)
    if (error) fail(error)
  },
}
