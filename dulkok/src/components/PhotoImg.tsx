import { ImageOff } from 'lucide-react'
import { useRef } from 'react'
import { refreshPhotoUrl, usePhotoUrl } from '../hooks/data'

/** 저장된 사진 id로 이미지를 그린다. 크기·비율은 className으로 지정 */
export function PhotoImg({ photoId, className = '', alt = '' }: { photoId?: string; className?: string; alt?: string }) {
  const url = usePhotoUrl(photoId)
  // 사진마다 한 번만 재시도 (같은 컴포넌트가 다른 사진을 그리게 되면 다시 허용)
  const retriedFor = useRef<string | undefined>(undefined)
  if (!photoId) {
    return (
      <div className={`grid place-items-center bg-line/60 text-ink-muted ${className}`}>
        <ImageOff size={22} />
      </div>
    )
  }
  return url ? (
    <img
      src={url}
      alt={alt}
      className={`object-cover ${className}`}
      draggable={false}
      onError={() => {
        // 서명 URL(1시간)이 만료됐을 수 있으니 한 번만 새로 받는다
        if (retriedFor.current === photoId) return
        retriedFor.current = photoId
        refreshPhotoUrl(photoId)
      }}
    />
  ) : (
    <div className={`animate-pulse bg-line/60 ${className}`} />
  )
}
