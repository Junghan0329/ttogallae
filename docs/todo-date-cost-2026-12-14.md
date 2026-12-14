# 데이트 비용 기능 — 적용 대기 (브랜치 `feature/date-cost`)

사용자 결정(2026-12-14): "비용은 나중에". 코드만 이 브랜치에 준비해 두고 main 에는 아직 안 합쳤다.
**DB 칸을 먼저 추가하고 나서** main 에 합쳐 배포해야 한다. (순서가 바뀌면 기록 목록 조회가 `cost` 칸을 못 찾아 실패한다)

## 1. DB에 칸 추가 (Supabase → SQL Editor, 무료, 기존 기록은 빈 값으로 그대로)

```sql
alter table public.visits add column if not exists cost integer check (cost between 0 and 100000000);
```

## 2. 브랜치 합치고 배포

```bash
git checkout main && git merge --ff-only feature/date-cost   # 또는 merge
git push origin main                                        # GitHub Pages 자동 배포
cd dulkok && npx vercel@latest deploy --prod --yes          # Vercel
```

## 들어 있는 것
- 기록 작성·수정: `💸 데이트 비용 ○○원` 선택 칸 (숫자만, 쉼표 자동, 최대 1억)
- 상세 화면: 날짜 아래 `💸 데이트 비용 45,000원` (적은 경우만)
- 캘린더: 이번 달 요약 아래 `💸 이번 달 데이트 비용`, 날짜 누르면 `💸 이날 데이트 비용 (N곳 합계)` — 비용 적은 기록이 하나도 없으면 안 보임
- `privacy.html` 데이트 기록 항목에 "데이트 비용(적은 경우만)" 추가, `schema.sql` 갱신, JSON 백업은 자동 포함
- 공유 글·폴라로이드에는 비용을 넣지 않음

## 배포할 때 잊지 말 것
- 실제 배포하는 날짜로 `dulkok/public/privacy.html` 의 시행일 갱신.
- 교차 검증: `docs/review-date-cost-2026-12-14.md` (High 1·Low 2·Nit 1 모두 반영).
