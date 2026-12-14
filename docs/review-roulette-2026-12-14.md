# 교차 검증 리포트: "오늘 어디 가지?" 룰렛 1차 구현 (2026-12-14)

- **검토 대상**: `dulkok/src/lib/roulette.ts`, `dulkok/src/pages/RoulettePage.tsx`, `dulkok/src/App.tsx`, `dulkok/src/pages/HomePage.tsx`, `dulkok/src/pages/SharedPlacesPage.tsx`, `dulkok/src/pages/CollectionsPage.tsx`
- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **종합 판정**: **통과 (PASS — 차단·중간 이슈 없음, 선택 보완 Low/Nit 3건)**
  - 회의안(`docs/meeting-ideas-2026-12-14.md` 2절)의 후보 병합·필터·전용 라우트(`/roulette`)·3곳 진입·`prefers-reduced-motion`·직전 당첨 제외 로직이 군더더기 없이 정확히 구현됐다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/lib/roulette.ts` | **통과** | `s:`/`v:` 접두사로 ID 충돌 방지, `source === 'revisit'`일 때만 카테고리 필터 적용, `pickOne` 직전 당첨 제외 및 `Math.min` 인덱스 가드 모두 안전함. |
| `dulkok/src/pages/RoulettePage.tsx` | **통과 (Low/Nit 3건)** | 빈 풀·필터 결과 0곳·후보 1곳·감속 셔플·`prefers-reduced-motion`·타이머 정리·`WinnerActions` 링크 분기 모두 안정적. 아래 선택 보완 3건 참고. |
| `dulkok/src/App.tsx` | **통과** | `BareLayout` 아래 `/roulette` 라우트 등록 적절(하단 탭 없이 `TopBar back` 집중 화면). |
| `dulkok/src/pages/HomePage.tsx` | **통과** | 360px 상단 헤더를 건드리지 않고 `InviteBanner` 아래 `RouletteEntry` 카드로 배치. 후보 0곳이면 숨김. |
| `dulkok/src/pages/SharedPlacesPage.tsx` | **통과** | `가기 전` 탭 2곳 이상일 때 `/roulette?from=shared` 진입 버튼 적절. |
| `dulkok/src/pages/CollectionsPage.tsx` | **통과** | `또 갈 곳` 탭에서 `bothRevisit.length > 0`일 때 `/roulette?from=revisit` 진입 버튼 적절. |

---

## 2. 요청한 4개 중점 항목별 검증

### 1) 360px 모바일 레이아웃 넘침 여부
- **판정: 통과**
- `HomePage` 상단 헤더는 그대로 유지했고, `RouletteEntry`(`HomePage.tsx:53-68`)는 `min-w-0 flex-1` 구조로 안전하다.
- `RoulettePage` 필터 칩 바 3줄(`L151-185`)은 모두 `no-scrollbar -mx-4 overflow-x-auto px-4` + `Chip`의 `shrink-0 whitespace-nowrap`으로 가로 스크롤이 자연스럽다.
- 슬롯 카드의 `HeartBurst`(`overflow-visible`)는 상위 `AppFrame`(`overflow-x-clip`)이 감싸므로 가로 스크롤바를 유발하지 않는다.
- `WinnerActions` 하단 2버튼 행(`L290-305`): 360px 기준 각 버튼 내부 폭 약 136px로 `"🗺️ 카카오맵"` / `"💌 공유함에서 보기"` 모두 넘침 없이 들어간다.

### 2) 공유함 쿼리 오류 시 동작 (`q.isError` / `schemaMissing`)
- **판정: 통과 (Low 선택 보완 1건)**
- `RoulettePage.tsx:37`: `q.isError`이면 `shared`를 `[]`로 폴백해 다녀온 기록(`bothWantRevisit`)만으로 룰렛이 정상 동작한다. `schemaMissing`일 때도 `q.data.items`가 `[]`이므로 문제없다.
- **선택 보완 (Low)**: 아직 공유함을 한 번도 캐시하지 않은 상태에서 오프라인으로 `/roulette`에 진입하면 `q.fetchStatus === 'paused'`이고 `q.isError === false`, `q.data === undefined`라 `all`이 `null`(스켈레톤)에 머물 수 있다. `q.isError || (!q.data && q.fetchStatus === 'paused')`로 폴백하면 오프라인에서도 캐시된 `visits` 후보로 바로 돌릴 수 있다.

### 3) 셔플 중 실시간 데이터 갱신(`RealtimeSync`) 시 동작
- **판정: 통과 (Low 선택 보완 1건)**
- 셔플(약 1.54초) 중 짝꿍이 데이터를 추가·수정해도 기존 타이머가 `final`로 정상 종료되며 크래시는 발생하지 않는다.
- 다만 **아주 드문 경합**으로 셔플 도중 짝꿍이 하필 당첨 예정 항목(`final`)을 삭제하거나 `visited`로 바꾸면, 삭제된 항목이 잠시 당첨 카드로 뜰 수 있다(눌러도 `VisitDetailPage`의 `"삭제됐거나 없는 기록이야"` 또는 `/shared` 목록으로 안전하게 처리됨).
- **선택 보완 (Low)**: 당첨 카드를 보여줄 때 현재 `list`에서 최신 항목을 매칭(`const liveWinner = winner ? (list.find((c) => c.id === winner.id) ?? null) : null`)하면, 삭제된 항목이 당첨으로 남는 것을 막고 방금 수정된 예약/지도 링크도 즉시 반영할 수 있다.

### 4) 시크릿 후기(다음 작업)와의 충돌·누설 여부
- **판정: 통과 (누설 0%)**
- `lib/roulette.ts:24`, `HomePage.tsx:50`, `CollectionsPage.tsx:59` 모두 `bothWantRevisit(v)`만 사용한다.
- `bothWantRevisit`는 `partner_a`와 `partner_b` **둘 다 후기를 남기고** 둘 다 `'yes'`일 때만 참이므로, 내가 아직 후기를 안 쓴 상태에서 짝꿍 단독 후기가 룰렛 후보 수나 당첨 결과로 노출될 경로가 전혀 없다.
- `RoulettePage`와 `WinnerActions`는 장소명·동네·카테고리·링크만 보여주며 별점·코멘트는 출력하지 않는다.

---

## 3. 기타 경미한 선택 보완 (Nit)

1. **`RoulettePage.tsx:99` (2곳일 때 셔플 연속 중복)**: 후보가 2곳일 때 `list[Math.floor(Math.random() * list.length)]`는 50% 확률로 같은 이름이 연속 2틱 나와 잠깐 멈춘 듯 보일 수 있다. 직전 `shown`과 다른 후보를 고르거나 인덱스 순회(`list[(start + i) % list.length]`)로 돌리면 2~3곳에서도 리듬감이 좋아진다.
2. **`lib/roulette.ts:56-60` (`categoriesOf` 정렬)**: 현재는 방문 목록 순서대로 카테고리 칩이 나온다. `HomePage`·`MapPage`처럼 `CATEGORIES.map(c => c.id).filter(id => set.has(id))`로 고정 순서를 맞추면 앱 전체와 일관성이 높아진다.
