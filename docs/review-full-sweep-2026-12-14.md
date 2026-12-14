# 전체 교차 점검 리포트: 오늘 작업분 전수 리뷰 (`2420bb8..main` + `feature/date-cost`) (2026-12-14)

- **점검 범위**:
  - `main` (`2420bb8..ade4229`, 5개 기능 커밋: 로그인 유지·소셜 연결 / 시크릿 후기·싱크로율·룰렛 / 알림 스위치·카카오 칸 / 진짜 또 갔다·추억 카드·폴라로이드 / 지도 내 장소 검색 통합)
  - 미머지 브랜치 `feature/date-cost` (`c78fc0a`, `C:\Users\junghan\Desktop\ttogallae-cost`)
- **직접 실행 검증**:
  - `main` (`dulkok`): `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0, 841.75 kB / gzip 244.83 kB)
  - 3-way 머지 시뮬레이션: `git merge-tree --write-tree main feature/date-cost` → **exit 0 (충돌 0건)**
- **종합 판정**: **양호 — 차단(High) 0건 · Medium 2건 · Low 5건 · Nit 4건**
  - 시크릿 후기 봉인(`useVisitMasker`)은 전 화면·전 계산 지점에서 **누설 0건**으로 탄탄하게 지켜지고 있으며, 이전 개별 리뷰에서 지적된 항목들도 거의 전부 코드에 반영돼 있다.
  - 다만 교차 기능/타이밍 관점에서 **Medium 2건**(① `LocationPicker` `ResizeObserver` vs `selectedRef` 1프레임 경합, ② 재방문 `🔁` × 룰렛 `🎲` 중복 후보)과 **Low 1건**(사귄 날 이전 기록의 `"만난 지 -N일째"` 출력)은 지금 정리해 두면 완성도가 크게 올라간다.

---

## 1. 심각도별 발견 목록

### High (0건)
- 발견 없음. (`feature/date-cost`의 `parseWon` 정규식 High는 `c78fc0a`에서 수정 완료 확인.)

---

### Medium (2건)

#### M1. `LocationPicker`의 `ResizeObserver` vs `useEffect(selectedRef)` 1프레임 타이밍 경합
- **위치**: `dulkok/src/components/MiniMap.tsx:155-158, 235-239, 258-262`
- **재현 시나리오**:
  1. 기록 작성 → `[지도에서 고르기]`에서 검색어를 입력해 결과 목록 시트를 연다(`listOpen = true`, `selected = null`).
  2. 목록에서 장소를 탭하면 `selectItem`(`L253-263`)이 `setSelected(item); setListOpen(false); map.setCenter(...)`를 호출한다.
  3. React 커밋으로 하단 확인 바(~145px)가 마운트되면서 `mapBoxRef` 높이가 줄어든다. 이때 브라우저의 **`ResizeObserver` 콜백은 페인트 직전(passive `useEffect`보다 먼저)** 실행된다.
  4. `selectedRef.current = selected`는 passive `useEffect`(`L156-158`)에 있어 이 순간 `selectedRef.current`가 아직 `null`이다. 결국 `map.relayout()`만 실행되고 `if (sel) map.setCenter(...)`가 건너뛰어져, 저사양 폰/iOS Safari에서 중앙 하트 핀과 선택한 번호 핀이 세로로 약 70px 어긋난 채 남을 수 있다.
- **고칠 방향**:
  - `selectItem` 안에서 `selectedRef.current = item`을 동기적으로 먼저 대입하고, `onDragStart`(`L219`)·`runSearch`(`L301`)·`handleMyLocation`에서도 `selectedRef.current = null`을 동기 갱신한다(또는 `useEffect`를 `useLayoutEffect`로 변경).

#### M2. 재방문(`🔁`) × 룰렛(`🎲`) 상호작용 — 같은 장소를 여러 번 "둘 다 또갈래" 하면 룰렛에 중복 등장
- **위치**: `dulkok/src/lib/roulette.ts:25`, `dulkok/src/pages/HomePage.tsx:104-105`
- **재현 시나리오**:
  1. 같은 카페를 2회 방문하고 두 번 다 둘 다 `'또 갈래'`를 선택한다(`v1`, `v2`).
  2. `lib/memories.ts:43-48`은 `visitChainsOf(visits)`로 장소 체인을 묶고 최신 방문만 보지만, `roulette.ts:25`와 `HomePage.tsx:105`(`RouletteEntry`)는 체인을 합치지 않아 `v:v1`, `v:v2` 2건이 후보에 들어간다.
  3. 결과적으로 ① 실제 1곳이 "후보 2곳"으로 표시되고, ② 당첨 확률이 2배가 되며, ③ `[🎲 다시 돌리기]`에서 `lastId`(`v:v1`)만 제외하므로 `v:v2`가 뽑혀 **같은 장소가 연속 당첨**될 수 있다. 또한 1번째는 `'또 갈래'`였지만 2번째에서 `'한 번으로 충분'`으로 마음이 바뀐 장소도 1번째 기록 때문에 계속 룰렛에 남는다.
- **고칠 방향**:
  - `roulette.ts`에 `revisitCandidates(visits)` 헬퍼를 두고 `visitChainsOf(visits)`의 각 체인 마지막 방문(`latest`)이 `bothWantRevisit(latest)`일 때만 1건 추가한다. `HomePage.tsx` `RouletteEntry`도 같은 헬퍼(또는 개수 함수)를 써서 홈 표시 후보 수와 룰렛 실제 후보 수를 일치시킨다.

---

### Low (5건)

#### L1. 사귄 날 이전 기록에서 `"만난 지 0일째"` / `"만난 지 -N일째"` 표시 (폴라로이드 이미지 포함)
- **위치**: `dulkok/src/components/ShareSheet.tsx:90`, `dulkok/src/components/VisitCard.tsx:114`, `dulkok/src/pages/VisitDetailPage.tsx:147`
- **재현 시나리오**:
  - 사귄 날(`anniversaryDate`)이 `2026-06-01`인 커플이 썸 타던 시절(`2026-05-27`) 기록을 남기면 `dayCount()`가 `-4`(하루 전이면 `0`)를 반환한다.
  - `HomePage` `CoupleCard`(`L35`)와 `ProfilePage`(`L291`)는 `days >= 1 ? 'D+N' : 'D-(1-N)'`로 안전 처리했지만, 위 3곳은 `만난 지 ${days}일째`를 그대로 출력해 카드·상세·**저장용 폴라로이드 이미지**에 `"만난 지 -4일째"` / `"만난 지 0일째"`가 찍힌다.
- **고칠 방향**:
  - `lib/dday.ts`에 `formatVisitDayLabel(anniversaryYmd, visitYmd)` 같은 공용 헬퍼를 추가(`days >= 1 ? '만난 지 N일째' : '사귀기 N일 전'`, 또는 `days < 1`일 때 생략)해 3곳을 통일한다.

#### L2. 삭제된 `NaverPlaceImport.tsx`의 잔여 미사용 함수 (`geocodeAddress`)
- **위치**: `dulkok/src/lib/kakao.ts:166-176`
- **재현 시나리오**:
  - `PlaceSearch.tsx`·`NaverPlaceImport.tsx` 삭제 후 `dulkok/src` 전역에서 `geocodeAddress` 호출처가 0건이다. 프로덕션 번들에는 트리쉐이킹으로 포함되지 않지만 데드 코드로 남아 있다.
- **고칠 방향**:
  - 향후 공유함 지도 핀 등에서 재사용할 계획이 없다면 삭제, 계획이 있다면 1줄 주석으로 보존 사유 명시.

#### L3. `ShareSheet` · `Gallery` 확대 모달의 iOS Safari 배경 스크롤 체이닝
- **위치**: `dulkok/src/components/ShareSheet.tsx:128-134`, `dulkok/src/pages/VisitDetailPage.tsx:474`
- **재현 시나리오**:
  - `LocationPicker`(`MiniMap.tsx:173-181`)는 `body.style.overflow = 'hidden'`으로 배경을 잠그지만, `ShareSheet`와 `Gallery` 확대 모달에는 `overscroll-contain`이나 스크롤 잠금이 없다.
  - iOS Safari/PWA에서 `ShareSheet`에 폴라로이드를 만든 뒤 시트 끝까지 스크롤하거나 반투명 배경을 드래그하면 뒤쪽 `VisitDetailPage`가 함께 움직인다.
- **고칠 방향**:
  - `ShareSheet` 시트 본문(`L133`)과 미리보기 `<pre>`(`L160`)에 `overscroll-contain`을 붙이고, 반투명 배경(`L128`, `VisitDetailPage.tsx:474`)에 `touch-none` 또는 모달 열림 중 스크롤 잠금 적용(현재 `LocationPicker`와 동시 오픈 경로는 없어 `body.style.overflow` 충돌은 없음).

#### L4. `ttogallae.memoryDismissed`가 계정 구분 없이 기기 전역 날짜로 저장됨
- **위치**: `dulkok/src/pages/HomePage.tsx:49-72`
- **재현 시나리오**:
  - 같은 폰에서 계정 A가 오늘의 추억 카드 `[X]`를 눌러 닫은 뒤(`ttogallae.memoryDismissed = '2026-12-14'`), 로그아웃하고 계정 B로 로그인하면 계정 B의 오늘 추억 카드도 당일 동안 뜨지 않는다.
- **고칠 방향**:
  - 값을 `${userId}:${today}`로 저장하거나 `signOut()`(`hooks/auth.tsx`)에서 `ttogallae.memoryDismissed`를 함께 제거한다.

#### L5. `dulkok/README.md`가 이전 기능 기준으로 뒤처져 있음
- **위치**: `dulkok/README.md:31, 44` 및 기능 목록 전반
- **재현 시나리오**:
  - 하단 탭을 여전히 `"우리"`(`L31`, 현재 `"정보"`)로, 온도차 배지를 `"⚖️"`(`L44`, 현재 `"🫧"`)로 적고 있으며 오늘 추가된 소셜 로그인/연결·로그인 유지·공유함·시크릿 후기·입맛 싱크로율·룰렛·재방문·추억 카드·폴라로이드·지도 내 검색이 반영돼 있지 않다.
- **고칠 방향**:
  - `feature/date-cost` 머지 시점에 `dulkok/README.md`를 한 번 최신화한다.

---

### Nit (4건)

1. **`dulkok/src/pages/ProfilePage.tsx:180-186` — 프로필 편집 타이핑마다 통계 재계산**: `editing === true` 상태에서 애칭 input(`myName`)을 한 글자 입력할 때마다 `visits.map(mask)`, `computeCoupleStats`, `computeTasteSync`, `upcomingAnniversaries`가 매 렌더 실행된다. `useMemo`로 감싸면 깔끔하다.
2. **`dulkok/src/lib/revisits.ts:69, 71, 83` — 버킷 누적 시 배열 스프레드**: `[...(map.get(k) ?? []), v]` 대신 `list.push(v)`를 쓰면 기록이 많아져도 불필요한 임시 배열 복사가 없다.
3. **`dulkok/src/pages/HomePage.tsx:173` — `r!.rating` non-null 단언**: 현재 `maskVisit`가 `delete`를 쓰므로 안전하지만 `match.ts:26`처럼 `.filter(Boolean)`으로 방어하면 더 견고하다.
4. **`dulkok/src/pages/HomePage.tsx:54`, `CalendarPage.tsx:48`, `VisitDetailPage.tsx:390` — `useState(todayYmd)` 자정 경계 고정**: iOS PWA를 백그라운드에 열어 둔 채 자정을 넘겨 복귀하면 새로고침 전까지 어제 날짜가 유지된다(경미).

---

## 2. 요청한 8개 점검 영역별 상세 판정

| # | 점검 영역 | 판정 | 핵심 확인 내용 |
|---|---|---|---|
| 1 | **기능 간 상호작용 & `useVisitMasker` 전 화면 일관성** | **부분 보완 (M2)** | **시크릿 후기 누설 0건 확인**: `VisitCard`(기본/compact), `VisitDetailPage`(`SummaryBanner`·`ReviewSlot`·`RevisitHistory`), `ShareSheet`(글+폴라로이드), `HomePage`(검색·별점순·`avgAll`·`MemoryCard`), `CollectionsPage`(`oneRevisit`+배지), `ProfilePage`(`stats`+`sealedCount`) 전수 통과. `TasteSync`·`Roulette`·`MapPage` 금핀은 양쪽 리뷰 필수라 안전. **단, 재방문 `🔁` × 룰렛 `🎲` 중복 후보(M2)** 발견. *(참고: 같은 좌표 재방문 2건은 `MapPage`에서 저줌 클러스터링·고줌 겹침 동작 — 기존 구조상 경미.)* |
| 2 | **`PlaceSearch`·`NaverPlaceImport` 삭제 여파 & `usePreferredMapApp`/`orderedMapApps` 효용** | **통과 (L2·L5)** | 코드베이스 전역 `PlaceSearch|NaverPlaceImport` 잔여 참조 **0건**. `geocodeAddress`(`kakao.ts:166`)만 미사용 잔존(L2). **`usePreferredMapApp`(7곳)과 `orderedMapApps`(`PlaceInfoCard`·`lib/share.ts`)는 외부 지도 열기·공유 링크 순서에 여전히 활발히 쓰이므로 유지가 옳다.** |
| 3 | **`remember = false`(`sessionStorage`) × `localStorage` 설정 & 로그아웃/계정 전환** | **통과 (L4)** | `authStorage`의 `setRememberEnabled`는 `sb-*` 키만 정리해 기기 설정(`mapApp`, `secretReview`, `deviceNotify`, `savedEmail`)과 충돌 없음. 멀티탭 `BroadcastChannel` 가드(`hooks/auth.tsx:31`) 정상. `signOut` 시 푸시 구독 정리 + `queryClient.clear()` + 양쪽 세션 삭제 정상. `pendingShare`는 `sessionStorage` + 소비 즉시 삭제, `pendingInvite`는 `ready` 진입 시 삭제로 누출 없음. `memoryDismissed`만 계정 키 미분리(L4). |
| 4 | **데이터 엣지 케이스 (0/1건 · 짝꿍 미가입 · 사진 0장 · 과거/미래일 · 긴 이름 · 같은 날 다수 방문)** | **부분 보완 (L1)** | 기록 0~1건·사진 0장(폴라로이드 카테고리 이모지 폴백)·짝꿍 미가입(`couple.joined?.[pid] === false` 안내)·긴 이름(`truncate` + `fitText` 그래핌 절단)·같은 날 다수 방문(`byDate` `visitDate → createdAt → id` 안정 정렬, 캘린더 합계) 모두 양호. **사귄 날 이전 날짜의 `"만난 지 -N일째"` 출력(L1)**만 보완 필요. |
| 5 | **iOS Safari & 홈 화면 PWA (폴라로이드 · 지도 키보드/`100dvh` · 알림 · 오버레이 잠금)** | **부분 보완 (M1·L3)** | 폴라로이드 2단계 생성→공유(`AbortError` 처리 + 길게 눌러 저장 안내), 알림 `ToggleSwitch` 직결 사용자 제스처 및 미지원 안내, 지도 검색 제출 `blur()` 및 `100dvh` 모두 적절. `LocationPicker` `ResizeObserver` `selectedRef` 1프레임 경합(M1)과 `ShareSheet`/`Gallery` 스크롤 체이닝(L3)만 보완 권장. `body.style.overflow`는 `LocationPicker` 단독 사용으로 중첩 충돌 없음. |
| 6 | **성능 (`visitChainsOf` · `maskVisit` · 홈/정보 재렌더)** | **통과 (Nit 1·2)** | `visitChainsOf`는 `WeakMap<PlaceVisit[], ...>` 캐싱으로 카드마다 O(1) 조회. `HomePage`의 `rawVisits.map(mask)`·`shown`·`MemoryCard`의 `pickMemory` 모두 `useMemo` 적용됨. `ProfilePage` 편집 중 통계 재계산(Nit 1)과 `revisits.ts` 스프레드 누적(Nit 2)만 경미한 개선 여지. |
| 7 | **`feature/date-cost` 머지 깔끔성 & DB 컬럼 미적용 방어** | **통과** | `git merge-tree --write-tree main feature/date-cost` **충돌 0건** 확인 (`VisitFormPage`의 `ade4229` 변경 구간과 비용 입력 구간이 비겹침). `c78fc0a`에서 이전 High/Low/Nit 4건 전부 반영 확인. `VISIT_SELECT`에 `cost`가 들어가므로 `docs/todo-date-cost-2026-12-14.md`대로 **DB SQL 실행 → `select cost from public.visits limit 1;` 확인 → 머지 → 배포** 순서 준수 필수. |
| 8 | **이전 리뷰의 "선택/나중에" 미반영 항목 선별** | **통과** | 오늘 7개 리뷰 문서 전수 대조 결과, **지적됐던 Medium·Low·Nit 대부분이 이미 반영 완료**됐다 (`checkingProviders`, `준비 중` 버튼 스타일, `liveWinner` 버튼 문구, `sealedCount` 페르소나 문구, `Intl.Segmenter` `fitText`, `bothReviewed` 공개 축하 가드, `mostDivergent` 동일 장소 가드, 알림 `visibilitychange` 갱신, 카카오 이메일 누락 한국어 매핑 등 전부 반영 확인). 남은 의도적 유보 2건(`RevisitHistory` 미리보기 중 `🔒` 유지, `Confirm email` OFF 유지)은 현 상태 유지가 적절하다. |

---

## 3. 지금 고칠 만한 우선순위 추천

1. **지금 바로 수정 권장 (2~3건, 코드량 소량)**:
   - **M1** (`MiniMap.tsx` `selectedRef` 동기 갱신)
   - **M2** (`roulette.ts` + `HomePage.tsx` `RouletteEntry` 재방문 중복 제거)
   - **L1** (`dday.ts` + `VisitCard`/`VisitDetailPage`/`ShareSheet` 사귄 날 이전 `만난 지 -N일째` 방지)
2. **여유 있을 때 정리 (선택)**:
   - **L3** (`ShareSheet` `overscroll-contain`), **L4** (`memoryDismissed` 계정 분리), **L2** (`geocodeAddress` 정리), **L5** (`dulkok/README.md` 업데이트), **Nit 1** (`ProfilePage` 통계 `useMemo`).

---

## 4. 반영 결과 (클로드, 미커밋 작업 트리)

| 항목 | 처리 |
|---|---|
| **M1** | `LocationPicker` 에 `setSelected` 래퍼(`useCallback`) — ref 를 상태와 **동시에** 갱신. `selectItem`·`runSearch`·드래그·내 위치 모두 이 래퍼를 씀. 의존성 배열 갱신(oxlint 경고 0). |
| **M2** | `lib/revisits.ts` `latestVisitsOf(visits)` (장소마다 최근 방문 1건) 추가 → `roulette.ts` `buildCandidates` 와 홈 `RouletteEntry` 개수가 같은 기준. 마지막 방문에서 마음 바뀐 곳은 빠짐. 시험 3개 통과. |
| **L1** | `lib/dday.ts` `visitDayLabel()` — 사귄 날부터 `만난 지 N일째`, 그 전엔 `사귀기 N일 전`. `VisitCard`·`VisitDetailPage`·폴라로이드(`ShareSheet`) 적용. 시험 3개 통과. (캘린더·기록 폼은 원래 `>= 1` 가드가 있어 그대로) |
| **L2** | `geocodeAddress` 삭제. |
| **L3** | `hooks/scrollLock.ts` `useBodyScrollLock()` — `ShareSheet`(열려 있는 동안)·`Gallery` 확대(확대 중) 뒤 화면 스크롤 잠금 + 시트·미리보기 글에 `overscroll-contain`. 미리보기 모드에서 공유 시트 열면 `body overflow=hidden`, 콘솔 오류 0. |
| **L4** | `memoryDismissed` 값을 `커플id:날짜` 로 저장 (같은 폰 다른 커플 계정과 안 섞임). |
| **L5** | `dulkok/README.md` 최신화 (탭 이름 "정보", 🫧 배지, 소셜 로그인·공유함·시크릿 후기·폴라로이드·지도 내 검색·🔁·추억 카드·룰렛·Vercel 배포). |
| Nit 2 | `revisits.ts` 버킷 누적을 `push` 로. |
| Nit 1 | 보류 — `ProfilePage` 통계 계산이 로딩 분기(early return) 뒤에 있어 `useMemo` 로 감싸려면 구조를 옮겨야 함. 기록 수백 개 규모에선 체감 없음. |
| Nit 3·4 | 보류 — 현재 안전(`delete` 로 키 제거) / 자정 넘김은 새로고침으로 해결되는 경미한 경우. |

검사: `tsc -b`, `oxlint`(새 경고 0), `npm run build`, prettier(바꾼 파일) 통과. 미리보기 모드에서 홈·상세·공유 시트 정상.

---

## 5. 재확인 (Antigravity)

- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **최종 종합 판정**: **통과 (PASS — 차단·회귀 이슈 0건, 커밋·배포 가능)**

### 항목별 확인 결과

| 항목 | 판정 | 확인 내용 |
|---|---|---|
| **M1** (`MiniMap.tsx` `setSelected` 래퍼) | **통과** | `useCallback([], ...)`로 `selectedRef.current = item`을 `setSelectedState`와 동기 실행. `onDragStart`·`selectItem`·`runSearch`·`handleMyLocation` 4곳 모두 래퍼 경유 + 의존성 배열 갱신 완료(`setSelected` 참조 불변이라 불필요한 이펙트 재실행 없음). `ResizeObserver` 1프레임 경합 완전히 해소됨. |
| **M2** (`revisits.ts` `latestVisitsOf` + 룰렛/홈 개수) | **통과** | `visitChainsOf(visits)`(`WeakMap` 캐시) 기반으로 장소 체인당 최신 방문 1건만 추출. `roulette.ts` `buildCandidates`와 `HomePage.tsx` `RouletteEntry` 모두 `latestVisitsOf(visits).filter(bothWantRevisit)`로 일치. |
| **L1** (`dday.ts` `visitDayLabel` 3곳) | **통과** | 당일(`n = 1`) → `"만난 지 1일째"`, 하루 전(`n = 0`) → `"사귀기 1일 전"`, 5일 전(`n = -4`) → `"사귀기 5일 전"` 경계 정확. `VisitCard`·`VisitDetailPage`·`ShareSheet`(폴라로이드) 3곳 모두 반영 확인. |
| **L2** (`kakao.ts` `geocodeAddress` 삭제) | **통과** | 깔끔하게 삭제, 빌드·타입 검사 이상 없음. |
| **L3** (`hooks/scrollLock.ts` + `ShareSheet`·`Gallery` + `overscroll-contain`) | **통과** | `ShareSheet`(마운트 중)와 `Gallery`(`zoom !== null`) 뒤 스크롤 잠금 및 `ShareSheet` 본문·`<pre>` `overscroll-contain` 적용 확인. (겹침 분석 아래 별도 기재) |
| **L4** (`HomePage.tsx` `coupleId:today` 키) | **통과** | `AppLayout` 게이트(`gate === 'ready'`) 이후 마운트되므로 초기 렌더부터 `membership?.coupleId`가 확정돼 있음. 같은 폰에서 다른 커플 계정 전환 시 간섭 없음. *(참고 Nit: 같은 커플 내 파트너 A/B를 한 폰에서 번갈아 쓰는 경우는 공유되나 실사용 기준 문제없음.)* |
| **L5** (`dulkok/README.md`) | **통과** | 탭 이름 `"정보"`, `🫧 소소한 온도차`, 소셜 로그인/연결, 공유함, 시크릿 후기, 폴라로이드, 지도 내 검색, 🔁 재방문, 추억 카드, 룰렛, Vercel 배포 안내까지 최신 상태와 일치. |
| **Nit 2 반영 & Nit 1·3·4 보류** | **동의** | `revisits.ts` `pushTo` 적용 깔끔. Nit 1(`ProfilePage` early return 구조 대비 효과 미미), Nit 3(`delete` 키 제거 안전), Nit 4(자정 경계 경미) 보류 판단 모두 합리적. |

### 질문한 2가지 회귀 가능성 검토

1. **`useBodyScrollLock` ↔ `LocationPicker` 자체 잠금 겹침·복원 순서**:
   - **현재 앱에서는 겹침 불가(안전)**: `LocationPicker`는 `/new`·`/places/:id/edit`(`VisitFormPage`)에만 존재하고, `ShareSheet`와 `Gallery` 확대는 `/places/:id`(`VisitDetailPage`)에만 존재해 라우트가 분리돼 있다. 같은 페이지의 `ShareSheet`와 `Gallery`도 둘 다 전체 화면 `fixed inset-0 z-50` 백드롭이라 하나가 열린 상태에서 다른 하나를 열 수 없다.
   - *(향후 참고)*: `useBodyScrollLock`은 지역 변수 `prev`로 복원하므로, 미래에 중첩 모달이 생겨 LIFO가 아닌 순서로 닫히면 `'hidden'`이 남을 수 있다. 그때 `scrollLock.ts`에 모듈 레벨 참조 카운터(`lockCount`)를 넣고 `LocationPicker`도 `useBodyScrollLock()`으로 통일하면 완전해진다(지금 고칠 필요는 없음).
2. **룰렛 후보 `id` 변경 여부 및 `liveWinner`·`lastId` 영향**:
   - **문제 없음(오히려 개선)**: 후보 `id` 형식은 여전히 `v:${v.id}`이며, `latestVisitsOf`가 체인의 가장 최근 방문(`v_latest`)을 대표로 올린다.
   - **`lastId` (직전 당첨 제외)**: 기존에는 같은 장소가 `v:v1`, `v:v2`로 나뉘어 연속 당첨을 못 막았으나, 이제 장소당 1개 ID만 존재해 `pickOne(list, liveWinner?.id ?? null)`이 같은 장소 연속 당첨을 정확히 차단한다.
   - **`liveWinner`**: 당첨 뒤 실시간으로 그 장소의 최신 방문이 삭제되거나 새 재방문이 추가돼 최신 평가가 바뀌면 `list.find(...)`가 `null`이 되어 당첨 카드가 안전하게 초기화된다(크래시나 낡은 링크 노출 없음).
