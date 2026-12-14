# 교차 검증 리포트: 재미 기능 1차 묶음 — 시크릿 후기 · 입맛 싱크로율 · 룰렛 개선 (2026-12-14)

- **검토 대상**: `dulkok/src/lib/match.ts`, `dulkok/src/hooks/secretReview.ts`, `dulkok/src/lib/stats.ts`, `dulkok/src/components/VisitCard.tsx`, `dulkok/src/components/ShareSheet.tsx`, `dulkok/src/pages/HomePage.tsx`, `dulkok/src/pages/CollectionsPage.tsx`, `dulkok/src/pages/VisitDetailPage.tsx`, `dulkok/src/pages/ProfilePage.tsx`, `dulkok/src/lib/roulette.ts`, `dulkok/src/pages/RoulettePage.tsx`
- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **종합 판정**: **통과 (PASS — 차단·중간 이슈 없음, 권장 보완 Low 2건 · Nit 3건)**
  - 회의안의 개별 헬퍼 방식 대신 **`maskVisit` 단일 가린 사본 패턴**으로 통일한 설계 변경에 **적극 찬성**한다. 멱등성(`maskVisit(maskVisit(v)) === maskVisit(v)`) 덕분에 기존 계산 함수(`averageRating`, `anyWantRevisit`, `computeCoupleStats`, `buildShareText`)를 건드리지 않고 11개 누설 지점을 빠짐없이 차단했다.
  - 배포를 막는 버그나 누설은 없으며, 아래 Low 2건(각 1줄 가드)만 반영하면 엣지 케이스까지 완벽해진다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/lib/match.ts` | **통과** | `isPartnerReviewHidden` + 멱등 `maskVisit`(`reviews[other]` 키 삭제 + `sealedPartner` 태깅) 설계 매우 깔끔함. 원본 불변. |
| `dulkok/src/hooks/secretReview.ts` | **통과** | `useSyncExternalStore` + 탭 간 `storage` 동기화 + `useVisitMasker` 안정 콜백(`useCallback([me, on])`) 모두 `mapApp.ts` 패턴과 일관됨. |
| `dulkok/src/components/VisitCard.tsx` | **통과** | 내부에서 `useVisitMasker()` 적용 → 홈·모아보기·캘린더·지도 4곳의 기본/compact 카드가 일괄 차단됨. 이미 가린 사본이 들어와도 `sealedPartner` 유지. |
| `dulkok/src/components/ShareSheet.tsx` | **통과** | `mask(rawVisit)` 기준으로 `hasReview`와 `buildShareText` 계산. 상세에서 `[미리 볼래]`를 눌렀더라도 공유 시트에선 다시 가려져 외부 오발송도 방지됨. |
| `dulkok/src/pages/HomePage.tsx` | **통과** | `rawVisits?.map(mask)`로 검색(`hay`)·별점순 정렬·상단 전체 평균(`avgAll`) 전부 차단. `both-yes` 필터도 양쪽 리뷰 필요라 누설 없음. |
| `dulkok/src/pages/CollectionsPage.tsx` | **통과** | `oneRevisit`와 탭 배지 수에서 봉인된 짝꿍 `'yes'` 제외. `pendingList`는 의도대로 원본 사용(`내 차례야 →` 유지) + 카드 내부는 `VisitCard`가 마스킹. |
| `dulkok/src/pages/VisitDetailPage.tsx` | **통과 (Low 1건 · Nit 1건)** | 요약 배너(`🔒`), 봉인 카드, `[👀 그냥 미리 볼래]`(`peekedId` 기록별 격리), 공개 시 팝인+`HeartBurst` 동작 정상. 단, **짝꿍이 후기를 지우거나 다른 탭에서 설정을 끌 때의 오작동 방지(Low 1건)** 권장. |
| `dulkok/src/lib/stats.ts` | **통과 (Low 1건)** | 65/35 가중 + 3단계 `REVISIT_RANK` + `Math.min(4.5, ...)` 클램핑 + 0.95 소울메이트 가드 정확함. 모든 장소 점수가 동일(<0.95)할 때 `aligned === divergent` 동일 장소 방지(Low 1건) 권장. |
| `dulkok/src/pages/ProfilePage.tsx` | **통과 (Nit 1건)** | 성향 리포트 마스킹 + `(봉인 N개 🔒)` 표기, `TasteSyncSection`(잠김/열림/360px 말줄임), `SecretReviewSetting`(`role="switch"`·`aria-checked`) 모두 깔끔. 봉인만 있을 때 페르소나 문구(Nit 1건) 참고. |
| `dulkok/src/lib/roulette.ts` & `RoulettePage.tsx` | **통과 (Nit 1건)** | 이전 검토 보완 4건(오프라인 `paused` 폴백, `liveWinner`, 순차 셔플, `CATEGORIES` 순서) 모두 정확히 반영 확인. |

---

## 2. 시크릿 후기 중점 확인 (4개 질문)

### ① 회의안 누설 표 11곳 전수 점검
| # | 지점 | 상태 | 확인 |
|---|---|---|---|
| 1 | `VisitDetailPage` `SummaryBanner` (`averageRating`) | **차단됨** | `visit.sealedPartner`일 때 `🔒` + `"🔒 ○○는 벌써 남겼어! 내 한 줄을 쓰면 열려"` |
| 2 | `VisitDetailPage` `ReviewSlot` | **차단됨** | `!review && visit.sealedPartner === pid` 분기에서 봉인 카드 표시 |
| 3 | `VisitCard` (기본·compact — 홈/모아보기/캘린더/지도) | **차단됨** | 내부 `useVisitMasker()` 적용 (`🙈` / `"🔒 ○○의 후기 봉인 중"`) |
| 4 | `HomePage` 검색 `hay` | **차단됨** | `rawVisits.map(mask)` 결과로 인덱싱 |
| 5 | `HomePage` 별점순 정렬 (`sort === 'rating'`) | **차단됨** | 마스킹 사본의 `averageRating`이 `null` → `-1` 처리 |
| 6 | `HomePage` 상단 전체 평균 `avgAll` | **차단됨** | 마스킹 사본의 `Object.values(v.reviews)`만 합산 |
| 7 | `CollectionsPage` `oneRevisit` + 탭 배지 | **차단됨** | `(visits ?? []).map(mask)`로 필터링, 탭 배지 합계 연동 |
| 8 | `ShareSheet` & `lib/share.ts` | **차단됨** | `ShareSheet`가 `useVisitMasker()(rawVisit)` 적용 후 `buildShareText` 호출 |
| 9 | `ProfilePage` & `lib/stats.ts` | **차단됨** | `computeCoupleStats(maskedVisits, photoCount)` + `(봉인 N개 🔒)` 표기 |
| 10 | `MapPage` / `CalendarPage` | **차단됨** | `MapPage` `isGoldPin`·`hasAnyBothRevisit`은 둘 다 써야 참(안전), 하단 `VisitCard compact`는 3번으로 차단. `CalendarPage` 셀은 사진·카테고리만 표시(안전), 하단 `VisitCard compact`는 3번으로 차단. |
| 11 | `HomePage` `both-yes` / `Roulette` / `TasteSync` / `VisitFormPage` / 알림 / JSON 백업 | **안전 / 의도된 원본** | `bothWantRevisit`·`computeTasteSync`는 둘 다 써야 동작, `VisitFormPage`는 `reviews[me]`만 참조, 리뷰 저장 알림 없음, JSON 백업은 원본 보관 목적. |

→ **놓친 누설 지점 없음.**

### ② `VisitDetailPage` 공개 감지(`prevSealed`) & `peekedId` 격리
- **`peekedId` 격리 — 통과**: `string | null`로 특정 기록 ID를 저장하고 `peekedId === rawVisit.id`로 비교하므로(`L45, L48`), 다른 기록 `/places/:otherId`로 이동해도 미리 보기 상태가 새지 않는다. 뒤로 나갔다 다시 들어오면 언마운트로 초기화된다.
- **공개 감지 — Low 1건 (권장 보완)**:
  - 현재 `VisitDetailPage.tsx:52-57`은 `prev.id === now.id && prev.sealed && !now.sealed`만 본다.
  - 만약 봉인된 기록을 보는 도중 **③ 짝꿍이 자기 후기를 삭제**(`RealtimeSync`로 `reviews[other]`가 사라짐)하거나 **다른 탭에서 시크릿 후기 스위치를 OFF**로 바꾸면, `sealedPartner`가 `partner_b → undefined`로 바뀌면서 **후기를 완성하지 않았는데도 `SummaryBanner`에서 축하 `HeartBurst`가 터진다** (`"아직 아무도 후기를 안 남겼어"` 위에서 하트 폭발).
  - **제안 (1줄 보강)**:
    ```tsx
    const bothReviewed = Boolean(rawVisit?.reviews.partner_a && rawVisit?.reviews.partner_b)
    // L55: 실제로 둘 다 후기가 채워져 봉인이 풀렸을 때만 하트 뿅 (+ 주석대로 미리 보기로 이미 연 경우 제외)
    if (prev.id === now.id && prev.sealed && !now.sealed && bothReviewed && peekedId !== now.id) {
      setRevealBurst((n) => n + 1)
    }
    ```
  - *(참고 Nit: `L173`의 `pid !== membership?.slot`은 `ReviewSlot`의 `mine = me === pid`와 일관되게 `const { me, membership } = useCurrentPartner()`에서 `pid !== me`로 쓰면 `membership === null`일 때도 안전하다.)*

### ③ 실시간 갱신·짝꿍 후기 삭제 엣지
- 짝꿍이 실시간으로 후기를 **추가**하면: `sealedPartner`가 `undefined → partner_b`로 전환되며, 내가 아직 안 썼다면 즉시 봉인 카드로 바뀐다(정상).
- 짝꿍이 실시간으로 후기를 **삭제**하면: 위 ②의 `bothReviewed` 1줄만 추가하면 하트 오발 없이 깔끔하게 `"후기를 기다리는 중… 💌"`으로 돌아간다.

### ④ 시크릿 끈 기기와 켠 기기가 섞일 때
- **통과**: `ttogallae.secretReview`는 순수 기기별 `localStorage` 표시 설정이며 서버/DB를 전혀 바꾸지 않는다. 한쪽은 봉인 화면, 다른 쪽은 즉시 열람 화면으로 각자 독립 동작하며 동기화 충돌이 없다.

---

## 3. 입맛 싱크로율 · 룰렛 추가 확인 (Low 1건 · Nit 2건)

1. **`lib/stats.ts:160` (Low — 모든 장소 점수가 동일할 때 같은 장소 중복 표시 방지)**:
   - 둘 다 후기를 남긴 3곳 이상이 **모두 같은 `pairScore`(< 0.95), 같은 평균 별점·별점 차**를 가지면 `aligned`와 `divergent` 둘 다 `newer` 정렬로 **같은 장소**를 고르게 되어, `"💘 제일 잘 맞은 곳"`과 `"🔥 의견이 갈린 곳"`에 같은 장소 이름이 나란히 뜰 수 있다.
   - **제안 (1줄 가드)**:
     ```ts
     mostDivergent:
       divergent.score >= 0.95 || divergent.visit.id === aligned.visit.id
         ? null
         : { visit: divergent.visit, score: divergent.score },
     ```
2. **`ProfilePage.tsx:445` (Nit — 봉인 후기만 있을 때 페르소나 문구)**:
   - 짝꿍이 후기를 1개 썼는데 내가 안 써서 봉인된 상태면 `pStats.reviewCount === 0`, `sealedCount(pid) === 1`이 된다. 이때 상단 배지가 `"아직 첫 후기를 기다리는 중 💌"`인데 아래에는 `"남긴 후기 0개 (봉인 1개 🔒)"`가 같이 보여 살짝 어색하다.
   - `pStats.avgRating === null ? (sealedCount(pid) > 0 ? '내 후기 남기면 공개 🔒' : '아직 첫 후기를 기다리는 중 💌') : pStats.personaLabel`로 바꾸면 자연스럽다.
3. **`RoulettePage.tsx:248` (Nit — `liveWinner` 버튼 문구 통일)**:
   - 당첨 뒤 실시간으로 그 장소가 지워지면 `liveWinner`가 `null`이 되어 당첨 카드와 액션은 사라지는데, 버튼(`L248`)만 `winner ? '🎲 다시 돌리기' : '🎲 룰렛 돌리기'`를 참조한다. `liveWinner ? '🎲 다시 돌리기' : '🎲 룰렛 돌리기'`(및 `L77`도 `liveWinner?.id ?? null`)로 맞추면 깔끔하다.
