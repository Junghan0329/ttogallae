# 「또갈래」P1 기능 4종 설계 회의안 (Antigravity 검토 · 2026-12-14)

> **목적**: [competitor-analysis-2026-12-14.md](./competitor-analysis-2026-12-14.md)에서 도출한 P1 아이디어 4종에 대해 코드베이스 실측을 바탕으로 구현 가능성·누설 지점·리스크·배치 전략을 정리하고, 사용자 승인 전 Claude와 최종 설계를 합의한다.
> **전제 조건**: 유료 API/계정 금지(완전 무료 유지), 기존 기능 100% 보존, 모바일(360~430px) 최적화.

---

## 0. 한눈에 보는 검토 결론 & 배치 추천

| # | 아이디어 | 의견 | DB 변경 | 개인정보방침 변경 | 난이도/범위 | 추천 배치 |
|---|---|---|---|---|---|---|
| 1 | **시크릿 후기** (짝꿍 후기 블라인드) | **찬성 (수정안 포함)** | 없음 | 없음 | 중 (누설 지점 10곳 정밀 차단) | **1차 배치 (1순위)** |
| 3 | **입맛 싱크로율 %** | **찬성 (공식 보완)** | 없음 | 없음 | 소 (순수 계산 + UI 카드) | **1차 배치 (2순위)** |
| 2 | **"오늘 어디 가지?" 룰렛** | **찬성 (진입점·필터 보완)** | 없음 | 없음 | 중 (전용 페이지 1개 + 3곳 진입) | **1차 배치 (3순위)** |
| 4 | **지도에 가고 싶은 곳 핀** | **조건부 찬성 (연기 추천)** | **있음** (`lat`/`lng` + `grant`) | **있음** (`privacy.html`) | 대 (DB + 지오코딩 + 지도 이중 핀) | **2차 배치 (보류)** |

### 왜 1차 배치 = [1 → 3 → 2], 2차 배치 = [4] 인가?
1. **1·3·2는 DB 스키마 변경 0, Supabase 토큰 불필요, `privacy.html` 개정 불필요** — 사용자 승인 직후 프론트엔드만으로 안전하게 구현·교차검증·배포할 수 있다.
2. **구현 순서 1 → 3 → 2의 이유**:
   - **1번(시크릿 후기)**이 `src/lib/match.ts`와 `src/lib/stats.ts`에 리뷰 가시성 규칙(`isPartnerReviewHidden`, `visibleReviews`)을 먼저 확립해야,
   - **3번(입맛 싱크로율)**이 같은 `stats.ts`·`ProfilePage.tsx` 위에서 충돌 없이 자연스럽게 얹히고,
   - **2번(룰렛)**은 별도 라우트(`/roulette`) 중심으로 독립 구현·검증할 수 있다.
3. **4번(지도 가고 싶은 곳 핀)을 2차로 미루는 이유**:
   - 운영 Supabase DB에 `ALTER TABLE shared_places` + CHECK 제약 + 컬럼 단위 `GRANT UPDATE` 반영이 필요해 사용자 수동 SQL 실행 또는 Management Token이 선행돼야 한다.
   - `dulkok/public/privacy.html` 문구 업데이트도 동반되며, `MapPage.tsx` 이중 핀(방문/위시)·하단 카드 분기·지연 지오코딩 실패 방어까지 범위가 1~3번 합계에 맞먹는다.
   - 1차 배치로 체감 재미가 큰 3종을 먼저 배포한 뒤, 2차에서 DB 마이그레이션과 함께 집중 구현하는 편이 회귀 리스크를 크게 낮춘다.

---

## 1. 아이디어 1: 시크릿 후기 (짝꿍 후기 블라인드)

### 의견: **찬성 (단, 아래 누설 지점 전수 차단 + `[미리 볼래]` & 기기별 토글 필수)**

### 1-1. 코드베이스 전수 누설 감사 (`.reviews` 참조 전수 조사)

`dulkok/src` 전체에서 `.reviews`, `averageRating`, `anyWantRevisit`, `bothWantRevisit`, `getMatchBadge`, `pendingPartners`, `revisitIntent`를 참조하는 모든 위치를 점검했다.

| # | 파일 · 위치 | 현재 동작 (누설 경로) | 위험도 | 차단 설계 |
|---|---|---|---|---|
| 1 | `src/pages/VisitDetailPage.tsx:160-189` (`SummaryBanner`) | `averageRating(visit)`가 짝꿍 혼자 쓴 별점을 그대로 `★ 4.5`로 표시 | **높음** | 숨김 상태면 `visibleAverageRating` → `null` 반환(`-` 또는 `🔒` 표시). `consensus`는 이미 `"내 한 줄을 기다리는 중"`이라 안전 |
| 2 | `src/pages/VisitDetailPage.tsx:193-308` (`ReviewSlot`) | 짝꿍 슬롯(`!mine`)의 별점·재방문·최애 포인트·코멘트 그대로 렌더링 | **높음** | 숨김 상태일 때 블러/봉인 카드로 대체 + `[✍️ 내 후기 쓰고 열기]` + 보조 `[👀 미리 볼래]` |
| 3 | `src/components/VisitCard.tsx:41-50` (`compact`), `L105-124` (기본) | 홈·모아보기·캘린더·지도 하단 카드 4곳 모두에서 짝꿍 별점·한 줄 평 노출 | **높음** | `VisitCard` 내부에서 `useCurrentPartner` + `useSecretReview` 참조(또는 prop 전달): compact는 `🙈`, 기본 카드는 `🔒 {이름}의 후기 봉인 중 · 내 후기 남기면 공개!` |
| 4 | `src/pages/HomePage.tsx:68-76` (검색 `hay`) | `Object.values(v.reviews)`로 숨긴 짝꿍의 `comment`·`highlight`까지 검색 인덱싱 → 단어 검색으로 내용 유추 가능 | **중간** | `visibleReviews(v, me, secretEnabled)`만 검색 대상에 포함 |
| 5 | `src/pages/HomePage.tsx:78-80` (`sort === 'rating'`) | `averageRating` 기준 정렬 시 숨긴 짝꿍 별점 순으로 배열돼 점수대 유추 가능 | **중간** | `visibleAverageRating` 기준 정렬(숨긴 짝꿍 리뷰만 있으면 `-1` 처리) |
| 6 | `src/pages/HomePage.tsx:88-91` (`avgAll`) | 홈 상단 전체 평균 별점에 숨긴 짝꿍 별점이 합산됨(기록이 적으면 방금 남긴 별점 역산 가능) | **중간** | `visibleReviews`에 포함된 리뷰만 `avgAll` 합산 |
| 7 | `src/pages/CollectionsPage.tsx:63-66, 213-242` (`oneRevisit`) | **`anyWantRevisit(v) && !bothWantRevisit(v)`로 "한 명만 또 갈래" 섹션 + `{이름}가 또 가고 싶대 💗` 배지 노출** → 내가 쓰기 전에 짝꿍의 `revisitIntent === 'yes'`가 그대로 노출! | **높음** | 숨김 상태인 방문은 `oneRevisit`에서 제외(해당 기록은 이미 `후기 대기` 탭 상단 `내 차례야 →`에 노출됨). `revisit` 탭 배지 카운트(`L132`)도 연동 |
| 8 | `src/components/ShareSheet.tsx:17` & `src/lib/share.ts:53-72` | `withReviews` 체크 시 `buildShareText`가 숨긴 짝꿍 별점·재방문·한 줄 평을 미리보기(`<pre>`)와 복사 본문에 그대로 출력 | **높음** | `visibleReviews` 기준으로 `hasReview` 판정 및 `buildShareText` 출력(숨김 짝꿍 리뷰 제외) |
| 9 | `src/lib/stats.ts:48-72` & `src/pages/ProfilePage.tsx:148, 401-445` | 성향 리포트의 파트너별 `avgRating`, `revisitYesRatio`, `personaLabel`에 숨긴 짝꿍 리뷰가 합산됨(초기 N이 작을 때 역산 가능) | **중간** | `computeCoupleStats`에 `{ hidePartnerFor?: PartnerId }` 옵션 추가: 시크릿 ON 시 숨긴 짝꿍 리뷰는 `avgRating`/`revisitYesRatio`에서 제외하고, `hiddenCount`를 별도 반환해 `남긴 후기 3개 (봉인 1개)`처럼 표시 |
| 10 | `src/pages/MapPage.tsx:56-58, 570` / `src/pages/CalendarPage.tsx:321` | `isGoldPin`(양쪽 리뷰 필요)과 달력 그리드는 안전. 하단 `<VisitCard compact />`만 노출 경로 | **자동 해결** | 3번(`VisitCard`) 수정으로 자동 차단 |
| 11 | `src/lib/match.ts:10-21, 30-32` / `VisitFormPage.tsx` / `backupRepository.ts` | `getMatchBadge`, `bothWantRevisit`는 양쪽 리뷰 모두 있어야 활성화(안전). `VisitFormPage`는 `reviews[me]`만 참조(안전). `backupRepository.ts:51` JSON 백업은 원본 내보내기 | **안전 / 의도된 예외** | JSON 백업은 데이터 소유권 목적상 원본 유지(문서에 명시) |

> **설계 핵심**: 누설 방지가 분산되면 추후 기능이 늘 때 다시 샐 수 있다. `src/lib/match.ts`에 단일 진실 원천(SSOT) 헬퍼를 둔다:
> - `isPartnerReviewHidden(visit, mySlot, secretEnabled, peeked = false): boolean`
>   → `secretEnabled && !peeked && !visit.reviews[mySlot] && Boolean(visit.reviews[otherPartner(mySlot)])`
> - `visibleReviews(visit, mySlot, secretEnabled): PartnerReview[]`
> - `visibleAverageRating(visit, mySlot, secretEnabled): number | null`

### 1-2. 핵심 설계 쟁점 답변

1. **클라이언트 숨김 vs DB RLS 숨김**
   - **클라이언트 숨김 채택**.
   - 근거: ① DB 스키마/RLS 변경 0, ② `[👀 미리 볼래]` 원탭 열기 기능은 RLS 차단 구조에서는 불가능, ③ "짝꿍이 이미 후기를 남겼는지(봉인됨 vs 기다리는 중)" 구분을 위해 RLS 차단을 쓰면 별도 SECURITY DEFINER 뷰/RPC까지 만들어야 해 과설계다. 연인 2인용 재미 기능에서 DevTools 네트워크 탭 우회는 실질적 보안 위협이 아니다.
2. **기존 데이터 소급 적용**
   - **소급 적용 찬성**. 이미 짝꿍만 써둔 과거 기록도 내가 아직 안 썼으면 봉인 상태로 보이되, 카드에 `[👀 미리 볼래]` 버튼과 `정보` 탭 토글이 있으므로 기존 사용자도 언제든 불편 없이 열람할 수 있다.
3. **공개 순간 연출 (`HeartBurst` + 팝인)**
   - **강력 추천**. 내가 `VisitDetailPage`에서 내 후기를 저장(`upsertReview`)한 순간, **저장 직전까지 짝꿍 후기가 숨김 상태였다면** 상위 `VisitDetailPage`에 `onSaved` 콜백으로 알려 `revealBurst` 카운터를 증가시킨다.
   - 그 순간 ① 짝꿍 `ReviewSlot`이 봉인 해제되며 `animate-pop-in` + `<HeartBurst trigger={revealBurst} />`가 터지고, ② `SummaryBanner`의 `MatchBadge`도 `animate-pop-in`으로 함께 등장해 "내 한 줄을 쓰자마자 짝꿍 속마음이 열리는" 카타르시스를 완성한다.
   - 주의: 데모 모드(`PartnerSwitcher`)로 `me` 슬롯을 전환할 때는 `peeked` 로컬 state를 `useEffect`로 초기화한다.
4. **ON/OFF 토글 정책**
   - **기본 ON + 기기별 `localStorage` 토글** (`src/hooks/secretReview.ts`, 기존 `src/hooks/mapApp.ts`의 `useSyncExternalStore` 패턴 그대로 재사용).
   - 이유: DB 컬럼 추가 없이 즉시 적용 가능하며, 커플 중 한 명은 시크릿을 즐기고 한 명은 바로 보고 싶을 때도 각자 기기에서 자유롭게 선택할 수 있다.
   - `정보` 탭(`ProfilePage.tsx`)에 `시크릿 후기 모드 🙈` 토글 카드 배치 + 상세 페이지 봉인 카드에 **세션 한정 `[👀 미리 볼래]`** 버튼 병행.

### 1-3. 수정·추가 예정 파일 (아이디어 1)
- 신규: `dulkok/src/hooks/secretReview.ts`
- 수정: `dulkok/src/lib/match.ts`, `dulkok/src/lib/share.ts`, `dulkok/src/lib/stats.ts`, `dulkok/src/components/VisitCard.tsx`, `dulkok/src/components/ShareSheet.tsx`, `dulkok/src/pages/VisitDetailPage.tsx`, `dulkok/src/pages/HomePage.tsx`, `dulkok/src/pages/CollectionsPage.tsx`, `dulkok/src/pages/ProfilePage.tsx`

---

## 2. 아이디어 2: "오늘 어디 가지?" 룰렛

### 의견: **찬성 (진입점·카테고리 필터·라우트 구조 수정 제안)**

### 2-1. 후보 풀 & 필터 설계
- **통합 후보 타입** (`RouletteCandidate`):
  1. `shared`: `shared_places` 중 `status === 'saved'` (`💌 가고 싶은 곳`)
  2. `revisit`: `visits` 중 `bothWantRevisit(v)` (`💞 둘 다 또갈래`)
- **필터 규칙**:
  - **출처 필터**: `전체` / `💌 가고 싶은 곳` / `💞 둘 다 또갈래`
  - **동네 필터**: 현재 출처에 해당하는 후보들의 `region.trim()`을 중복 제거해 칩으로 노출(빈 동네 제외).
  - **카테고리 필터 (`shared_places`에 `category` 없음 해결)**:
    - `SharedPlace`에는 `category` 필드가 없다(`types.ts:93-110`). `전체` 상태에서 카테고리 칩을 보여주면 "가고 싶은 곳"이 이유 없이 전부 사라져 혼동을 준다.
    - 따라서 **카테고리 칩은 출처가 `💞 둘 다 또갈래`일 때만 노출**하는 것이 가장 직관적이다(추후 2차 배치 등에서 `shared_places`에 카테고리가 생기면 그때 확장).

### 2-2. 진입점 & 화면 형태 (360px 모바일 레이아웃 검증)
- **홈 상단 헤더 추가는 반대**: `HomePage.tsx:96-121` 헤더는 이미 `또갈래💗` + `[공유함]` + `[모아보기]` + `[PartnerSwitcher]`로 360px 모바일 폭을 꽉 채운다. 4번째 버튼을 넣으면 줄바꿈/잘림 위험이 크다.
- **권장 구조**: 독립 페이지 **`/roulette`** (`BareLayout`, `TopBar back title="오늘 어디 가지? 🎲"`)
  - 이유: 모달로 띄우면 iOS 사파리 `body` 스크롤 잠금·안전영역 이슈와 뒤로가기 처리를 별도 관리해야 하지만, 전용 페이지는 라우터 뒤로가기와 URL 공유가 자연스럽다.
- **권장 진입점 3곳 (모두 `/roulette`로 연결)**:
  1. **홈 (`HomePage.tsx`)**: `CoupleCard` 바로 아래(미확인 공유 배너 위 또는 아래) 컴팩트 1줄 진입 카드/버튼 (`🎲 오늘 어디 가지? · 후보 N곳 중 룰렛 돌리기 →`)
  2. **공유함 (`SharedPlacesPage.tsx`)**: `가기 전` 탭에 1곳 이상 있을 때 상단 보조 버튼 (`🎲 여기서 골라줘`)
  3. **모아보기 (`CollectionsPage.tsx`)**: `또 갈 곳` 탭 상단 보조 버튼 (`🎲 랜덤 뽑기`)

### 2-3. 빈 풀(0건) · 1건 · 재추첨 UX
- **전체 후보 0건**: `EmptyState` (`🎲 아직 돌릴 후보가 없어`) + 2개 CTA:
  - `[💌 가고 싶은 곳 추가하기]` (`/share`)
  - `[💗 데이트 기록 남기기]` (`/new`)
- **필터 조합으로 인해 0건** (전체 후보는 1건 이상): `EmptyState` + `[필터 초기화]` 버튼 우선 제공.
- **후보 1건**: 억지 회전 없이 `"후보가 딱 1곳이라 바로 당첨! 💘"` 결과 카드 즉시 표시.
- **`[🎲 다시 돌리기]` (후보 2건 이상)**: 직전 당첨 `lastPickedId`를 제외하고 추첨해 같은 장소가 연속 당첨되는 답답함을 방지.

### 2-4. 애니메이션 & 결과 카드 액션
- **애니메이션**: 외부 라이브러리 없이 순수 JS 감속 `setTimeout` 체인(약 1.3초, 12~14틱: 45ms → 60ms → ... → 280ms)으로 중앙 카드의 후보명·동네·출처 배지가 슬롯처럼 빠르게 넘어가다 멈춤 + 당첨 순간 `<HeartBurst />`.
- **접근성 (`prefers-reduced-motion`)**: `window.matchMedia('(prefers-reduced-motion: reduce)').matches`가 true면 셔플 루프를 건너뛰고 즉시 당첨 결과 표시(기존 `index.css:186-194`와 정책 통일). 언마운트·연타 시 기존 타이머 `clearTimeout` 및 `spinning` 중 버튼 비활성화.
- **당첨 결과 카드 액션**:
  - 공통: `[🗺️ 지도 앱으로 열기]` (기기 선호 지도 앱 `usePreferredMapApp` 반영; `shared`는 `item.mapUrl || placeUrl(...)`, `revisit`는 `placeUrl(...)`)
  - 예약 링크가 있을 때 (`shared.reservationUrl` 또는 `findReservationLink(visit.links)`): 강조 버튼 `[📅 예약 바로가기]`
  - 상세 이동: `shared` → `[💌 공유함에서 보기]` (`/shared`), `revisit` → `[💗 기록 보러가기]` (`/places/${visit.id}`)
  - 하단: `[🎲 다시 돌리기]`

### 2-5. 수정·추가 예정 파일 (아이디어 2)
- 신규: `dulkok/src/lib/roulette.ts` (후보 병합·필터·직전 제외 추첨 순수 함수), `dulkok/src/pages/RoulettePage.tsx`
- 수정: `dulkok/src/App.tsx` (`/roulette` 라우트 등록), `dulkok/src/pages/HomePage.tsx`, `dulkok/src/pages/SharedPlacesPage.tsx`, `dulkok/src/pages/CollectionsPage.tsx`

---

## 3. 아이디어 3: 입맛 싱크로율 %

### 의견: **찬성 (재방문 유사도 공식 보완 + 엣지 케이스 규칙 추가)**

### 3-1. 공식 검토 및 보완 제안
Claude 초안(`ratingSim = 1 - |a - b| / 4.5`, `revisitMatch`, 가중 평균, 최소 3곳)은 직관적이고 매우 좋다. 여기에 **2가지 개선**을 제안한다.

1. **재방문 의사 유사도를 이진(0/1) 대신 3단계 연속 점수(0 / 0.5 / 1)로 계산**
   - `RevisitIntent`는 순서형(`yes = 2`, `maybe = 1`, `no = 0`)이다.
   - 단순 일치 여부(`a === b ? 1 : 0`)는 `또 갈래 vs 무난해요`와 `또 갈래 vs 한 번 충분`을 똑같이 0점으로 취급해 체감보다 점수가 억울하게 깎인다.
   - 보완식:
     $$\text{revisitSim}(v) = 1 - \frac{|\text{rank}(a) - \text{rank}(b)|}{2} \in \{0,\ 0.5,\ 1\}$$
2. **장소별 통합 점수 `pairScore(v)` 하나로 전체 %와 최다 일치/불일치 동시 산출**
   $$\text{pairScore}(v) = 0.65 \times \left(1 - \frac{|r_a - r_b|}{4.5}\right) + 0.35 \times \text{revisitSim}(v)$$
   - 전체 싱크로율: `Math.round(avg(pairScore) * 100)` (`0 ~ 100%`)
   - 별점(0.65)과 재방문 의사(0.35)를 함께 반영하므로, "별점은 4.0/4.0인데 한 명은 또갈래·한 명은 한 번 충분" 같은 온도차도 정확히 잡힌다.

### 3-2. 엣지 케이스 & 티어 멘트
- **최소 조건 (`pairedCount < 3`)**: 퍼센트 대신 진행 힌트 카드 표시 (`"둘 다 후기를 남긴 곳이 3곳 이상 모이면 싱크로율이 열려! (현재 N/3곳)"` + `/collections?tab=pending` 바로가기 링크).
- **"딱 맞은 곳" (`mostAligned`)**: `pairScore` 최고점 장소 1곳 (동점 시 `averageRating` 높은 순 → `visitDate` 최신순).
- **"가장 의견이 갈린 곳" (`mostDivergent`)**: `pairScore` 최저점 장소 1곳 (동점 시 별점 차 큰 순 → `visitDate` 최신순).
  - **중요 가드**: 만약 최저 점수가 `>= 0.95`라면(모든 장소에서 둘 다 거의 똑같은 별점·재방문 의사) 억지로 한 곳을 "가장 의견이 갈린 곳"으로 찍지 않고 **`"아직 의견이 갈린 곳이 없어! 완전 소울메이트 💞"`** 문구로 대체한다. (자연스럽게 `mostAligned.id === mostDivergent.id` 충돌도 방지됨.)
- **티어 멘트 (딸기우유 톤)**:
  - `85% ~ 100%`: `영혼의 단짝 입맛 💞`
  - `70% ~ 84%`: `꽤 잘 맞는 찰떡 커플 🍓`
  - `55% ~ 69%`: `서로 다른 매력 발견 중 👀`
  - `0% ~ 54%`: `반대라서 더 재밌는 조합 🎢`
- **시크릿 후기(아이디어 1)와의 상호작용**:
  - 계산 대상이 오직 `Boolean(v.reviews.partner_a && v.reviews.partner_b)`인 방문뿐이므로, 내가 아직 안 쓴 짝꿍 단독 리뷰는 아예 입력에서 제외된다 → **시크릿 누설 0% 보장**.

### 3-3. 보너스 발견 (함께 정리 권장)
- `dulkok/src/pages/ProfilePage.tsx:185`의 `<TopBar title="우리" />`가 로딩 상태(`L136`, `title="정보"`) 및 하단 탭(`정보`)과 불일치한다. 1차 배치에서 `ProfilePage.tsx`를 수정할 때 `"정보"`로 통일하면 깔끔하다.

### 3-4. 수정 예정 파일 (아이디어 3)
- 수정: `dulkok/src/lib/stats.ts` (`TasteSyncStats` 인터페이스 + `computeTasteSync(visits)` 추가), `dulkok/src/pages/ProfilePage.tsx` (데이트 성향 리포트 카드 안에 입맛 싱크로율 섹션 추가 + `TopBar` 제목 `"정보"` 통일)

---

## 4. 아이디어 4: 지도에 가고 싶은 곳 핀

### 의견: **조건부 찬성 — 2차 배치로 연기 추천**

기능 자체는 PinPin의 Wish→Memory 경험을 또갈래에 완성하는 강력한 기능이지만, 아래 기술·운영 선행 조건 때문에 1차 배치에 묶지 않고 **별도 2차 배치**로 진행하는 것이 안전하다.

### 4-1. DB 스키마 & 권한 요구사항
1. `dulkok/supabase/schema.sql`:
   - `shared_places`에 `lat double precision`, `lng double precision` 추가.
   - CHECK 제약 3종:
     - `lat is null or lat between -90 and 90`
     - `lng is null or lng between -180 and 180`
     - `(lat is null) = (lng is null)` (한쪽 좌표만 저장되는 반쪽 상태 방지)
   - **필수 권한 갱신 (`schema.sql:347-348`)**: 현재 `shared_places`는 컬럼 단위 `grant update (...)`로 잠겨 있으므로, `lat, lng`를 `grant update` 목록에 반드시 추가해야 한다. 누락 시 지연 지오코딩 결과 저장 및 수정 시 `42501` 권한 오류 발생.
2. **운영 DB 반영 경로**: 현재 리포 수정만으로는 운영 Supabase에 반영되지 않으므로, 사용자가 Supabase SQL Editor에서 마이그레이션 SQL을 실행하거나 Management Token을 제공해야 한다.

### 4-2. `dulkok/public/privacy.html` 갱신 필요 여부
- **필요함**. 현재 `privacy.html:61-62`는 다음과 같다:
  - `데이트 기록: 장소 이름·지역·주소·전화번호·위치(위도·경도)·링크, ...`
  - `공유한 장소: 짝꿍에게 보낸 장소와 메모`
- `shared_places`에 위도·경도를 저장하게 되면 62행에 **`위치(위도·경도)`**와 링크를 명시하고 시행일을 갱신해야 실제 수집 항목과 100% 일치한다.

### 4-3. 카카오 Geocoder 무료 쿼터 & 지연 지오코딩 리스크
- **무료 쿼터 안전성**: 카카오 로컬 API 무료 일일 한도(수십만 건) 대비 커플 2인 사용량은 극소량이므로 **과금·쿼터 초과 위험은 사실상 없다**.
- **실제 주의할 기술 리스크 3가지**:
  1. **실패 행 무한 재시도 방지**: 기존 `shared_places` 중 `address`가 비었거나(`naver.me` 단축 URL만 붙여넣은 경우) 지오코딩이 실패(`null`)하는 행이 `MapPage` 진입마다 재요청되지 않도록, 세션 내 시도 완료 `Set<string>` 관리 + `address` 있는 행만 대상 + 마운트당 최대 5건 순차 처리 + 성공 시에만 `sharedPlaceRepository.update`로 `lat/lng` 캐시.
  2. **주소 없는 공유 장소 커버율**: `ShareReceivePage`에서 주소 없이 장소명+`naver.me`만 저장하면 좌표가 안 찍힌다. 2차 구현 시 `ShareReceivePage` 저장 시 `geocodeAddress(address)` 우선 시도 + 필요 시 사용자가 지도/검색으로 핀을 콕 고를 수 있는 선택 UI(`LocationPicker`/`PlaceSearch` 재사용)를 함께 검토하는 편이 좋다.
  3. **`MapPage.tsx` 시각화·상태 분기**:
     - 다녀온 곳(하트 사진 핀: 핑크/골드) vs 가고 싶은 곳(예: 점선/라일락 편지·리본 핀 `💌` 등 확실한 시각 구분).
     - `selectedItem`을 `{ kind: 'visit', visit } | { kind: 'shared', item }`으로 통합하고, `shared` 핀 선택 시 하단에 예약 바로가기·`다녀왔어! 기록으로 옮기기`가 담긴 전용 컴팩트 카드 표시.
     - 필터 칩에 `💌 가고 싶은 곳` 추가 및 `VisitFormPage.tsx:72-74`에서 `fromShared` 전환 시 `fromShared.lat/lng`를 초기 `pos`로 자동 인계.

### 4-4. 2차 배치 수정 예정 파일 (참고)
- DB/문서: `dulkok/supabase/schema.sql`, `dulkok/public/privacy.html`
- 코드: `dulkok/src/types.ts`, `dulkok/src/repositories/sharedPlaceRepository.ts`, `dulkok/src/pages/ShareReceivePage.tsx`, `dulkok/src/pages/MapPage.tsx`, `dulkok/src/pages/VisitFormPage.tsx`

---

## 5. Claude에게 제안하는 최종 실행 계획 (사용자 보고용)

1. **1차 배치 (승인 즉시 착수 · DB 변경 없음 · 완전 무료)**:
   - **Step 1**: 시크릿 후기 (`match.ts` SSOT + 10개 지점 누설 차단 + `[미리 볼래]` + 기기별 토글 + 저장 시 `HeartBurst` 봉인 해제)
   - **Step 2**: 입맛 싱크로율 % (`stats.ts` 3단계 재방문 보완 공식 + `ProfilePage.tsx` 리포트 카드 + `TopBar` `"정보"` 통일)
   - **Step 3**: "오늘 어디 가지?" 룰렛 (`/roulette` 페이지 + 감속 셔플/`prefers-reduced-motion` + 홈·공유함·모아보기 3곳 진입)
   - **Step 4**: `tsc -b` + `oxlint` + `npm run build` + Claude↔Antigravity 교차 검증 후 배포.
2. **2차 배치 (사용자 의향 확인 후 별도 착수)**:
   - 지도에 가고 싶은 곳 핀 (`shared_places.lat/lng` 마이그레이션 + `grant update` + `privacy.html` 개정 + `MapPage`/`ShareReceivePage`/`VisitFormPage` 연동).
