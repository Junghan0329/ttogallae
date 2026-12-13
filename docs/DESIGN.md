# 또갈래 디자인 가이드 — "딸기우유 커플" 🍓🥛

사용자 요청(2026-12-13): "좀 더 커플스러운 앱 분위기, 귀염뽀짝하게"

## 1. 토큰 (`src/index.css` @theme)
| 토큰 | 값 | 용도 |
|---|---|---|
| `paper` | `#FFF7F9` | 앱 배경 (크림빛 분홍) |
| `surface` | `#FFFFFF` | 카드 |
| `line` | `#F6DFE6` | 테두리 |
| `primary` / `-dark` / `-tint` / `-soft` | `#EC4E7D` / `#D33A69` / `#FFEAF1` / `#FFB9CC` | 메인 딸기 핑크, **파트너 A** |
| `sage` / `sage-tint` | `#4A8AD4` / `#E8F2FD` | **파트너 B** (하늘색. 이름만 sage로 남김) |
| `amber` / `-tint` / `-dark` | `#FFC547` / `#FFF5D9` / `#A8720C` | 별점, 기념일 |
| `lilac` / `lilac-tint` | `#9B7FE6` / `#F2EDFF` | 보조 포인트 |
| `ink` / `ink-sub` / `ink-muted` | `#3B2A33` / `#8A7480` / `#BBA8B1` | 글자 |
| `shadow-card` / `shadow-pop` | 분홍빛 그림자 | 카드 / 눌리는 버튼 |

**규칙: 색 hex를 직접 쓰지 않는다** (`text-[#9A6B25]` 금지 → `text-amber-dark`). 예외: 카카오 노랑 `#FEE500`, 네이버 초록 `#03C75A` 같은 브랜드 색, 그리고 카카오맵 오버레이 인라인 스타일(이때도 위 토큰 값을 그대로 쓴다).

## 2. 글꼴
- 본문: Pretendard
- 제목·숫자·장소 이름·로고: `font-serif` (= **Jua**, 동글동글). Jua는 굵기가 하나뿐이라 `font-bold`를 같이 줘도 효과가 없다(가짜 굵게가 꺼져 있음). 크기로 위계를 잡는다.

## 3. 모양
- 카드 `rounded-3xl`, 버튼·칩·검색창 `rounded-full`, 사진 `rounded-2xl`
- 눌리는 요소에는 `squish` 클래스 (말랑하게 눌림)
- 기록 카드는 폴라로이드: 흰 테두리 안에 사진 + 위에 분홍 마스킹테이프

## 4. 귀염 요소 (`src/components/ui.tsx`, `src/index.css`)
- `animate-heartbeat` 💗 두근두근 / `animate-float` 둥실 / `animate-wiggle` 살랑 / `animate-pop-in`
- `<CoupleHearts a b />`: 두 아바타 사이에 뛰는 하트
- `<HeartBurst trigger={n} />`: n이 바뀔 때마다 하트가 뿅뿅 날아오른다. 부모는 `relative`. 저장 성공, 둘 다 후기 완료 같은 순간에 쓴다.
- `<EmptyState>`: 둥실 뜨는 이모지 원 + 하트
- `primaryLinkClass`: Link를 PrimaryButton처럼 보이게 할 때 쓴다(a 안에 button을 넣지 않는다)
- 이모지는 💗💕💞🍓✨🎀 위주로 쓰되 과하지 않게 한다. 장식용 이모지에는 `aria-hidden`을 붙인다.
- 애니메이션은 `prefers-reduced-motion`이면 꺼진다(index.css)

## 5. 말투
반말, 다정하게. 예: "우리 발자국 7곳 👣", "곰돌의 후기를 기다리는 중… 💌", "별점만 콕 남겼어". 존댓말(~요)은 쓰지 않는다.

## 6. 미리보기 모드
`npm run dev`를 Supabase 키 없이 켜면 가짜 커플(🐰 콩이 💗 🐻 곰돌) 데이터로 모든 화면을 볼 수 있다(`src/dev/demo.ts`). 저장은 동작하지 않는다. 배포 빌드에는 포함되지 않는다.
