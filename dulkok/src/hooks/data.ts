import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { qk, queryClient } from '../lib/queryClient'
import { isDemo, isSupabaseConfigured, supabase } from '../lib/supabase'
import { coupleRepository, profileRepository } from '../repositories/coupleRepository'
import { signPhotoById, signPhotoPaths, visitRepository } from '../repositories/visitRepository'
import type { CoupleProfile, Membership, PlaceVisit, Profile } from '../types'
import { useSession } from './auth'

// 모든 훅은 로딩 중엔 undefined, 없으면 null 을 돌려준다.
// 짝꿍이 바꾼 내용은 RealtimeSync 가 쿼리를 새로 고쳐서 자동으로 반영된다.

export interface Me {
  userId: string
  email?: string
  profile: Profile | null
  membership: Membership | null
}

function useMeQuery() {
  const session = useSession()
  const userId = session?.user.id
  const q = useQuery({
    queryKey: qk.me(userId),
    enabled: !!userId,
    queryFn: async (): Promise<Me> => {
      const [profile, membership] = await Promise.all([
        profileRepository.getMine(userId!),
        coupleRepository.getMembership(userId!),
      ])
      return { userId: userId!, email: session?.user.email, profile, membership }
    },
  })
  return { session, q }
}

/** 로그인한 나: 프로필과 커플 연결 상태 */
export function useMe(): Me | null | undefined {
  const { session, q } = useMeQuery()
  if (session === undefined) return undefined
  if (session === null) return null
  return q.data
}

/** 내 정보를 못 받아왔을 때 다시 시도 */
export function retryMe() {
  return queryClient.refetchQueries({ queryKey: ['me'] })
}

export function useMembership(): Membership | null | undefined {
  const me = useMe()
  return me === undefined ? undefined : (me?.membership ?? null)
}

export function useCouple(): CoupleProfile | null | undefined {
  const m = useMembership()
  const q = useQuery({
    queryKey: qk.couple(m?.coupleId),
    enabled: !!m,
    queryFn: () => coupleRepository.get(m!.coupleId),
  })
  if (m === undefined) return undefined
  if (m === null) return null
  return q.data
}

/**
 * 기록 목록. 받아오면서 사진 서명 URL 도 한 번에 만들어 캐시에 넣어둔다.
 * 서명 URL 은 1시간 유효라 50분마다 목록째 다시 받아 한 번에 갱신한다 (사진마다 따로 요청하지 않게).
 */
export function useVisits(): PlaceVisit[] | undefined {
  const m = useMembership()
  const q = useQuery({
    queryKey: qk.visits(m?.coupleId),
    enabled: !!m,
    refetchInterval: 50 * 60_000,
    queryFn: async () => {
      const { visits, photoPaths } = await visitRepository.list(m!.coupleId)
      const ids = Object.keys(photoPaths)
      // 일괄 서명이 실패해도 기록 목록은 보여준다. 그때만 사진별로 따로 서명받는다 (빈 화면보다 낫다)
      const signed = await signPhotoPaths(ids.map((id) => photoPaths[id])).catch(() => ({}) as Record<string, string>)
      for (const id of ids) {
        const url = signed[photoPaths[id]]
        if (url) queryClient.setQueryData(qk.photoUrl(id), url)
      }
      return visits
    },
  })
  if (m === null) return []
  return q.data
}

export function useVisit(id: string | undefined): PlaceVisit | null | undefined {
  const visits = useVisits()
  if (!id) return null
  if (visits === undefined) return undefined
  return visits.find((v) => v.id === id) ?? null
}

/** 사진 id → 표시용 URL (서명 URL은 1시간 유효. 보통은 useVisits 가 채워주고, 없을 때만 따로 받는다) */
export function usePhotoUrl(photoId: string | undefined): string | undefined {
  const q = useQuery({
    queryKey: qk.photoUrl(photoId),
    enabled: !!photoId,
    staleTime: 50 * 60_000,
    gcTime: 55 * 60_000,
    queryFn: async () => {
      const url = await signPhotoById(photoId!)
      // 빈 값을 50분 동안 캐시하지 않도록 오류로 처리
      if (!url) throw new Error('사진을 찾을 수 없어')
      return url
    },
  })
  return q.data
}

/** <img onError> 용: 서명 URL 이 만료됐으면 새로 받는다 */
export function refreshPhotoUrl(photoId: string) {
  return queryClient.invalidateQueries({ queryKey: qk.photoUrl(photoId) })
}

/** Blob → object URL (언마운트 시 해제) */
export function useBlobUrl(blob: Blob | undefined | null): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => {
      URL.revokeObjectURL(u)
      setUrl(undefined)
    }
  }, [blob])
  return url
}

/** 짝꿍이 쓴 기록·후기·사진·프로필 변경을 실시간으로 받아 화면을 새로 고친다 */
export function RealtimeSync() {
  const me = useMe()
  const coupleId = me?.membership?.coupleId
  const userId = me?.userId
  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return
    const invalidateMe = () => queryClient.invalidateQueries({ queryKey: qk.me(userId) })
    const channel = supabase.channel(`ttogallae-${coupleId ?? userId}`)
    type Change = { new: Record<string, unknown>; old: Record<string, unknown> }
    const on = (table: string, event: 'INSERT' | 'UPDATE' | 'DELETE', filter: string | undefined, cb: (p: Change) => void) =>
      channel.on('postgres_changes', { event, schema: 'public', table, ...(filter ? { filter } : {}) }, cb as never)

    // 다른 기기에서 내가 커플을 만들거나 들어갔을 때
    on('couple_members', 'INSERT', `user_id=eq.${userId}`, invalidateMe)

    if (coupleId) {
      const invCouple = () => queryClient.invalidateQueries({ queryKey: qk.couple(coupleId) })
      const invVisits = () => queryClient.invalidateQueries({ queryKey: qk.visits(coupleId) })
      const byCouple = `couple_id=eq.${coupleId}`
      // INSERT/UPDATE 는 RLS 에 더해 우리 커플 필터까지 걸어서 받는다
      for (const table of ['visits', 'reviews', 'photos']) {
        on(table, 'INSERT', byCouple, invVisits)
        on(table, 'UPDATE', byCouple, invVisits)
      }
      on('couple_members', 'INSERT', byCouple, invCouple)
      on('couples', 'UPDATE', `id=eq.${coupleId}`, invCouple)
      // profiles 는 RLS 로 나·짝꿍 행만 온다
      on('profiles', 'UPDATE', undefined, () => {
        invalidateMe()
        invCouple()
      })

      // DELETE 는 Supabase 가 필터·RLS 를 적용하지 못하고 기본키만 보낸다.
      // 그래서 받은 id 가 우리 캐시에 있을 때만 새로 고친다 (남의 삭제로 재조회가 일어나지 않게)
      const cached = () => queryClient.getQueryData<PlaceVisit[]>(qk.visits(coupleId)) ?? []
      on('visits', 'DELETE', undefined, ({ old }) => {
        if (cached().some((v) => v.id === old.id)) invVisits()
      })
      on('reviews', 'DELETE', undefined, ({ old }) => {
        if (cached().some((v) => v.id === old.visit_id)) invVisits()
      })
      on('photos', 'DELETE', undefined, ({ old }) => {
        if (cached().some((v) => v.photoIds.includes(old.id as string))) invVisits()
      })
    }
    channel.subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [coupleId, userId])
  return null
}

export type GateState = 'loading' | 'error' | 'unconfigured' | 'signedOut' | 'noProfile' | 'noCouple' | 'ready'

/** 지금 어떤 화면을 보여줘야 하는지 */
export function useGate(): GateState {
  const { session, q } = useMeQuery()
  const me = q.data
  if (!isSupabaseConfigured && !isDemo) return 'unconfigured'
  if (session === undefined) return 'loading'
  if (session === null) return 'signedOut'
  if (!me && q.isError) return 'error'
  if (!me) return 'loading'
  if (!me.profile) return 'noProfile'
  if (!me.membership) return 'noCouple'
  return 'ready'
}
