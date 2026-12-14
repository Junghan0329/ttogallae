import { MAX_COST, newId } from '../lib/format'
import { qk, queryClient } from '../lib/queryClient'
import { errorMessage, PHOTO_BUCKET, supabase } from '../lib/supabase'
import type { Membership, PartnerId, PartnerReview, PlaceCategory, PlaceLink, PlaceVisit, RevisitIntent } from '../types'

/** 업로드 직전의(이미 축소된) 사진 */
export interface NewPhoto {
  blob: Blob
  mimeType: string
  width: number
  height: number
}

/**
 * 기록 저장 시 사진 목록. 순서대로 저장되고 0번이 대표 사진.
 * - { kind: 'existing', id }: 이미 저장된 사진 유지
 * - { kind: 'new', photo }: 새로 추가
 */
export type PhotoSlot = { kind: 'existing'; id: string } | { kind: 'new'; photo: NewPhoto }

export type VisitInput = Pick<
  PlaceVisit,
  | 'placeName'
  | 'region'
  | 'address'
  | 'phone'
  | 'links'
  | 'infoNote'
  | 'cost'
  | 'lat'
  | 'lng'
  | 'kakaoPlaceId'
  | 'category'
  | 'visitDate'
  | 'tags'
> & {
  /** 내 후기. null이면 (수정 시) 내 후기를 지운다, undefined면 그대로 둔다 */
  myReview?: Omit<PartnerReview, 'updatedAt' | 'partnerId'> | null
}

/** 목록 조회 결과: 기록 + 사진 id → Storage 경로 */
export interface VisitList {
  visits: PlaceVisit[]
  photoPaths: Record<string, string>
}

function fail(e: unknown): never {
  throw new Error(errorMessage(e))
}

// ── DB 행 ↔ 앱 모델 ─────────────────────────────

interface VisitRow {
  id: string
  couple_id: string
  place_name: string
  region: string
  address: string | null
  phone: string | null
  links: PlaceLink[] | null
  info_note: string | null
  cost: number | null
  lat: number | null
  lng: number | null
  kakao_place_id: string | null
  category: PlaceCategory
  visit_date: string
  tags: string[]
  created_by_slot: PartnerId | null
  created_at: string
  updated_at: string
  photos: { id: string; storage_path: string; sort_order: number }[]
  reviews: {
    slot: PartnerId
    rating: number | string
    revisit_intent: RevisitIntent
    comment: string
    highlight: string | null
    updated_at: string
  }[]
}

const VISIT_SELECT =
  'id, couple_id, place_name, region, address, phone, links, info_note, cost, lat, lng, kakao_place_id, category, visit_date, tags, created_by_slot, created_at, updated_at, photos(id, storage_path, sort_order), reviews(slot, rating, revisit_intent, comment, highlight, updated_at)'

function toVisit(r: VisitRow): PlaceVisit {
  const reviews: PlaceVisit['reviews'] = {}
  for (const rv of r.reviews ?? []) {
    reviews[rv.slot] = {
      partnerId: rv.slot,
      rating: Number(rv.rating),
      revisitIntent: rv.revisit_intent,
      comment: rv.comment,
      highlight: rv.highlight ?? undefined,
      updatedAt: rv.updated_at,
    }
  }
  return {
    id: r.id,
    coupleId: r.couple_id,
    placeName: r.place_name,
    region: r.region,
    address: r.address ?? undefined,
    phone: r.phone ?? undefined,
    links: r.links?.length ? r.links : undefined,
    infoNote: r.info_note ?? undefined,
    cost: r.cost ?? undefined,
    lat: r.lat ?? undefined,
    lng: r.lng ?? undefined,
    kakaoPlaceId: r.kakao_place_id ?? undefined,
    category: r.category,
    visitDate: r.visit_date,
    tags: r.tags ?? [],
    photoIds: [...(r.photos ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((p) => p.id),
    reviews,
    createdBy: r.created_by_slot ?? 'partner_a',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function toRow(input: VisitInput) {
  const links = (input.links ?? [])
    .map((l) => ({ url: l.url.trim(), ...(l.label?.trim() ? { label: l.label.trim() } : {}) }))
    .filter((l) => l.url)
    .slice(0, 5)
  return {
    place_name: input.placeName.trim(),
    region: input.region.trim(),
    address: input.address?.trim() || null,
    phone: input.phone?.trim() || null,
    links,
    info_note: input.infoNote?.trim() || null,
    cost:
      typeof input.cost === 'number' && Number.isFinite(input.cost) && input.cost >= 0
        ? Math.min(Math.round(input.cost), MAX_COST)
        : null,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    kakao_place_id: input.kakaoPlaceId ?? null,
    category: input.category,
    visit_date: input.visitDate,
    tags: input.tags,
  }
}

/** 최신 방문일순 (같은 날이면 늦게 만든 것 먼저) */
function byRecent(a: PlaceVisit, b: PlaceVisit) {
  return b.visitDate.localeCompare(a.visitDate) || b.createdAt.localeCompare(a.createdAt)
}

// ── 사진 ─────────────────────────────────────────

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

/** 새 사진을 올리고 행을 만든 뒤 순서를 맞춘다. 중간에 실패하면 이번에 올린 파일은 모두 지우고 오류를 던진다. */
async function uploadPhotos(m: Membership, visitId: string, slots: PhotoSlot[]): Promise<void> {
  const rows: { id: string; visit_id: string; couple_id: string; storage_path: string; mime_type: string; width: number; height: number; sort_order: number }[] = []
  const reorder: { id: string; sort_order: number }[] = []
  const uploaded: string[] = []
  try {
    for (const [order, slot] of slots.entries()) {
      if (slot.kind === 'existing') {
        reorder.push({ id: slot.id, sort_order: order })
        continue
      }
      const id = newId()
      const path = `${m.coupleId}/${visitId}/${id}.${EXT[slot.photo.mimeType] ?? 'jpg'}`
      const { error } = await supabase.storage
        .from(PHOTO_BUCKET)
        .upload(path, slot.photo.blob, { contentType: slot.photo.mimeType, upsert: false })
      if (error) throw error
      uploaded.push(path)
      rows.push({
        id,
        visit_id: visitId,
        couple_id: m.coupleId,
        storage_path: path,
        mime_type: slot.photo.mimeType,
        width: slot.photo.width,
        height: slot.photo.height,
        sort_order: order,
      })
    }
    if (rows.length) {
      const { error } = await supabase.from('photos').insert(rows)
      if (error) throw error
    }
  } catch (e) {
    if (uploaded.length) await supabase.storage.from(PHOTO_BUCKET).remove(uploaded).catch(() => undefined)
    fail(e)
  }
  for (const r of reorder) {
    const { error } = await supabase.from('photos').update({ sort_order: r.sort_order }).eq('id', r.id)
    if (error) fail(error)
  }
}

async function deletePhotos(ids: string[]): Promise<void> {
  if (!ids.length) return
  const { data, error } = await supabase.from('photos').delete().in('id', ids).select('storage_path')
  if (error) fail(error)
  const paths = (data ?? []).map((p) => p.storage_path)
  if (paths.length) await supabase.storage.from(PHOTO_BUCKET).remove(paths)
}

async function writeMyReview(m: Membership, visitId: string, review: VisitInput['myReview']): Promise<void> {
  if (review === undefined) return
  if (review === null) {
    const { error } = await supabase.from('reviews').delete().eq('visit_id', visitId).eq('slot', m.slot)
    if (error) fail(error)
    return
  }
  const { error } = await supabase.from('reviews').upsert(
    {
      visit_id: visitId,
      slot: m.slot,
      couple_id: m.coupleId,
      rating: review.rating,
      revisit_intent: review.revisitIntent,
      comment: review.comment.trim(),
      highlight: review.highlight?.trim() || null,
    },
    { onConflict: 'visit_id,slot' },
  )
  if (error) fail(error)
}

function refresh(coupleId: string) {
  return queryClient.invalidateQueries({ queryKey: qk.visits(coupleId) })
}

// ── 공개 API ─────────────────────────────────────

export const visitRepository = {
  async list(coupleId: string): Promise<VisitList> {
    const { data, error } = await supabase.from('visits').select(VISIT_SELECT).eq('couple_id', coupleId)
    if (error) fail(error)
    const rows = (data ?? []) as unknown as VisitRow[]
    const photoPaths: Record<string, string> = {}
    for (const r of rows) for (const p of r.photos ?? []) photoPaths[p.id] = p.storage_path
    return { visits: rows.map(toVisit).sort(byRecent), photoPaths }
  },

  /** 새 기록을 만들고 id 를 돌려준다 */
  async create(input: VisitInput, photos: PhotoSlot[], m: Membership): Promise<string> {
    const { data, error } = await supabase
      .from('visits')
      .insert({ ...toRow(input), couple_id: m.coupleId, created_by_slot: m.slot })
      .select('id')
      .single()
    if (error) fail(error)
    const visitId = data.id as string
    try {
      await uploadPhotos(m, visitId, photos)
      await writeMyReview(m, visitId, input.myReview ?? undefined)
    } catch (e) {
      // 반쯤 만들어진 기록이 남지 않게 정리
      await visitRepository.remove(visitId, m).catch(() => undefined)
      throw e
    }
    await refresh(m.coupleId)
    return visitId
  },

  /** 기본 정보·사진·내 후기 수정. 빠진 기존 사진은 삭제된다. 짝꿍 후기는 건드리지 않는다. */
  async update(id: string, input: VisitInput, photos: PhotoSlot[], m: Membership): Promise<void> {
    const { error } = await supabase.from('visits').update(toRow(input)).eq('id', id)
    if (error) fail(error)
    const { data: existing, error: pErr } = await supabase.from('photos').select('id').eq('visit_id', id)
    if (pErr) fail(pErr)
    const keep = new Set(photos.filter((p) => p.kind === 'existing').map((p) => (p as { id: string }).id))
    // 새 사진이 모두 올라간 다음에만 빠진 기존 사진을 지운다 (업로드 실패 시 기존 사진 보존)
    await uploadPhotos(m, id, photos)
    await deletePhotos((existing ?? []).map((p) => p.id).filter((pid) => !keep.has(pid)))
    await writeMyReview(m, id, input.myReview)
    await refresh(m.coupleId)
  },

  /** 내 후기만 추가/수정 (상세 화면 인라인 작성용) */
  async upsertReview(visitId: string, review: Omit<PartnerReview, 'updatedAt' | 'partnerId'>, m: Membership) {
    await writeMyReview(m, visitId, review)
    await refresh(m.coupleId)
  },

  async remove(id: string, m: Membership): Promise<void> {
    const { data: photos } = await supabase.from('photos').select('storage_path').eq('visit_id', id)
    const paths = (photos ?? []).map((p) => p.storage_path)
    const { error } = await supabase.from('visits').delete().eq('id', id)
    if (error) fail(error)
    if (paths.length) await supabase.storage.from(PHOTO_BUCKET).remove(paths)
    await refresh(m.coupleId)
  },
}

/** 사진 Storage 경로들 → 서명된 URL (1시간) */
export async function signPhotoPaths(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600)
  if (error) fail(error)
  const out: Record<string, string> = {}
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  return out
}

/** 사진 하나의 서명 URL (목록 캐시에 없을 때) */
export async function signPhotoById(photoId: string): Promise<string | null> {
  const { data, error } = await supabase.from('photos').select('storage_path').eq('id', photoId).maybeSingle()
  if (error) fail(error)
  if (!data) return null
  const urls = await signPhotoPaths([data.storage_path])
  return urls[data.storage_path] ?? null
}
