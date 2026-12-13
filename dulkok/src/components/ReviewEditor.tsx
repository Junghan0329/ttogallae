import { MAX_COMMENT, PARTNER_THEME, REVISIT_INTENTS } from '../lib/constants'
import type { Partner, PartnerReview, RevisitIntent } from '../types'
import { StarInput } from './StarRating'

export interface ReviewDraft {
  rating: number // 0 = 아직 안 고름
  revisitIntent: RevisitIntent | null
  comment: string
  highlight: string
}

export const EMPTY_DRAFT: ReviewDraft = { rating: 0, revisitIntent: null, comment: '', highlight: '' }

export function draftFromReview(r: PartnerReview | undefined): ReviewDraft {
  return r
    ? { rating: r.rating, revisitIntent: r.revisitIntent, comment: r.comment, highlight: r.highlight ?? '' }
    : EMPTY_DRAFT
}

export function isDraftEmpty(d: ReviewDraft): boolean {
  return d.rating === 0 && !d.revisitIntent && !d.comment.trim() && !d.highlight.trim()
}

/** 저장 가능한지 검사. 문제 있으면 안내 문구, 괜찮으면 null */
export function draftError(d: ReviewDraft, name: string): string | null {
  if (isDraftEmpty(d)) return null
  if (d.rating === 0) return `${name}의 별점을 골라줘`
  if (!d.revisitIntent) return `${name}의 재방문 의사를 골라줘`
  return null
}

export function draftToReview(d: ReviewDraft, partnerId: Partner['id']): Omit<PartnerReview, 'updatedAt'> {
  return {
    partnerId,
    rating: d.rating,
    revisitIntent: d.revisitIntent ?? 'maybe',
    comment: d.comment.trim(),
    highlight: d.highlight.trim() || undefined,
  }
}

/** 한 파트너의 후기 입력 블록 (별점 · 재방문 의사 · 한 줄 평 · 최애 포인트) */
export function ReviewEditor({
  partner,
  value,
  onChange,
  title,
}: {
  partner: Partner
  value: ReviewDraft
  onChange: (d: ReviewDraft) => void
  title?: string
}) {
  const theme = PARTNER_THEME[partner.id]
  const set = (patch: Partial<ReviewDraft>) => onChange({ ...value, ...patch })
  return (
    <section className={`rounded-3xl border-2 ${theme.border} bg-surface p-4 shadow-card`}>
      <h3 className={`mb-3 flex items-center gap-2 font-serif text-[17px] ${theme.text}`}>
        <span className={`grid size-8 place-items-center rounded-full ${theme.tint} text-lg`}>{partner.avatarEmoji}</span>
        {title ?? `${partner.name}의 후기`}
      </h3>

      <StarInput value={value.rating} onChange={(rating) => set({ rating })} />

      <div className="mt-4 grid grid-cols-3 gap-1.5">
        {REVISIT_INTENTS.map((r) => {
          const active = value.revisitIntent === r.id
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => set({ revisitIntent: r.id })}
              className={`squish rounded-2xl border px-1 py-2.5 text-[13px] font-bold transition-colors ${
                active ? `${r.className} border-transparent ring-2 ring-current/30` : 'border-line text-ink-muted'
              }`}
            >
              <span className="block text-lg leading-tight">{r.emoji}</span>
              {r.label}
            </button>
          )
        })}
      </div>

      <div className="relative mt-4">
        <textarea
          value={value.comment}
          maxLength={MAX_COMMENT}
          rows={3}
          onChange={(e) => set({ comment: e.target.value })}
          placeholder="오늘 어땠어? 기억에 남은 순간을 콕 남겨줘 💭"
          className="w-full resize-none rounded-2xl border border-line bg-paper px-3.5 py-3 text-sm leading-relaxed outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
        />
        <span className="absolute right-3 bottom-2.5 text-[11px] text-ink-muted tabular">
          {value.comment.length}/{MAX_COMMENT}
        </span>
      </div>
      <input
        value={value.highlight}
        maxLength={40}
        onChange={(e) => set({ highlight: e.target.value })}
        placeholder="✨ 최애 메뉴·포인트 (선택)"
        className="mt-2 w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
      />
    </section>
  )
}
