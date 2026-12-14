// 추억 폴라로이드 이미지 (1080×1350, 인스타 세로 비율). 외부 라이브러리 없이 캔버스로 그린다.

export interface PolaroidInput {
  photo: Blob | null
  placeName: string
  region: string
  dateText: string // '2026.12.14'
  dayText: string // '만난 지 300일째'
  fallbackEmoji: string // 사진이 없을 때 가운데 그릴 이모지 (카테고리)
  /** 한 줄 평 (보낼 때만). 이모지 + 별점 + 한 줄 */
  reviewLines: string[]
  footer: string // '🐰 콩이 💕 곰돌 🐻 · 또갈래'
}

const W = 1080
const H = 1350
const PAD = 60 // 바깥 분홍 여백
const FRAME = 44 // 폴라로이드 흰 테두리
const PHOTO = W - PAD * 2 - FRAME * 2 // 사진 가로 (한 줄 평이 없으면 정사각형)
const REVIEW_LINE = 48 // 한 줄 평 줄 간격. 그만큼 사진 높이를 줄여 아래 서명과 겹치지 않게

const SERIF = '"Jua", "Pretendard Variable", "Apple SD Gothic Neo", sans-serif'
const SANS = '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'

async function loadBitmap(blob: Blob): Promise<CanvasImageSource | null> {
  try {
    if ('createImageBitmap' in window) return await createImageBitmap(blob)
  } catch {
    /* 아래 img 방식으로 */
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

function sizeOf(src: CanvasImageSource): { w: number; h: number } {
  if (src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight }
  const s = src as { width: number; height: number }
  return { w: s.width, h: s.height }
}

/** 너비를 넘으면 … 로 자른다 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  // 이모지(❤️·👩‍❤️‍👨 등)가 반쪽으로 잘리지 않게 글자 단위(그래핌)로 자른다
  const chars =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
      : [...text]
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop()
  return `${chars.join('')}…`
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export async function renderPolaroid(input: PolaroidInput): Promise<Blob> {
  // 글꼴이 다 받아진 뒤에 그려야 기본 글꼴로 깨지지 않는다
  // (오프라인 등으로 글꼴이 안 오면 1.5초만 기다리고 기본 글꼴로 그린다)
  try {
    const fonts = Promise.all([document.fonts.load(`64px ${SERIF}`), document.fonts.load(`36px ${SANS}`)])
    await Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))])
  } catch {
    /* 글꼴 API 가 없으면 그냥 그린다 */
  }

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('이미지를 만들 수 없는 브라우저야')

  // 배경: 딸기우유 그라데이션 + 하트 몇 개
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#FFE4EC')
  bg.addColorStop(1, '#FFF4E0')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.globalAlpha = 0.18
  ctx.font = `72px ${SANS}`
  ctx.fillText('💗', 24, 96)
  ctx.fillText('🍓', W - 110, H - 40)
  ctx.globalAlpha = 1

  // 폴라로이드 종이 (살짝 기울여서)
  const fx = PAD
  const fy = PAD
  const fw = W - PAD * 2
  const fh = H - PAD * 2
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate((-1.2 * Math.PI) / 180)
  ctx.translate(-W / 2, -H / 2)
  ctx.shadowColor = 'rgba(120, 60, 80, 0.18)'
  ctx.shadowBlur = 36
  ctx.shadowOffsetY = 14
  ctx.fillStyle = '#FFFFFF'
  roundRect(ctx, fx, fy, fw, fh, 18)
  ctx.fill()
  ctx.shadowColor = 'transparent'

  // 사진 (가운데 맞춰 꽉 채우게 자르기)
  const reviewLines = input.reviewLines.slice(0, 2)
  const px = fx + FRAME
  const py = fy + FRAME
  const pw = PHOTO
  const ph = PHOTO - reviewLines.length * REVIEW_LINE
  const bitmap = input.photo ? await loadBitmap(input.photo) : null
  ctx.save()
  roundRect(ctx, px, py, pw, ph, 10)
  ctx.clip()
  if (bitmap) {
    const { w, h } = sizeOf(bitmap)
    const target = pw / ph
    const sw = w / h > target ? h * target : w
    const sh = w / h > target ? h : w / target
    ctx.drawImage(bitmap, (w - sw) / 2, (h - sh) / 2, sw, sh, px, py, pw, ph)
  } else {
    const g = ctx.createLinearGradient(px, py, px + pw, py + ph)
    g.addColorStop(0, '#FFD1DE')
    g.addColorStop(1, '#FFE9C7')
    ctx.fillStyle = g
    ctx.fillRect(px, py, pw, ph)
    ctx.font = `260px ${SANS}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(input.fallbackEmoji, px + pw / 2, py + ph / 2)
  }
  ctx.restore()
  if (bitmap && 'close' in bitmap) (bitmap as ImageBitmap).close()

  // 마스킹테이프
  ctx.save()
  ctx.translate(W / 2, fy + 6)
  ctx.rotate((-3 * Math.PI) / 180)
  ctx.fillStyle = 'rgba(244, 143, 177, 0.55)'
  ctx.fillRect(-110, -26, 220, 52)
  ctx.restore()

  // 글씨 영역
  const tx = px
  const tw = pw
  let y = py + ph + 84
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#3B2A30'
  ctx.font = `68px ${SERIF}`
  ctx.fillText(fitText(ctx, input.placeName, tw), tx, y)

  y += 54
  ctx.fillStyle = '#8A6F78'
  ctx.font = `600 34px ${SANS}`
  const sub = [input.region && `📍 ${input.region}`, input.dateText, input.dayText].filter(Boolean).join('  ·  ')
  ctx.fillText(fitText(ctx, sub, tw), tx, y)

  ctx.font = `500 32px ${SANS}`
  ctx.fillStyle = '#5A4249'
  for (const line of reviewLines) {
    y += REVIEW_LINE
    ctx.fillText(fitText(ctx, line, tw), tx, y)
  }

  // 아래쪽 서명
  ctx.fillStyle = '#EC4E7D'
  ctx.font = `40px ${SERIF}`
  ctx.textAlign = 'right'
  ctx.fillText(fitText(ctx, input.footer, tw), tx + tw, fy + fh - FRAME)
  ctx.restore()

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지를 만들지 못했어'))), 'image/png'),
  )
}

/** 이미지 파일 공유 (카톡·인스타 등). 파일 공유를 못 하는 브라우저면 'unsupported' */
export async function sharePolaroid(file: File): Promise<'shared' | 'cancelled' | 'unsupported' | 'failed'> {
  if (typeof navigator.share !== 'function' || !navigator.canShare?.({ files: [file] })) return 'unsupported'
  try {
    await navigator.share({ files: [file] })
    return 'shared'
  } catch (e) {
    return (e as DOMException)?.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}

/** 파일로 저장 (공유를 못 하는 PC 브라우저 등) */
export function downloadPolaroid(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
