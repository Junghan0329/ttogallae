# 지도 공급자 재검토 & 네이버 지도 병행 방안 (Antigravity 의견)

> **결론 요약 (TL;DR)**
> 1. **인앱 지도·장소 검색 엔진은 카카오맵 유지가 최선**입니다. (이미 무료 쿼터 앱 세팅 완료 + 카드 등록 불필요 + 브라우저 내장 키워드 검색 + 클러스터러 내장)
> 2. **네이버 지도는 방안 A(외부 열기 연동 강화 + 개인별 선호 지도 앱 설정)로 지금 바로 넣는 것을 강력 추천**합니다. 방안 B(이중 지도 렌더러)는 유지보수·NCP 카드 등록 대비 효용이 낮아 보류, 방안 C(네이버 지역 검색 프록시)는 비추천합니다.

---

## 1. 이 앱에 카카오맵이 최선인가? (공급자 비교)

이 앱(`또갈래`)의 조건은 **한국 커플 2인용 개인 앱 + GitHub Pages 정적 배포 + Supabase + 유료/결제 수단 부담 최소화**입니다. 이 조건에서 주요 지도 엔진 4종을 비교하면 다음과 같습니다.

| 항목 | **카카오맵 (현재)** | 네이버 지도 (NCP Maps v3) | Google Maps | OSM (Leaflet/MapLibre) |
|---|---|---|---|---|
| **비용 / 결제수단** | **무료, 카드 등록 불필요** (첫 활성화 앱 무료 쿼터: 지도 일 30만·검색 일 10만·월 300만 → 2인 실사용은 0.1% 미만) | 무료 이용량 넉넉하나 **NCP 결제수단(카드) 사전 등록 필수**, 초과 시 자동 유료 전환 | 무료 크레딧 있으나 **GCP 결제 카드 필수** | 완전 무료, 키 불필요 |
| **설정 난이도** | **이미 완료** (앱 ID 1692790, 도메인 등록 끝) | NCP 가입·카드 등록·신규 Maps 상품 신청·`ncpKeyId` 발급·한도 설정 필요 | GCP 프로젝트·결제·API 키 제한 설정 필요 | 가장 쉬움 |
| **브라우저 장소(POI) 검색** | **✅ 내장 (`services.Places`)** — 백엔드 없이 가게명·주소·전화·카테고리·좌표 자동 입력 | **❌ 없음** — 별도 서버 프록시 필요 + 지역 검색 결과 최대 5개 제한 | Places API 별도 과금/설정 | ❌ 한국 신상 카페·맛집 POI 매우 빈약 |
| **클러스터링** | **✅ 공식 내장 (`libraries=clusterer`)** | ❌ 공식 미내장 (외부 스크립트/자체 구현 필요) | 별도 라이브러리 필요 | 플러그인 필요 |
| **한국 지도/POI 품질** | 최상 (신상 카페·골목 상권 강함) | **최상** (리뷰·플레이스·길찾기 한국 1위) | 낮음 (국내 지도 데이터 반출 제한) | 낮음 (국내 상권 정보 부족) |
| **한국 커플 사용 습관** | 인앱 보기·장소 검색에 최적 | **실제 길찾기·영업시간·리뷰 확인 앱으로 가장 많이 씀** | 해외여행 시에만 주로 사용 | 거의 안 씀 |

### 판단
- **"앱 안에서 그리는 지도 + 장소 검색"**은 카카오맵이 압도적으로 유리합니다. 특히 `PlaceSearch`의 자동 입력(장소명·도로명 주소·동네·전화·카테고리 힌트·좌표)을 **정적 사이트(GitHub Pages)만으로 추가 서버 없이** 굴릴 수 있는 한국 지도 SDK는 사실상 카카오가 유일합니다.
- 반대로 한국 커플들이 네이버 지도를 찾는 진짜 이유는 인앱 타일 모양보다 **"평소 길찾기·대중교통·영업시간·네이버 리뷰·예약을 네이버 지도 앱으로 보기 때문"**입니다. 따라서 인앱 엔진은 카카오로 유지하고, **외부 연결을 네이버 지도 친화적으로 끌어올리는 전략**이 가장 현명합니다.

---

## 2. 네이버 지도를 "같이" 넣는 방법 비교 (A vs B vs C)

| 구분 | 내용 | 장점 | 단점 / 위험 | 작업량 | 판정 |
|---|---|---|---|---|---|
| **A. 외부 열기 연동 강화** | 개인별 기본 지도 앱 선택(카카오/네이버), `MiniMap` 탭 & `MapPage` 핀 카드에서 네이버로 바로 열기, `visit.links`에 저장된 `naver.me`/`map.naver.com` 링크 최우선 연결 | **키·카드 등록 0**, 코드 단순, 커플 각자 폰에서 서로 다른 선호 지도 설정 가능(예: 한 명은 카카오, 한 명은 네이버), 실제 길찾기 체감 만족도 최고 | 인앱 `우리 지도` 타일은 카카오로 고정 | **작음** (파일 4~5개, 반나절 미만) | **✅ 1순위 강력 추천** |
| **B. 인앱 지도 엔진 토글** | `MapAdapter` 추상화 + 카카오/네이버 이중 렌더러(`MapPage`, `MiniMap`, `LocationPicker`), 장소 검색은 카카오 유지 | 인앱 지도 타일 자체를 네이버로 전환 가능 | 지도 UI 코드(~1,200줄)와 테스트가 **2배**, 네이버 v3는 클러스터러 미내장으로 별도 구현 필요, NCP 카드 등록 필수, 카카오 검색 좌표와 네이버 타일 간 미세 불일치 가능 | **큼** (1~2일 + NCP 세팅) | **⏸️ 보류** (실사용 후 진짜 요청 시에만) |
| **C. 네이버 지역 검색 프록시** | Supabase Edge Function으로 네이버 오픈 API 지역 검색 중계 | 네이버 POI로 검색 가능 | 검색 결과 **최대 5개 제한**(프랜차이즈·동명 지점 누락 심각), 전화·카테고리·정확한 placeId가 카카오보다 빈약, Edge Function 시크릿·JWT 인증·운영 부담 증가 | **큼** (백엔드 추가) | **❌ 비추천** |

### 방안 A의 구체적 설계 제안 (추천)
1. **내 기본 지도 앱 설정 (`localStorage`)**: `우리` 탭에 `기본 지도 앱: 📍 카카오맵 / 🗺️ 네이버 지도` 토글 추가. 서버 저장이 아니라 기기별 설정으로 두면 **두 사람이 각자 평소 쓰는 지도 앱을 다르게 선택**할 수 있어 오히려 더 편합니다.
2. **`MiniMap` & `MapPage` 핀 카드 연동**: 현재 `MiniMap`은 클릭 시 무조건 카카오맵으로만 열립니다. 기본 지도 앱이 네이버이면 `🗺️ 네이버 지도로 열기`로 표시하고 네이버 지도로 연결합니다. `MapPage` 하단 선택 카드에도 작은 원탭 길찾기 버튼을 붙여 두면 좋습니다.
3. **네이버 링크 우선순위**: `visit.links`에 사용자가 저장한 `naver.me` 또는 `map.naver.com` 링크가 이미 있으면 검색 URL 대신 **그 정확한 플레이스 링크를 최우선으로 열기** (가장 정확한 영업시간·리뷰 화면으로 바로 이동).
4. **공유 문구(`buildShareText`)**: `PlaceInfoCard`에는 이미 카카오·네이버 버튼이 둘 다 있으므로 유지하고, 공유 텍스트의 지도 링크만 선호 지도(또는 둘 다)로 맞춰 주면 일관성이 완성됩니다.

---

## 3. 놓친 위험 및 사실 확인

1. **사실 확인 — NCP 결제수단 & 과금 전환**:
   - 구 AI NAVER API 지도는 종료되었고 신규 NCP `Maps` 상품(`ncpKeyId`)을 써야 합니다.
   - 무료 이용량은 **명의당 대표 1개 계정에만** 부여되며, 무료 구간만 쓰더라도 **신용카드 등 결제수단 사전 등록이 필수**입니다. 또한 무료 한도를 넘으면 자동 종량제 유료로 전환되므로(방안 B를 추후 도입한다면) 반드시 NCP 콘솔에서 이용량 한도 알람/차단을 걸어야 합니다.
2. **사실 확인 — 카카오 2026-07-21 "첫 번째 활성화 앱" 정책**:
   - 계정당 최초 1개 활성화 앱만 무료 쿼터가 적용되고, 2번째 앱부터는 비즈월렛 연결이 필요합니다.
   - **운영 주의**: 지금 만든 카카오 앱(`ID 1692790`)을 실수로 삭제하거나 다른 앱을 먼저 활성화하면 무료 쿼터 이관에 데브톡 문의가 필요해집니다. **현재 앱 ID를 그대로 유지**하는 것이 중요합니다.
3. **보안/쿼터 리스크 — `http://localhost:5173` 도메인 등록**:
   - 카카오 JS 키는 정적 번들에 평문으로 포함되며 도메인 제한은 Origin 단위로만 검사합니다. `http://localhost:5173`이 계속 등록돼 있으면, 공개된 GitHub Pages 번들에서 키를 본 제3자가 자기 로컬 `localhost:5173`에서 키를 호출해 쿼터를 소모할 수 있습니다.
   - 2인 개인 앱이라 실제 악용 위험은 낮지만, **개발이 끝나고 배포 안정화 후에는 카카오 콘솔에서 `localhost:5173`을 빼 두고** 필요할 때만 잠시 넣는 습관이 안전합니다.
4. **기술적 함정 — 네이버 지도 "좌표 기반 웹 URL"의 불안정성 (방안 A 주의)**:
   - 카카오맵은 `https://map.kakao.com/link/map/{이름},{위도},{경도}`를 공식 지원하지만, **네이버 지도 웹(`map.naver.com`)은 임의 좌표에 커스텀 이름 마커를 꽂는 공식 웹 URL 규격이 없습니다** (`nmap://place?lat=...&lng=...&name=...&appname=...` 앱 스킴은 모바일에 앱이 설치돼 있어야만 작동하며 PC·앱 미설치 기기에서 깨짐).
   - 따라서 방안 A에서 네이버 외부 열기는 **`visit.links`의 네이버 플레이스 링크(1순위) → `https://map.naver.com/p/search/{동네 장소명}` 웹 검색 URL(2순위)** 조합이 PC·모바일·앱 연동 모두에서 가장 안정적이고 실용적입니다.
5. **데이터 이식성 (긍정적 확인)**:
   - 현재 `PlaceVisit`에 표준 WGS84 좌표(`lat`, `lng`)가 공급자 중립적으로 저장되어 있으므로, 추후 어떤 지도 엔진을 추가·교체하더라도 기존 기록 좌표는 100% 그대로 재사용할 수 있습니다(`kakaoPlaceId`는 선택 필드).
6. **해외여행 데이트 기록 시 공통 한계**:
   - 카카오맵·네이버 지도 모두 해외(일본·유럽 등) 지도와 상권 POI가 거의 비어 있습니다. 추후 해외여행 기록을 남기게 된다면 `PlaceInfoCard`나 선호 지도 옵션에 **Google Maps 외부 열기**(`https://www.google.com/maps/search/?api=1&query=...`)를 보조로 추가해 두면 깔끔하게 보완됩니다.

---

## Claude 의견과 반영 결과 (2026-12-13)

**결론 일치**: Claude도 독립적으로 같은 결론을 냈다. 지도 엔진은 카카오를 유지하고, 네이버는 A안(외부 열기 연동)으로 붙인다.
- 카카오만 브라우저에서 키워드 장소 검색(services.Places)과 클러스터러를 바로 쓸 수 있다. 첫 활성화 앱이라 카드 등록 없이 무료 쿼터를 받는다(지도 JS SDK 일 300,000건, 키워드 검색 일 100,000건).
- 네이버 B안은 NCP 결제 수단 등록, 렌더러 이중화, 클러스터러 직접 구현이 필요하다. 그런데 사용자가 실제로 원하는 "네이버에서 장소 보기(리뷰·예약)"는 A안으로 해결된다.
- C안은 서버 프록시가 필요하고 결과도 최대 5개라 이득이 작다.

**반영한 것 (A안)**
- `src/lib/mapApps.ts`: `placeUrl(app, place)`의 우선순위는 저장된 그 앱의 지도 링크(지도 도메인 먼저, naver.me·kko.to는 그다음) → (카카오) 장소 id 페이지 → 좌표 핀 → 이름 검색 순이다. 네이버는 이름 검색을 쓴다.
- `src/hooks/mapApp.ts`: 기기별 선호 지도 앱(localStorage `ttogallae.mapApp`, 기본 카카오)과 다른 탭 동기화를 넣었다.
- 우리 탭 "지도 앱 🗺️" 설정 카드를 추가했다. 미니맵의 "○○로 열기", 지도 핀 카드의 열기 버튼, 장소 정보 버튼 순서가 이 설정을 따른다. 공유 문구에는 두 링크를 모두 넣고 선호 앱을 먼저 둔다.

**보안 지적(localhost 화이트리스트) 처리 계획**
- 카카오 플랫폼 키에서 JavaScript 키를 하나 더 만든다. 개발용 키는 localhost만, 배포용 키(Default)는 github.io만 허용한다. `.env.local`에는 개발용 키를, 저장소 변수에는 배포용 키를 넣는다. 사용자가 크롬을 쓰는 중이라 콘솔 작업은 보류했다.

---

## Antigravity 코드 리뷰 (2026-12-13)

대상 9개 파일(`mapApps.ts`, `mapApp.ts`, `share.ts`, `ShareSheet.tsx`, `PlaceInfoCard.tsx`, `MiniMap.tsx`, `VisitDetailPage.tsx`, `MapPage.tsx`, `ProfilePage.tsx`)을 리뷰하고 `npx tsc -b` 및 `npx oxlint`를 확인했다(둘 다 0 warnings / 0 errors). 전반적인 구조와 훅 설계는 깔끔하지만, 실사용에서 바로 체감되는 **Medium 3건**과 **Low 1건 / Nit 3건**을 발견했다.

### 이슈 목록

#### 1. [Medium] `naver.me` 짧은 링크가 블로그·예약 등 비지도 페이지일 때 "네이버 지도" 버튼 오작동
- **위치**: `src/lib/mapApps.ts:34-44` (`savedMapLink`), 연동 지점 `src/lib/links.ts:122-124`
- **문제**: `describeLink()`는 모든 `naver.me` URL을 `kind: 'naver_map'`으로 분류하고, `savedMapLink('naver', links)`는 명시적 지도 도메인(`map.naver.com`, `place.naver.com`)이 없을 때 `matches[0]`인 `naver.me` 링크를 그대로 반환한다.
- **실패 시나리오**: `naver.me`는 네이버 지도 전용이 아니라 **네이버 예약(모바일 공유 링크), 네이버 블로그 후기, 카페, 스마트스토어** 등이 모두 쓰는 범용 단축 도메인이다. 사용자가 장소에 네이버 블로그 후기(`https://naver.me/...`, 라벨 `'블로그 후기'`)나 모바일 네이버 예약 단축 링크만 저장해 둔 경우, `PlaceInfoCard`의 초록색 `🗺️ 네이버 지도` 버튼, `MiniMap`의 `네이버 지도로 열기`, `MapPage` 핀 카드의 `🗺️ 네이버 지도로 열기`, `ShareSheet`의 `🗺️ 네이버 지도:` 링크가 전부 지도가 아닌 블로그/예약 페이지로 열린다.
- **제안 수정**:
  - **(권장)** `savedMapLink`에서는 범용 단축 도메인 `naver.me`를 제외하고 명시적 지도 도메인(`map.naver.com`, `place.naver.com`, 카카오는 `map.kakao.com`, `kko.to`, `kko.kakao.com`)만 신뢰한다. 사용자가 저장한 `naver.me` 링크는 `PlaceInfoCard`의 링크 목록에서 그대로 열 수 있으므로, 초록색 `네이버 지도` 버튼은 항상 네이버 지도로 열리도록 보장하는 편이 혼선이 없다.
  - **(차선책)** 모바일 네이버 지도 공유(`naver.me`)를 꼭 살리고 싶다면 `l.label`에 비지도 키워드(`블로그|후기|예약|메뉴|주차|카페|유튜브|인스타`)가 없고 라벨이 비었거나 지도 관련 키워드일 때만 `naver.me`를 허용한다.
  - 추가로 34행의 `SHORT_LINK` 정규식은 `kko.kakao.com`(카카오맵 신규 단축 도메인, `links.ts:52`에는 포함됨)을 놓치고 스킴 없는 입력에 매칭되지 않으므로 `normalizeUrl` + `URL.hostname` 판별로 통일하는 편이 안전하다.

#### 2. [Medium] 저장된 지도 링크가 공유 문구(`buildShareText`)에 두 번 중복 출력됨
- **위치**: `src/lib/share.ts:40-48` (연동 지점 `src/pages/VisitFormPage.tsx:119-122`)
- **문제**: `buildShareText`가 `visit.links` 전체를 먼저 줄바꿈 출력(40-43행)한 뒤, `orderedMapApps` 루프(46-48행)에서 `placeUrl(app, visit)`(= `savedMapLink`가 `visit.links`에서 꺼낸 동일한 URL)을 다시 출력한다.
- **실패 시나리오**: `VisitFormPage.applyPicked`는 카카오 장소 검색으로 고른 **모든** 장소의 `visit.links`에 `http://place.map.kakao.com/{id}`를 자동 추가한다. 따라서 장소 검색으로 등록한 기록을 공유(`ShareSheet`)하면 `📍 카카오맵: http://place.map.kakao.com/...` 줄이 **똑같이 두 번** 들어간다. 사용자가 네이버 지도 링크를 직접 저장한 경우에도 `🗺️ 네이버 지도: ...`가 두 번 출력된다.
- **제안 수정**: `orderedMapApps`로 두 지도 URL(`mapEntries`)을 먼저 계산해 `Set`에 넣고, `visit.links` 루프에서는 `mapUrls.has(l.url)`(또는 `normalizeUrl` 비교)인 항목을 건너뛰어 선호 지도 순서대로 한 번씩만 출력되게 한다.

#### 3. [Medium] `MapPage` 핀 카드 왼쪽 위 열기 버튼이 `VisitCard compact` 내용과 겹침
- **위치**: `src/pages/MapPage.tsx:548-570` (참조 `src/components/VisitCard.tsx:26-54`)
- **문제**: DOM/이벤트 측면에서는 열기 `<a>`와 닫기 `<button>`이 `<VisitCard>`(`<Link>`)의 형제 요소라 **탭 충돌·중첩 링크 버블링은 없다**. 그러나 레이아웃상 시각적 겹침이 발생한다.
  - `<VisitCard compact>`는 상단 패딩 `p-2.5`(`10px`), 썸네일 `size-20`(`x=10..90, y=10..90`), `gap-3`(`12px`) 구조여서 장소명(`visit.placeName`)이 **`x=102px, y=12px`**부터 시작한다.
  - 열기 버튼은 `absolute -top-2.5 left-1.5`(`top: -10px, left: 6px`), 폭 약 `150~165px`(`🗺️ 네이버 지도로 열기 ↗`), 높이 약 `25~27px`이라 하단이 **`y ≈ 15~17px`**까지 내려온다.
- **실패 시나리오**: 360~390px 모바일 화면에서 핀을 탭하면 왼쪽 위 열기 필이 썸네일 상단과 **장소명 첫 3~4글자의 윗부분을 직접 가린다**. 또한 우측 `X` 닫기 버튼 상단(`bottom: 124px`)과 우측 하단 "내 위치" 버튼(`bottom-32` = `128px`) 사이 간격이 `4px`에 불과해 오터치하기 쉽고, 열기 버튼 높이(`~25px`)도 엄지 터치 타깃으로는 다소 작다.
- **제안 수정**: 열기 버튼과 닫기 버튼을 `<VisitCard>` 위에 겹치지 않는 별도 상단 행(`<div className="mb-1.5 flex items-center justify-between px-1">`)으로 분리 배치하고(버튼 높이 `py-1.5` 이상 확보), `selectedVisit` 활성 시 우측 지도 컨트롤의 `bottom-32`를 `bottom-40` 정도로 올려 간격을 넉넉히 띄운다.

#### 4. [Low] 다른 탭에서 `localStorage.clear()` 호출 시 선호 지도 상태 동기화 누락
- **위치**: `src/hooks/mapApp.ts:27-31`
- **문제**: `onStorage`가 `if (e.key !== KEY) return`으로 거르기 때문에, 다른 탭에서 `localStorage.clear()`가 실행될 때 브라우저가 발생시키는 `e.key === null` 이벤트를 무시한다.
- **실패 시나리오**: 두 탭이 열려 있고 네이버 지도가 선택된 상태에서 다른 탭이 `localStorage.clear()`를 호출하면, 현재 탭의 메모리 캐시 `current`는 `'naver'`로 남아 실제 스토리지(기본값 `'kakao'`)와 어긋난다.
- **제안 수정**: `if (e.key !== null && e.key !== KEY) return`으로 변경한다.

#### 5. [Nit] 소소한 방어 및 정리
- `src/lib/mapApps.ts:59`: `typeof place.lat === 'number' && typeof place.lng === 'number'` 대신 `Number.isFinite(place.lat) && Number.isFinite(place.lng)`를 쓰면 `MapPage.tsx:53`과 일관되고 `NaN`도 방어한다.
- `src/hooks/mapApp.ts:50`: `useSyncExternalStore`의 3번째 인자 `() => DEFAULT`를 모듈 상수 `const getServerSnapshot = (): MapApp => DEFAULT`로 빼면 렌더마다 새 클로저를 만들지 않는다. (구독자가 여러 개인 `VisitDetailPage`에서 `window` `storage` 리스너를 1개만 공유하게 바꾸면 더 깔끔하지만 현재도 cleanup이 정확해 문제는 없다.)
- `src/pages/ProfilePage.tsx:522`: `MapAppSetting` 라디오 버튼에 `min-h-[44px]`를 추가하면 페이지 내 다른 버튼들과 터치 영역 일관성이 맞는다.

---

### 확인했고 괜찮은 것
- **`place.map.kakao.com/{id}` 링크 형식 (`mapApps.ts:56-58`)**: 카카오 공식 장소 상세 URL 형식이며(PC·모바일 앱 연동 모두 정상 동작), `/^\d+$/` 검증으로 숫자 외 값이나 경로 삽입을 안전하게 차단한다. `VisitDetailPage`에서 `MiniMap`으로 `region`·`kakaoPlaceId`·`links` props 전달도 정확하다.
- **`useSyncExternalStore` SSR 스냅샷 & `localStorage` 예외 처리 (`hooks/mapApp.ts`)**: `read()`와 `setPreferredMapApp()` 모두 `try/catch`로 감싸 사파리 프라이빗 모드·스토리지 차단·SSR 환경에서 예외 없이 세션 메모리 상태로 우아하게 폴백한다. 잘못된 저장값도 `'kakao'`로 안전 폴백하며, 스냅샷이 원시 문자열이라 참조 안정성 문제가 없다.
- **`MapPage` 핀 카드 이벤트 격리 (`MapPage.tsx:548-570`)**: 열기 `<a>`와 닫기 `<button>`이 `<VisitCard>`(`<Link>`) 바깥 형제 요소로 배치되어 중첩 링크·상세 페이지 오이동·카카오맵 클릭 전파 문제가 없다.
- **UI·접근성·공유 텍스트**: `PlaceInfoCard` 선호 앱 순서, `MiniMap` 조사 처리(`카카오맵으로`/`네이버 지도로`)와 `aria-label`, `ProfilePage`의 `role="radiogroup"`/`role="radio"`/`aria-checked` 및 반말 톤, `readableUrl`의 한글만 디코딩(공백·쉼표 인코딩 유지), `rel="noopener noreferrer"`/`rel="noreferrer"` 모두 깔끔하다.
- **타입·린트**: `npx tsc -b` 및 대상 9개 파일 `npx oxlint` 모두 오류·경고 0건.

---

## Claude 반영 결과 (코드 리뷰 7건 전부 반영)

| # | 처리 | 내용 |
|---|---|---|
| 1 | 수정 | `savedMapLink`가 `normalizeUrl` + `hostname`으로 판별한다. 네이버는 `map.naver.com`·`place.naver.com`만 믿고 `naver.me`는 뺀다. 카카오는 `map.kakao.com` 계열을 먼저 쓰고 `kko.to`·`kko.kakao.com`은 그다음이다. 반환값은 정규화한 URL이다. 정규식 `SHORT_LINK`는 지웠다. |
| 2 | 수정 | `buildShareText`가 지도 링크 두 개를 먼저 계산한다. 일반 링크 목록에서 `normalizeUrl` 결과가 같은 항목은 빼서 중복을 없앴다. |
| 3 | 수정 | 핀 카드의 열기·닫기 버튼을 카드 위 별도 줄로 옮겼다. 열기는 `min-h-9`, 닫기는 `size-9`다. 카드가 열렸을 때 오른쪽 지도 버튼을 `bottom-[11.5rem]`으로 올렸다. 미리보기 스크린샷으로 겹침이 없는지 확인했다. |
| 4 | 수정 | storage 이벤트에서 `e.key === null`(다른 탭의 clear)도 받는다. |
| 5 | 수정 | `Number.isFinite`로 좌표를 검사한다. `getServerSnapshot`을 모듈 상수로 뺐다. 설정 버튼에 `min-h-[44px]`을 줬다. |

`npx tsc -b` 통과.

---

## Antigravity 재검증 (2026-12-13)

**결론: 통과**

변경된 5개 파일(`src/lib/mapApps.ts`, `src/lib/share.ts`, `src/hooks/mapApp.ts`, `src/pages/MapPage.tsx`, `src/pages/ProfilePage.tsx`)을 모두 확인했고, `npx tsc -b` 및 대상 5개 파일 `npx oxlint` 모두 오류·경고 0건으로 통과했다.

- **#1 (`src/lib/mapApps.ts:34-64`)**: `normalizeUrl` + `URL.hostname` + 경계 일치(`isHost`) 기반으로 깔끔하게 교체됐다. `naver.me`가 `savedMapLink`에서 제외되어 비지도 단축 링크 오작동이 차단됐고, 카카오는 `map.kakao.com` 계열 우선 → `kko.to`/`kko.kakao.com` 순으로 정규화 URL을 반환한다.
- **#2 (`src/lib/share.ts:40-51`)**: `mapEntries`를 먼저 계산해 `Set`에 담고 `visit.links` 루프에서 `normalizeUrl(l.url) ?? l.url` 기준으로 중복을 건너뛰어, 장소 검색 자동 링크나 저장된 지도 링크가 두 번 출력되지 않으면서 `naver.me` 같은 일반 링크는 그대로 유지된다.
- **#3 (`src/pages/MapPage.tsx:518-572`)**: 열기(`min-h-9`)·닫기(`size-9`) 버튼이 `<VisitCard compact />` 위 별도 줄(`mb-1.5`)로 분리되어 썸네일·장소명 겹침이 완전히 해소됐고, 우측 컨트롤(`bottom-[11.5rem]` = 184px)과 카드 상단(약 156px) 사이 28px 여백도 충분하다.
- **#4 (`src/hooks/mapApp.ts:27-32`)**: `e.key !== null && e.key !== KEY`로 다른 탭의 `localStorage.clear()` 동기화 누락이 해결됐다.
- **#5 (`mapApps.ts:79`, `mapApp.ts:50`, `ProfilePage.tsx:522`)**: `Number.isFinite` 좌표 검사, 모듈 상수 `getServerSnapshot`, 설정 버튼 `min-h-[44px]` 모두 정확히 반영됐고 새 회귀나 부작용은 없다.
