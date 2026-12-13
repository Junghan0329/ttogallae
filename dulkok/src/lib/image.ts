import type { NewPhoto } from '../repositories/visitRepository'

/** 업로드한 사진을 최대 가로/세로 maxSize로 줄여 JPEG Blob으로 변환 (EXIF 회전 반영) */
export async function resizeImage(file: Blob, maxSize = 1200, quality = 0.82): Promise<NewPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('이미지를 처리할 수 없어요')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지 변환 실패'))), 'image/jpeg', quality),
  )
  return { blob, mimeType: 'image/jpeg', width, height }
}
