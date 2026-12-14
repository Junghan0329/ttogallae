import { qk, queryClient } from '../lib/queryClient'
import { signPhotoById } from './visitRepository'
import type { CoupleProfile, PlaceVisit } from '../types'

const BACKUP_VERSION = 2

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('사진을 백업 형식으로 변환하지 못했어.'))
    }
    reader.onerror = () => reject(new Error('사진을 읽는 중 오류가 생겼어.'))
    reader.readAsDataURL(blob)
  })
}

async function fetchBlob(url: string): Promise<Blob | null> {
  const res = await fetch(url).catch(() => null)
  return res?.ok ? res.blob() : null
}

/** 사진 원본 파일 받기 (백업·폴라로이드 이미지용). 못 받으면 null */
export async function fetchPhotoBlob(photoId: string): Promise<Blob | null> {
  const cached = queryClient.getQueryData<string>(qk.photoUrl(photoId))
  // 캐시된 서명 URL 이 만료됐을 수 있으니, 실패하면 새로 서명받아 한 번 더 시도
  let blob = cached ? await fetchBlob(cached) : null
  if (!blob) {
    const fresh = await signPhotoById(photoId).catch(() => null)
    blob = fresh ? await fetchBlob(fresh) : null
  }
  return blob
}

async function photoDataUrl(photoId: string): Promise<string | null> {
  const blob = await fetchPhotoBlob(photoId)
  return blob ? blobToDataUrl(blob) : null
}

export const backupRepository = {
  /** 서버에 있는 우리 커플 정보·기록·사진을 JSON 파일 하나로 (내 기기 보관용). missing = 못 담은 사진 수 */
  async exportAll(couple: CoupleProfile, visits: PlaceVisit[]): Promise<{ blob: Blob; missing: number }> {
    const photos: { id: string; visitId: string; order: number; dataUrl: string }[] = []
    let missing = 0
    for (const v of visits) {
      for (const [order, id] of v.photoIds.entries()) {
        const dataUrl = await photoDataUrl(id).catch(() => null)
        if (dataUrl) photos.push({ id, visitId: v.id, order, dataUrl })
        else missing++
      }
    }
    const payload = {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      couple: { anniversaryDate: couple.anniversaryDate, partners: couple.partners },
      visits,
      photos,
    }
    return { blob: new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), missing }
  },
}
