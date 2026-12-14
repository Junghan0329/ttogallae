# 교차 검증 리포트: "지도에서 고르기" 장소 검색 통합 + 외부 지도 찾기 버튼 제거 (2026-12-14)

- **검토 대상**: `dulkok/src/components/MiniMap.tsx`, `dulkok/src/lib/kakao.ts`, `dulkok/src/pages/VisitFormPage.tsx`, 삭제된 `PlaceSearch.tsx` · `NaverPlaceImport.tsx`
- **직접 실행 검증**: `PlaceSearch|NaverPlaceImport` 잔여 참조 0건, `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **종합 판정**: **조건부 통과 (수정 권장 Medium 1건 · Low 1건 · Nit 2건)**
  - 사용자 요청 해석, 외부 버튼 정리, `PickedPlace` 이관, `CustomOverlay` 정리, 쿼터 절약, 기존 수정/공유함 전환(`?fromShared=`) 흐름 모두 매우 깔끔하다.
  - 다만 **`LocationPicker`에서 `listOpen` 전환으로 하단 확인 바가 생기고 사라질 때 `map.relayout()`이 호출되지 않아**, 결과 선택 직후 중앙 하트 핀과 선택한 장소 위치가 세로로 어긋나는 문제(**Medium 1건**)와 검색 제출 시 모바일 키보드 `blur` 누락(**Low 1건**)의 수정을 권장한다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/components/MiniMap.tsx` | **수정 필요 (Medium 1건 · Low 1건 · Nit 2건)** | `MiniMap` 무변경. `LocationPicker` 검색·번호 핀·목록 시트·자동 1회 검색·`reqId` 가드 모두 좋으나, `listOpen` 전환 시 `map.relayout()` 누락(Medium)과 `handleSubmit` 키보드 `blur()` 누락(Low) 보완 권장. |
| `dulkok/src/lib/kakao.ts` | **통과** | `PickedPlace`, `toPickedPlace`, `leafCategory` 이관 정확, 좌표 `Number.isFinite` 가드 유지. |
| `dulkok/src/pages/VisitFormPage.tsx` | **통과** | 외부 지도 버튼·오버레이 제거, 위치 줄 분홍 강조 CTA, `LocationPicker` 연동(`initialQuery`, `onPickPlace`), 기존 수정·공유함 전환(`?fromShared`) 회귀 없음. |
| `PlaceSearch.tsx` · `NaverPlaceImport.tsx` 삭제 | **통과** | 코드베이스 전역 잔여 참조 0건, 공유함(`ShareReceivePage`)의 `sharedText.ts` 영향 없음. |

---

## 2. 요청한 5개 중점 항목별 검증

### 1) 사용자 요청 해석 & 외부 지도 찾기(네이버 붙여넣기 포함) 제거 타당성
- **판정: 통과**
- 사용자가 *"지도에서 검색하는 것도 넣어줘. 이게 된다면 카카오맵이랑 네이버 지도로 이동해서 찾는 건 없애줘"*라고 명시적으로 요청했고, 검색에 안 나오는 장소는 이름·동네 직접 입력 + 하트 핀 좌표 지정으로 여전히 기록 가능하다.
- 공유함(`ShareReceivePage`)의 네이버 지도·카카오맵 공유 텍스트 자동 파싱은 그대로 유지돼 기존 기능 보존 원칙에도 부합한다.

### 2) 지도 상호작용 엣지 (`dragstart` · 핀 클릭 · 목록 스크롤 · 리사이즈 · iOS 키보드)
- **`setCenter` / `setBounds` ↔ `dragstart`**: **통과** — 카카오맵 SDK에서 `dragstart`는 사용자 드래그 제스처에서만 발생하고 프로그래매틱 이동에서는 발생하지 않으므로 선택이 바로 풀리지 않는다.
- **핀 오버레이 클릭 vs 지도 드래그**: **통과** — `CustomOverlay`에 `clickable: true`(`L271`) + `e.stopPropagation()`(`L262`)으로 지도 드래그에 먹히지 않는다.
- **목록 시트 스크롤 vs 지도 제스처**: **통과** — 목록 시트(`L512`)가 `mapBoxRef`(`data-allow-map-zoom="true"`)의 자식이 아니라 `z-20` 형제 요소이고 `<ul>`에 `overflow-y-auto`가 있어 제스처가 충돌하지 않는다.
- **[수정 필요 — Medium] `listOpen` 전환 시 지도 컨테이너 높이 변화 & `map.relayout()` 누락 (`MiniMap.tsx:241-245, 290-295, 612`)**:
  - **원인**: `listOpen`이 `true → false`로 바뀔 때(검색 결과 선택 `selectItem` 또는 `[지도 보기]`) 하단 확인 바(`L612-633`, 높이 약 100~145px)가 새로 마운트되며 `mapBoxRef`(`flex-1`)의 높이가 그만큼 줄어든다.
  - `selectItem`(`L242-244`)은 `setListOpen(false)` 직후 동기적으로 `map.setCenter()`를 호출하는데, React가 하단 확인 바를 커밋한 뒤 **`map.relayout()`을 호출하지 않으므로**:
    1. CSS 중앙 하트 핀(`top-1/2`)은 ~70px 위로 올라가지만 카카오맵 내부 중심은 옛 높이에 남아 **선택한 장소 핀과 중앙 하트 핀이 세로로 어긋나 보인다**.
    2. 반대로 `runSearch`에서 `listOpen: false → true`가 될 때는 하단 바가 사라져 `mapBoxRef`가 커지는데 `relayout()`이 없어 하단 띠가 잠시 빈 타일로 보일 수 있고, `setBounds`의 `h`도 커지기 전 높이로 계산된다.
  - **제안 코드 (`MiniMap.tsx`)**:
    ```tsx
    // 1) mapBoxRef 크기 변화를 감지해 항상 map.relayout() (하단 바/키보드 높이 변화 모두 대응)
    useEffect(() => {
      if (sdkState !== 'ready' || !mapBoxRef.current) return
      const el = mapBoxRef.current
      const ro = new ResizeObserver(() => {
        mapRef.current?.relayout()
      })
      ro.observe(el)
      return () => ro.disconnect()
    }, [sdkState])

    // 2) selectItem: 하단 바가 마운트된 다음 프레임에 relayout + setCenter로 하트 핀과 정확히 일치
    const selectItem = useCallback((item: kakao.maps.services.PlacesSearchResultItem) => {
      const lat = Number(item.y)
      const lng = Number(item.x)
      if (!mapRef.current || !Number.isFinite(lat) || !Number.isFinite(lng)) return
      setSelected(item)
      setListOpen(false)
      inputRef.current?.blur()
      requestAnimationFrame(() => {
        const map = mapRef.current
        if (!map) return
        map.relayout()
        map.setLevel(3)
        map.setCenter(new kakao.maps.LatLng(lat, lng))
      })
    }, [])
    ```
    *(참고: `runSearch`에서 `setBounds`도 `requestAnimationFrame` 안에서 `map.relayout()` 후 `h = mapBoxRef.current?.clientHeight`를 읽으면 목록 시트가 열린 뒤의 정확한 높이를 반영한다.)*
- **[권장 보완 — Low] 검색 제출 시 iOS/Android 가상 키보드 닫기 (`MiniMap.tsx:316-319`)**:
  - 현재 `selectItem`(`L245`)에만 `inputRef.current?.blur()`가 있고, `handleSubmit`(`L316-319`)에는 없다.
  - 모바일에서 검색어를 치고 `[찾기]`나 키보드 검색 키를 누르면 키보드가 열린 채로 아래 55% 결과 목록 시트를 가리게 된다.
  - `handleSubmit` 안에 `inputRef.current?.blur()` 1줄을 추가하면 검색 즉시 키보드가 내려가 지도 핀과 목록 시트가 시원하게 보인다.

### 3) `CustomOverlay` 재생성 비용·메모리 누수 (`MiniMap.tsx:249-274`)
- **판정: 통과**
- 카카오 키워드 검색 결과는 최대 15건이며, `useEffect` 진입 시(`L251-252`)와 지도 언마운트 시(`L230-231`) 모두 `o.setMap(null)`로 제거·초기화한다.
- `<button>` DOM 요소와 `click` 리스너는 `setMap(null)`로 DOM에서 분리되면 정상 GC되므로 누수나 성능 문제 없다.

### 4) 카카오 API 쿼터 안전성
- **판정: 통과**
- 입력 중(`onChange`) 자동 호출이 전혀 없으며, ① 위치 없고 초기 장소명이 있을 때 1회 자동 검색(`autoSearched` ref 가드), ② 사용자가 `[찾기]`/엔터를 눌렀을 때만 호출된다. 무료 일일 한도 대비 2인 사용량은 극소량.

### 5) 기존 흐름 회귀 (기록 수정 · 키 없음/로드 실패 · 공유함 전환 `?fromShared`)
- **판정: 통과**
- **기록 수정**: 기존 `pos`가 있으면 `hasInitial === true`라 자동 검색 없이 기존 좌표(`level: 3`)로 열리고, `pos`가 없던 옛 기록은 `placeName`으로 바로 자동 검색돼 위치 추가가 오히려 편리해졌다.
- **키 없음 / 로드 실패**: 검색 input·`[찾기]` 비활성화(`sdkState !== 'ready'`), `EmptyState` 안내 및 `[직접 입력할게]`/`[다시 시도해볼래]` 정상 동작.
- **공유함 전환 (`?fromShared=...`)**: `VisitFormPage.tsx:35, 75-90, 200-202` 그대로 유지. 공유함에서 넘어온 `placeName`이 `initialQuery`로 전달되어 `[지도에서 고르기]` 클릭 시 자동 검색까지 매끄럽게 이어진다.

---

## 3. 기타 경미한 선택 보완 (Nit 2건)

1. **`MiniMap.tsx:260` (비선택 번호 핀 크기)**: 비선택 핀이 `26px × 26px`이라 모바일 손가락 터치에 다소 작다. `30px × 30px`(선택 시 `36px`) 정도로 키우면 지도에서 핀을 직접 고르기 한결 편하다.
2. **`MiniMap.tsx:291-295` (검색 결과 1건일 때 줌 레벨)**: `data.length === 1`일 때 1개 좌표만 넣은 `LatLngBounds`로 `setBounds`를 부르면 카카오맵이 최대 확대(레벨 1)로 들어갈 수 있다. `data.length === 1`이면 `setLevel(4)` + `setCenter`로 두면 주변 맥락이 보기 좋다.

---

## 반영 결과 (클로드)

- **Medium 반영**: 지도 칸에 `ResizeObserver` → 크기가 바뀌면 `map.relayout()`, 고른 장소가 있으면 다시 `setCenter` (하트 핀 끝과 선택 핀이 정확히 겹치는 것 캡처로 확인). 검색 결과 맞춤은 목록이 열린 다음 프레임에 `relayout()` 후 높이를 다시 읽어 `setBounds`.
- **Low 반영**: 검색 제출 시 `inputRef.current?.blur()` 로 키보드 닫기.
- **Nit 반영**: 번호 핀 30px(선택 36px), 결과 1곳이면 `setLevel(4)` + `setCenter`.
- `tsc -b`, `oxlint`, `npm run build`, prettier 통과.
