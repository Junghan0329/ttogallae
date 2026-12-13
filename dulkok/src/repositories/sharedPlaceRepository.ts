import { normalizeUrl } from '../lib/links'
import { triggerRemotePush } from '../lib/notifications'
import { qk, queryClient } from '../lib/queryClient'
import { errorMessage, isDemo, supabase } from '../lib/supabase'
import type { Membership, PartnerId, SharedPlace, SharedPlaceSource, SharedPlaceStatus } from '../types'

export interface SharedPlaceInput {
  placeName: string
  region?: string
  address?: string
  mapUrl?: string
  reservationUrl?: string
  note?: string
  openAt?: string | null
  source?: SharedPlaceSource
}

interface SharedPlaceRow {
  id: string
  couple_id: string
  place_name: string
  region: string
  address: string | null
  map_url: string | null
  reservation_url: string | null
  note: string
  open_at: string | null
  source: SharedPlaceSource
  created_by_slot: PartnerId
  seen_by_partner_at: string | null
  status: SharedPlaceStatus
  converted_visit_id: string | null
  created_at: string
  updated_at: string
}

const SELECT_COLS =
  'id, couple_id, place_name, region, address, map_url, reservation_url, note, open_at, source, created_by_slot, seen_by_partner_at, status, converted_visit_id, created_at, updated_at'

function toSharedPlace(r: SharedPlaceRow): SharedPlace {
  return {
    id: r.id,
    coupleId: r.couple_id,
    placeName: r.place_name,
    region: r.region ?? '',
    address: r.address ?? undefined,
    mapUrl: r.map_url ?? undefined,
    reservationUrl: r.reservation_url ?? undefined,
    note: r.note ?? '',
    openAt: r.open_at ?? undefined,
    source: r.source ?? 'manual',
    createdBySlot: r.created_by_slot,
    seenByPartnerAt: r.seen_by_partner_at,
    status: r.status ?? 'saved',
    convertedVisitId: r.converted_visit_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

export function isMissingSharedTableError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null
  if (!e) return false
  // 테이블이 아예 없을 때만. 권한·제약 위반 메시지에도 테이블 이름이 들어가니 메시지로는 판정하지 않는다
  return e.code === '42P01' || e.code === 'PGRST205'
}

function cleanUrl(raw?: string): string | null {
  if (!raw?.trim()) return null
  return normalizeUrl(raw) ?? null
}

function invalidate(coupleId: string) {
  return queryClient.invalidateQueries({ queryKey: qk.sharedPlaces(coupleId) })
}

function fail(e: unknown): never {
  if (isMissingSharedTableError(e)) {
    throw new Error('공유함 테이블이 아직 Supabase에 적용되지 않았어. schema.sql을 한 번 실행해줘')
  }
  throw new Error(errorMessage(e))
}

export interface SharedPlaceListResult {
  items: SharedPlace[]
  schemaMissing?: boolean
}

export const sharedPlaceRepository = {
  async list(coupleId: string): Promise<SharedPlaceListResult> {
    const { data, error } = await supabase
      .from('shared_places')
      .select(SELECT_COLS)
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false })
    if (error) {
      if (isMissingSharedTableError(error)) {
        return { items: [], schemaMissing: true }
      }
      fail(error)
    }
    return { items: ((data ?? []) as SharedPlaceRow[]).map(toSharedPlace) }
  },

  async create(input: SharedPlaceInput, membership: Membership): Promise<SharedPlace> {
    if (isDemo) {
      const now = new Date().toISOString()
      const created: SharedPlace = {
        id: `demo-sp-${Date.now()}`,
        coupleId: membership.coupleId,
        placeName: input.placeName.trim().slice(0, 60),
        region: (input.region ?? '').trim().slice(0, 30),
        address: input.address?.trim().slice(0, 120) || undefined,
        mapUrl: cleanUrl(input.mapUrl) ?? undefined,
        reservationUrl: cleanUrl(input.reservationUrl) ?? undefined,
        note: (input.note ?? '').trim().slice(0, 200),
        openAt: input.openAt || undefined,
        source: input.source ?? 'manual',
        createdBySlot: membership.slot,
        seenByPartnerAt: null,
        status: 'saved',
        convertedVisitId: null,
        createdAt: now,
        updatedAt: now,
      }
      queryClient.setQueryData<SharedPlaceListResult>(qk.sharedPlaces(membership.coupleId), (prev) => ({
        items: [created, ...(prev?.items ?? [])],
      }))
      return created
    }

    const row = {
      couple_id: membership.coupleId,
      place_name: input.placeName.trim().slice(0, 60),
      region: (input.region ?? '').trim().slice(0, 30),
      address: input.address?.trim().slice(0, 120) || null,
      map_url: cleanUrl(input.mapUrl),
      reservation_url: cleanUrl(input.reservationUrl),
      note: (input.note ?? '').trim().slice(0, 200),
      open_at: input.openAt || null,
      source: input.source ?? 'manual',
      created_by_slot: membership.slot,
      status: 'saved' as const,
    }
    const { data, error } = await supabase.from('shared_places').insert(row).select(SELECT_COLS).single()
    if (error) fail(error)
    const created = toSharedPlace(data as SharedPlaceRow)
    await invalidate(membership.coupleId)
    // 3순위 Web Push(선택)가 설정된 경우 짝꿍 기기로 푸시 발송 시도
    triggerRemotePush(created.id)
    return created
  },

  async update(id: string, input: Partial<SharedPlaceInput>, coupleId: string): Promise<void> {
    if (isDemo) {
      queryClient.setQueryData<SharedPlaceListResult>(qk.sharedPlaces(coupleId), (prev) => ({
        items: (prev?.items ?? []).map((item) =>
          item.id === id
            ? {
                ...item,
                ...(input.placeName !== undefined ? { placeName: input.placeName.trim().slice(0, 60) } : {}),
                ...(input.region !== undefined ? { region: input.region.trim().slice(0, 30) } : {}),
                ...(input.address !== undefined ? { address: input.address.trim().slice(0, 120) || undefined } : {}),
                ...(input.mapUrl !== undefined ? { mapUrl: cleanUrl(input.mapUrl) ?? undefined } : {}),
                ...(input.reservationUrl !== undefined
                  ? { reservationUrl: cleanUrl(input.reservationUrl) ?? undefined }
                  : {}),
                ...(input.note !== undefined ? { note: input.note.trim().slice(0, 200) } : {}),
                ...(input.openAt !== undefined ? { openAt: input.openAt || undefined } : {}),
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      }))
      return
    }

    const patch: Record<string, unknown> = {}
    if (input.placeName !== undefined) patch.place_name = input.placeName.trim().slice(0, 60)
    if (input.region !== undefined) patch.region = input.region.trim().slice(0, 30)
    if (input.address !== undefined) patch.address = input.address.trim().slice(0, 120) || null
    if (input.mapUrl !== undefined) patch.map_url = cleanUrl(input.mapUrl)
    if (input.reservationUrl !== undefined) patch.reservation_url = cleanUrl(input.reservationUrl)
    if (input.note !== undefined) patch.note = input.note.trim().slice(0, 200)
    if (input.openAt !== undefined) patch.open_at = input.openAt || null

    const { error } = await supabase.from('shared_places').update(patch).eq('id', id).eq('couple_id', coupleId)
    if (error) fail(error)
    await invalidate(coupleId)
  },

  async markSeen(ids: string[], coupleId: string): Promise<void> {
    if (ids.length === 0) return
    const now = new Date().toISOString()
    if (isDemo) {
      queryClient.setQueryData<SharedPlaceListResult>(qk.sharedPlaces(coupleId), (prev) => ({
        items: (prev?.items ?? []).map((item) => (ids.includes(item.id) ? { ...item, seenByPartnerAt: now } : item)),
      }))
      return
    }
    const { error } = await supabase
      .from('shared_places')
      .update({ seen_by_partner_at: now })
      .in('id', ids)
      .eq('couple_id', coupleId)
      .is('seen_by_partner_at', null)
    if (error && !isMissingSharedTableError(error)) fail(error)
    await invalidate(coupleId)
  },

  async markVisited(id: string, visitId: string, coupleId: string): Promise<void> {
    const now = new Date().toISOString()
    if (isDemo) {
      queryClient.setQueryData<SharedPlaceListResult>(qk.sharedPlaces(coupleId), (prev) => ({
        items: (prev?.items ?? []).map((item) =>
          item.id === id
            ? { ...item, status: 'visited', convertedVisitId: visitId, seenByPartnerAt: item.seenByPartnerAt ?? now }
            : item,
        ),
      }))
      return
    }
    const { error } = await supabase
      .from('shared_places')
      .update({ status: 'visited', converted_visit_id: visitId, seen_by_partner_at: now })
      .eq('id', id)
      .eq('couple_id', coupleId)
    if (error && !isMissingSharedTableError(error)) fail(error)
    await invalidate(coupleId)
  },

  async remove(id: string, coupleId: string): Promise<void> {
    if (isDemo) {
      queryClient.setQueryData<SharedPlaceListResult>(qk.sharedPlaces(coupleId), (prev) => ({
        items: (prev?.items ?? []).filter((item) => item.id !== id),
      }))
      return
    }
    const { error } = await supabase.from('shared_places').delete().eq('id', id).eq('couple_id', coupleId)
    if (error) fail(error)
    await invalidate(coupleId)
  },
}
