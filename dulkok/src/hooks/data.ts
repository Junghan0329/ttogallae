import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { withGa } from '../lib/format'
import { qk, queryClient } from '../lib/queryClient'
import { isDemo, isSupabaseConfigured, supabase } from '../lib/supabase'
import { coupleRepository, profileRepository } from '../repositories/coupleRepository'
import { sharedPlaceRepository, type SharedPlaceListResult } from '../repositories/sharedPlaceRepository'
import { signPhotoById, signPhotoPaths, visitRepository } from '../repositories/visitRepository'
import { showLocalNotification } from '../lib/notifications'
import type { CoupleProfile, Membership, PartnerId, PlaceVisit, Profile, SharedPlace } from '../types'
import { useSession } from './auth'

/** 짝꿍이 새 장소를 실시간으로 공유했을 때 앱 내 상단 알림 배너에 전달하는 페이로드 */
export interface IncomingSharedAlert {
  id: string
  placeName: string
  note: string
  reservationUrl?: string
  mapUrl?: string
  senderSlot: PartnerId
}

const incomingAlertListeners = new Set<(alert: IncomingSharedAlert) => void>()

export function subscribeIncomingSharedAlert(cb: (alert: IncomingSharedAlert) => void): () => void {
  incomingAlertListeners.add(cb)
  return () => {
    incomingAlertListeners.delete(cb)
  }
}

function emitIncomingSharedAlert(alert: IncomingSharedAlert) {
  for (const cb of incomingAlertListeners) cb(alert)
}

// 모든 훅은 로딩 중엔 undefined, 없으면 null 을 돌려준다.
// 짝꿍이 바꾼 내용은 RealtimeSync 가 쿼리를 새로 고쳐서 자동으로 반영된다.

export interface Me {
  userId: string
  email?: string
  suggestedName?: string
  profile: Profile | null
  membership: Membership | null
}

function extractSuggestedName(meta: Record<string, unknown> | undefined): string | undefined {
  if (!meta) return undefined
  for (const key of ['name', 'full_name', 'preferred_username', 'nickname']) {
    const val = meta[key]
    if (typeof val === 'string' && val.trim()) {
      return Array.from(val.trim()).slice(0, 10).join('') // 이모지가 반으로 잘리지 않게 글자 단위로
    }
  }
  return undefined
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
      return {
        userId: userId!,
        email: session?.user.email,
        suggestedName: extractSuggestedName(session?.user.user_metadata as Record<string, unknown> | undefined),
        profile,
        membership,
      }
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

/** 내 정보를 못 받아왔을 때 다시 시도. 매달린 요청이 있으면 그걸 재사용하지 않게 먼저 끊는다 */
export async function retryMe() {
  await queryClient.cancelQueries({ queryKey: ['me'] })
  return queryClient.refetchQueries({ queryKey: ['me'] })
}

/** 오래 걸리는 화면에서 다시 시도: 지금 화면이 기다리는 요청을 전부 끊고 새로 받는다 */
export async function retryActiveQueries() {
  await queryClient.cancelQueries({ type: 'active' })
  return queryClient.refetchQueries({ type: 'active' })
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

/** 가기 전 공유·예약함 목록 (undefined = 로딩 중) */
export function useSharedPlacesQuery() {
  const m = useMembership()
  const q = useQuery({
    queryKey: qk.sharedPlaces(m?.coupleId),
    enabled: !!m,
    queryFn: () => sharedPlaceRepository.list(m!.coupleId),
  })
  return { m, q }
}

export function useSharedPlaces(): SharedPlace[] | undefined {
  const { m, q } = useSharedPlacesQuery()
  if (m === null) return []
  return q.data?.items
}

export function useSharedPlace(id: string | undefined): SharedPlace | null | undefined {
  const items = useSharedPlaces()
  if (!id) return null
  if (items === undefined) return undefined
  return items.find((item) => item.id === id) ?? null
}

/** 짝꿍이 보낸 뒤 아직 확인하지 않은 공유 장소 목록 (1순위 앱 내 알림용) */
export function useUnreadSharedPlaces(): SharedPlace[] {
  const items = useSharedPlaces()
  const m = useMembership()
  if (!items || !m) return []
  return items.filter((item) => item.status === 'saved' && item.createdBySlot !== m.slot && !item.seenByPartnerAt)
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
  const mySlot = me?.membership?.slot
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
      const invShared = () => queryClient.invalidateQueries({ queryKey: qk.sharedPlaces(coupleId) })
      const byCouple = `couple_id=eq.${coupleId}`
      // INSERT/UPDATE 는 RLS 에 더해 우리 커플 필터까지 걸어서 받는다
      for (const table of ['visits', 'reviews', 'photos']) {
        on(table, 'INSERT', byCouple, invVisits)
        on(table, 'UPDATE', byCouple, invVisits)
      }
      on('shared_places', 'INSERT', byCouple, ({ new: row }) => {
        invShared()
        const senderSlot = row.created_by_slot as PartnerId | undefined
        if (senderSlot && mySlot && senderSlot !== mySlot) {
          const placeName = String(row.place_name ?? '새 장소')
          const note = String(row.note ?? '')
          const reservationUrl = typeof row.reservation_url === 'string' ? row.reservation_url : undefined
          const mapUrl = typeof row.map_url === 'string' ? row.map_url : undefined
          emitIncomingSharedAlert({
            id: String(row.id ?? ''),
            placeName,
            note,
            reservationUrl,
            mapUrl,
            senderSlot,
          })
          const couple = queryClient.getQueryData<CoupleProfile>(qk.couple(coupleId))
          const senderName = couple?.partners[senderSlot]?.name ?? '짝꿍'
          const body = note ? `${placeName} — ${note}` : `${placeName} 확인해봐!`
          // tag 를 Web Push(send-push)와 같은 shared-<id> 로 맞춰서 알림이 두 번 쌓이지 않게
          void showLocalNotification(
            `💌 ${withGa(senderName)} 장소를 공유했어!`,
            body,
            reservationUrl ?? './shared',
            `shared-${String(row.id ?? '')}`,
          )
        }
      })
      on('shared_places', 'UPDATE', byCouple, invShared)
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
      const cachedShared = () => queryClient.getQueryData<SharedPlaceListResult>(qk.sharedPlaces(coupleId))?.items ?? []
      on('visits', 'DELETE', undefined, ({ old }) => {
        if (cached().some((v) => v.id === old.id)) invVisits()
      })
      on('reviews', 'DELETE', undefined, ({ old }) => {
        if (cached().some((v) => v.id === old.visit_id)) invVisits()
      })
      on('photos', 'DELETE', undefined, ({ old }) => {
        if (cached().some((v) => v.photoIds.includes(old.id as string))) invVisits()
      })
      on('shared_places', 'DELETE', undefined, ({ old }) => {
        if (cachedShared().some((s) => s.id === old.id)) invShared()
      })
    }
    channel.subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [coupleId, mySlot, userId])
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
  // 'paused' = 오프라인이라 요청을 아예 안 보내고 기다리는 중. 그냥 두면 '확인 중'에서 영원히 안 끝난다
  if (!me && (q.isError || q.fetchStatus === 'paused')) return 'error'
  if (!me) return 'loading'
  if (!me.profile) return 'noProfile'
  if (!me.membership) return 'noCouple'
  return 'ready'
}
