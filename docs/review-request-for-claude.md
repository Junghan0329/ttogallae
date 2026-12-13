# Claude 교차 검토 요청서 (Antigravity 단독 진행분)

> **사용법**: 클로드 토큰이 회복되면 클로드에게 `"docs/review-request-for-claude.md 읽고 안티그래비티가 작업한 내용 교차 검토해줘"`라고 요청하면 된다.
> - 기준 시점: 2026-12-14 (클로드 토큰 소진 이후 안티그래비티가 이어서 진행한 배포 + 기능 추가 2라운드)
> - 배포 저장소: `https://github.com/Junghan0329/ttogallae` (`main` 브랜치 → GitHub Pages `https://junghan0329.github.io/ttogallae/`)

---

## 1. 변경 라운드 요약

### Round A — 최초 배포 & "가기 전 공유·예약함" + 1·2·3순위 알림 (커밋 `d5647df`, `84f5384`)
- **GitHub Pages 배포 개시**: `Junghan0329/ttogallae` 생성, `VITE_SUPABASE_URL`·`VITE_SUPABASE_ANON_KEY`·`VITE_KAKAO_JS_KEY`(배포용 `feedd3…`) 저장소 변수 모두 등록 완료, Pages workflow 활성화 및 배포 완료.
- **DB 스키마 (`dulkok/supabase/schema.sql`)**:
  - `public.shared_places` 테이블 + RLS(`select/insert/update/delete` 커플 격리, `insert` 시 `created_by_slot = public.my_slot()` 강제) + `touch_updated_at` 트리거 + `supabase_realtime` 등록.
  - `public.push_subscriptions` 테이블 + RLS(`user_id = auth.uid() and couple_id = public.my_couple_id()`).
  - ⚠️ 사용자가 Supabase SQL Editor에서 최신 `schema.sql`을 한 번 재실행해야 실제 DB에 반영됨 (미적용 시 `sharedPlaceRepository.list`가 `schemaMissing: true`로 안전 폴백).
- **PWA Share Target & Service Worker**:
  - `dulkok/public/manifest.webmanifest`에 `share_target` (`action: "./share"`, `GET`, `title/text/url`) 추가.
  - `dulkok/public/sw.js` 추가 + `src/main.tsx` 등록 (안드로이드 `share_target` 활성화 + `push`/`notificationclick` 처리).
- **공유 파서·캘린더 알람·알림 유틸**:
  - `dulkok/src/lib/sharedText.ts`: 네이버 지도/카카오맵/캐치테이블 공유 텍스트 파싱, 한국어 예약 오픈 시각 추정(`parseKoreanOpenTime`), 로그인 전 공유 내용 `sessionStorage` 보존(`savePendingShare`/`takePendingShare`).
  - `dulkok/src/lib/calendarAlarm.ts`: 2순위 선택 기능 — 10분 전 + 정각 알람과 예약 URL이 포함된 표준 `.ics` 생성·다운로드.
  - `dulkok/src/lib/notifications.ts` + `dulkok/supabase/functions/send-push/index.ts`: 3순위 선택 기능 — 기기 알림 권한/Web Push 구독 관리 및 Edge Function 템플릿.
- **UI & 실시간 알림**:
  - `dulkok/src/repositories/sharedPlaceRepository.ts`, `dulkok/src/hooks/data.ts` (`useSharedPlaces`, `useUnreadSharedPlaces`, `RealtimeSync`의 `shared_places` INSERT 알림 발행).
  - `dulkok/src/components/SharedPlaceAlert.tsx`: 1순위 앱 내 실시간 상단 알림 카드 (한마디 + `예약 바로가기` 버튼).
  - `dulkok/src/pages/SharedPlacesPage.tsx` (`/shared`), `dulkok/src/pages/ShareReceivePage.tsx` (`/share`, `/shared/:id/edit`).
  - `dulkok/src/pages/HomePage.tsx` (`공유함` 헤더 버튼·안 읽음 배지·홈 상단 미확인 공유 알림 카드), `dulkok/src/pages/VisitFormPage.tsx` (`?fromShared=<id>` 기록 전환), `dulkok/src/pages/ProfilePage.tsx` (`NotificationSetting` 카드).

### Round B — 사용자 요청 6건 반영 (커밋 `f7db7e0`)
1. **`+` 버튼 옆 하트 제거**: `dulkok/src/components/AppLayout.tsx` (`BottomNav` 중앙 `+` 버튼의 `💗` 스팬 제거).
2. **모바일 Safari/Chrome 화면 고정 (확대·축소 및 좌우 이동 차단)**:
   - `dulkok/index.html`: viewport에 `maximum-scale=1.0, minimum-scale=1.0, user-scalable=no` 추가.
   - `dulkok/src/index.css`: `html, body`에 `overflow-x: clip`, `overscroll-behavior-x: none`, `touch-action: pan-y`, `-webkit-text-size-adjust: 100%`, `@media (pointer: coarse)` 입력창 `font-size: max(16px, 1em)`(iOS 자동 확대 방지). 가로 스크롤(`.no-scrollbar`)은 `touch-action: pan-x pan-y`, 지도 캔버스(`[data-allow-map-zoom='true']`)는 `touch-action: none` 예외 유지.
   - `dulkok/src/main.tsx`: `lockMobileZoom()`으로 `gesturestart/change/end` 및 멀티터치 `touchmove` 차단 (`[data-allow-map-zoom="true"]` 내부인 `MapPage`·`LocationPicker` 지도는 줌 허용).
3. **배포 사이트 카카오맵 연동 안 됨 원인 확인 및 해결**:
   - GitHub 저장소 변수에 `VITE_KAKAO_JS_KEY`가 누락되어 있었음을 확인 → 사용자로부터 배포용 키(`feedd3…`)를 받아 `gh variable set VITE_KAKAO_JS_KEY` 등록 후 재배포 완료(`LIVE_STATUS=200`).
4. **우측 하단 탭 `'우리'` → `'정보'` 변경**: `dulkok/src/components/AppLayout.tsx`, `dulkok/src/pages/ProfilePage.tsx`.
5. **구글 · 카카오 소셜 로그인 연동**:
   - `dulkok/src/pages/LoginPage.tsx`: `supabase.auth.signInWithOAuth({ provider: 'google' | 'kakao', options: { redirectTo } })` 버튼 추가(초대 코드 `pendingInvite` 유지 + Supabase 미활성화 시 안내 메시지).
   - `dulkok/src/hooks/data.ts` + `dulkok/src/pages/OnboardingPage.tsx`: 소셜 계정 `user_metadata`에서 초기 애칭(`suggestedName`, 최대 10자) 자동 채우기.
   - `docs/SETUP.md`: D절에 Google/카카오 OAuth 활성화 및 Callback URL 안내 추가.
6. **`+` 기록 화면에서 네이버 지도도 선택 가능하게 확장**:
   - `dulkok/src/lib/kakao.ts`: `geocodeAddress(address)` 추가 (카카오 `Geocoder.addressSearch`로 주소 → 좌표 변환, 키 없거나 실패 시 `null`).
   - `dulkok/src/components/NaverPlaceImport.tsx`: 네이버 지도 검색 열기 + 공유 텍스트 원탭 붙여넣기 파싱 + 주소 기반 좌표 자동 변환 모달.
   - `dulkok/src/pages/VisitFormPage.tsx`: 선호 지도 순서(`orderedMapApps`)대로 `카카오맵 찾기` / `네이버 지도 찾기` 2버튼 제공.

---

## 2. Claude 집중 검토 체크리스트

Claude는 아래 항목을 중점적으로 교차 검증해 주세요 (코드는 고치지 말고 리뷰 의견 먼저 작성 권장).

1. **보안 / RLS (`dulkok/supabase/schema.sql`, `dulkok/supabase/functions/send-push/index.ts`)**:
   - `shared_places`의 RLS 정책(`insert` 시 `created_by_slot = public.my_slot()`, `update` 시 다른 커플 `converted_visit_id`를 넣을 수 있는지 여부 — 복합 FK `(converted_visit_id, couple_id)` 필요성 검토!).
   - `push_subscriptions`의 `endpoint unique` 제약으로 인해 같은 기기에서 계정 전환 시 upsert 충돌 가능성 여부.
   - `send-push/index.ts`에서 `place.created_by !== user.id` 검사 및 JWT 검증 흐름.
2. **모바일 화면 고정 & 지도/스크롤 회귀 (`index.html`, `src/index.css`, `src/main.tsx`, `MapPage.tsx`, `MiniMap.tsx`)**:
   - `overflow-x: clip`이 모든 `position: sticky` 헤더와 정상 공존하는지.
   - `lockMobileZoom()`의 멀티터치 `touchmove` 차단이 `MapPage`/`LocationPicker` 핀치 줌이나 `VisitDetailPage` 사진 확대 뷰어(`zoom`)에 원치 않는 영향을 주지 않는지.
   - `@media (pointer: coarse) { input, textarea, select { font-size: max(16px, 1em); } }`가 `OnboardingPage` 초대 코드 입력칸(`text-xl`)이나 `VisitFormPage` 좁은 2열 입력칸 레이아웃을 깨뜨리지 않는지.
3. **소셜 로그인 & 공유 리다이렉트 (`LoginPage.tsx`, `AppLayout.tsx`, `ShareReceivePage.tsx`)**:
   - `signInWithOAuth`의 `redirectTo`가 GitHub Pages 서브경로(`/ttogallae/` 및 `/ttogallae/join?code=...`)에서 정상 동작하는지, `pendingShare`와 `pendingInvite`가 충돌하지 않는지.
   - `OnboardingPage`의 `useState(() => me?.suggestedName ?? '')`가 `me` 로딩 타이밍에 빈 값으로 고정되지 않는지 (`gate === 'noProfile'`일 때 `me`가 이미 로드돼 있으므로 안전하지만 확인!).
4. **네이버 지도 찾기 & 파서 (`sharedText.ts`, `NaverPlaceImport.tsx`, `VisitFormPage.tsx`)**:
   - 네이버 지도/카카오맵 실제 모바일 공유 텍스트 변형(줄바꿈, `[네이버 지도]` 접두어, 주소 없는 공유, `naver.me` + 예약 링크 동시 포함) 파싱 정확도.
   - `NaverPlaceImport`에서 `geocodeAddress` 비동기 race condition (`geocodeSeqRef`) 및 언마운트 후 상태 업데이트 안전성.
5. **타입·린트·빌드**:
   - `cd dulkok && npm run build` 및 `npx oxlint src` 상태.

---

## Claude 교차 검토 결과

> 검토일 2026-12-14 · 사용자 요청에 따라 **기능·코드는 그대로 두고 의견만** 적음 (수정은 사용자 승인 후)
> 근거: 코드 열람 + `npm run build` + `npx oxlint src` + **실서버(Supabase)에 테스트 계정으로 직접 호출한 결과**

### 실서버 종단 테스트 (테스트 계정 A·B = 커플, C = 남)
- 가입·프로필·기록장 만들기·초대 연결·기록·후기(각자 자리만)·사진 올리기/서명 URL·삭제 연쇄 → **모두 통과**
- 남(C)은 기록·후기·사진·초대 코드·공유함 모두 못 봄/못 씀 → **통과**
- 실시간: B가 구독한 뒤 A가 기록 → B에게 INSERT 도착 → **통과** (DELETE 는 필터 없이 와서 현재 `RealtimeSync` 방식이 맞음)
- `shared_places`, `push_subscriptions` 테이블은 실서버에 있음 (Round A 스키마는 반영됨)
- 빌드 통과, 린트 오류 0 (경고 12, 기존 것 위주)

### 이슈 (심각도순)

| # | 심각도 | 내용 | 근거 | 제안 |
|---|---|---|---|---|
| 1 | 🟠 중간 | **소셜 로그인 버튼을 누르면 JSON 오류 화면으로 튕김** | 실서버 `/auth/v1/settings` 결과 `google:false, kakao:false`. `signInWithOAuth`는 서버를 거치지 않고 바로 이동하므로 앱 안의 "아직 켜져 있지 않아" 안내는 절대 안 뜨고, `Unsupported provider` JSON 페이지가 뜸 | (a) Supabase에서 구글·카카오 공급자를 켜거나 (b) 켜기 전까지 `/auth/v1/settings`를 확인해 버튼을 숨김 |
| 2 | 🟠 중간 | **Round B 스키마(`shared_places_update` 강화)가 실서버에 미반영** | A가 자기 공유 항목의 `converted_visit_id`를 **다른 커플의 기록 id**로 update → 통과됨 | 최신 `schema.sql` 재실행 필요 |
| 3 | 🟡 낮음 | `shared_places` 작성자 위조 | A가 `created_by = B의 id`로 insert 가능, B가 A 항목의 `created_by`/`created_by_slot`을 자기 것으로 update 가능 (커플 안에서만). `send-push`가 `created_by`로 발송 권한을 판단하므로 짝꿍 명의로 푸시를 보낼 수 있음 | insert 정책에 `created_by = auth.uid()` 추가, update 는 `created_by`·`created_by_slot`·`couple_id` 컬럼 제외한 컬럼 단위 grant |
| 4 | 🟡 낮음 | insert 때 `converted_visit_id`에 남 커플 기록 연결 가능 | 실서버 insert 통과. 상대 기록 내용은 RLS로 안 보여서 유출은 없고 무결성만 깨짐 | insert 정책에도 update 와 같은 `exists(...)` 조건 추가 |
| 5 | 🟡 낮음 | `push_subscriptions` 계정 전환 충돌 | 같은 기기에서 다른 계정으로 로그인 후 알림 켜면 `upsert(onConflict: endpoint)`가 남의 행 update 를 RLS에 막혀 조용히 실패. 로그아웃 때 구독 삭제도 없음 → 이전 계정의 짝꿍 알림이 이 기기로 계속 옴 | 로그아웃 시 구독 행 삭제, 또는 `security definer` RPC로 endpoint 소유권 이전 (현재 VAPID 키 미설정이라 실제 영향은 아직 없음) |
| 6 | 🟡 낮음 | `NaverPlaceImport` 주소 변환 경쟁 | 주소 있는 글 → 곧바로 주소 없는 글로 바꾸면 `else` 분기에서 `geocodeSeqRef`를 올리지 않아 앞 결과 좌표가 늦게 들어와 붙음 | `else` 에서도 `++geocodeSeqRef.current` |
| 7 | ⚪ 참고 | 사진 확대 뷰어에서 핀치 확대 불가 | `lockMobileZoom()`이 지도 밖 멀티터치를 모두 막음 (사용자 요청 사항이라 의도대로) | 원하면 뷰어에 `data-allow-map-zoom` 같은 예외 속성 |

### 점검표 항목별 판정
- `overflow-x: clip` + sticky 헤더: `clip`은 스크롤 컨테이너를 만들지 않아 sticky 정상 → **OK**
- `@media (pointer: coarse)` 16px: 13px 입력칸이 휴대폰에서 16px로 커지지만 레이아웃 깨짐 요소는 못 찾음 → **OK (실기기 확인 권장)**
- OAuth `redirectTo` + 초대 코드: supabase-js 기본 `flowType: 'implicit'`이라 토큰이 `#` 뒤로 와서 `?code=초대코드`와 안 겹침, Pages 404.html 폴백도 있음 → **OK** (단 #1 해결 전엔 동작 불가)
- `OnboardingPage` `suggestedName` 초기값: `noProfile` 게이트를 지나야 들어오므로 `me` 로드 완료 상태 → **OK**
- `send-push` JWT 검증: `admin.auth.getUser(jwt)` + `created_by` 확인 흐름은 맞음 (#3 고치면 안전)

**판정: 조건부 통과** — 기능은 그대로 두고 #1·#2는 테스트 전에 처리 권장, #3~#6은 작은 수정.

---

### 보강: 코드 정적 교차 검토 (Orca 작업자 `task_db996e4581a2`, 2026-12-14)

> 위의 실서버 테스트 결과는 그대로 두고, **위 표에 없는 것**만 추가함. 이번에도 코드는 고치지 않음.
> 빌드와 린트는 다시 확인함: `npm run build` exit 0(번들 808 kB, 500 kB 초과 경고만 있음), `npx oxlint src` 에러 0·경고 12. 경고는 모두 기존 파일에서 나온 것이고 이번 라운드에서 새로 생긴 경고는 없음.

#### 추가 이슈

8. **[medium] `html, body { overflow-x: clip }` 때문에 모달의 배경 스크롤 잠금이 풀림** — `dulkok/src/index.css:95`. 영향받는 곳: `NaverPlaceImport.tsx:48`, `PlaceSearch.tsx:59`, `MiniMap.tsx:147`
   - 원인: `body`의 overflow는 `html`의 overflow가 `visible`일 때만 뷰포트로 전달됨(CSS Overflow 규칙). 지금은 `html`이 `clip`이라서, 모달이 거는 `document.body.style.overflow = 'hidden'`이 뷰포트에 닿지 않음.
   - 재현: 기록 폼에서 `카카오맵 찾기`나 `네이버 지도 찾기` 오버레이를 연 뒤 가장자리를 쓸면 뒤쪽 페이지가 스크롤됨(iOS에서는 고무줄 효과). 모달이 열린 동안에는 `body`가 스크롤 컨테이너가 돼서 sticky 헤더도 잠깐 고정되지 않음.
   - 수정 제안: `AppFrame`에 이미 `overflow-x-clip`이 있으니 `html`의 `overflow-x: clip`은 빼기. 아니면 모달 3곳에서 `document.documentElement.style.overflow`를 잠그도록 바꾸기.

9. **[medium] 공유함 수정 화면에서 지도/예약 링크를 지워도 저장되지 않음** — `dulkok/src/pages/ShareReceivePage.tsx:136-160`, `dulkok/src/repositories/sharedPlaceRepository.ts:181-182`
   - 원인: 링크 칸을 비우면 `cleanMap`·`cleanRes`가 `undefined`가 됨. 그런데 `update()`는 `!== undefined`일 때만 patch에 넣어서, 지운 값이 아예 전달되지 않음.
   - 재현: `/shared/:id/edit`에서 예약 링크를 지우고 저장 → 목록에 예전 "예약 바로가기" 버튼이 그대로 남아 있음.
   - 수정 제안: 수정할 때는 빈 값을 `''`로 넘기기. `cleanUrl('')`이 `null`을 돌려주므로 DB에서 정상적으로 지워짐.

10. **[medium] 공유 파서가 지역명으로 시작하는 가게 이름을 주소로 착각함** — `dulkok/src/lib/sharedText.ts:24-25, 109-113`
    - 원인: `ADDRESS_RE = ^(서울|부산|…|제주)\S*\s+\S+`라서, 줄이 지역명으로 시작하고 단어가 두 개 이상이면 주소로 판단함.
    - 재현: `[네이버 지도]\n서울숲 브런치카페\n서울 성동구 서울숲2길 32\nhttps://naver.me/x` → `address="서울숲 브런치카페"`, `placeName="서울 성동구 …"`가 됨. `제주 흑돼지 본점`, `부산집 성수점`, `광주식당 2호점`도 마찬가지임. 그러면 `geocodeAddress`가 엉뚱한 좌표를 찾거나 실패함.
    - 수정 제안: 주소로 판단하려면 행정구역 토큰(`(시|도|구|군)\s`)과 도로명/번지(`(로|길)\s*\d` 또는 `\d+(-\d+)?$`)가 함께 있어야 하도록 바꾸기. 실제 공유 텍스트 샘플로 단위 테스트를 추가하는 것도 권장함.

11. **[low] 네이버에서 가져왔는데 좌표가 없으면 이전 핀과 `kakaoPlaceId`가 그대로 남음** — `dulkok/src/pages/VisitFormPage.tsx:150-158`
    - 재현: 카카오맵으로 A를 골라 핀이 지정됨 → 네이버로 B를 가져왔는데 지오코딩 실패 → 이름·주소는 B인데 핀과 `kakao_place_id`는 A로 저장됨.
    - 수정 제안: 좌표가 없으면 `setPos(null); setKakaoPlaceId(undefined)`. 지오코딩 중에는 "이 장소로 채우기" 버튼을 잠깐 비활성화하기.

12. **[low] `isMissingSharedTableError`가 너무 넓게 걸림** — `sharedPlaceRepository.ts:64`
    - 원인: `/shared_places/i.test(message)` 조건이라 RLS 위반(`… policy for table "shared_places"`)이나 CHECK 위반(`shared_places_place_name_check`)도 "테이블이 아직 적용 안 됐어"로 안내됨. `list()`에서는 `schemaMissing`으로 숨겨지고, `markSeen`·`markVisited`에서는 무시됨.
    - 수정 제안: `code === '42P01' || code === 'PGRST205'`만 남기기.

13. **[low] 링크 스킴을 DB에서 막지 않음** — `schema.sql:112-113`
    - 클라이언트는 `normalizeUrl`로 http(s)만 허용하지만, API로 직접 넣으면 `intent:`나 `javascript:` 같은 값도 저장됨. React 19가 `href`의 `javascript:`는 막아 주지만, 다른 스킴과 SW `openWindow`는 막지 못함.
    - 수정 제안: `check (reservation_url ~* '^https?://')`, `map_url`도 동일하게.

14. **[low] `send-push` 재전송 제한이 없고, 앱이 열려 있으면 알림이 두 번 뜸** — `send-push/index.ts:41-73`, `hooks/data.ts` RealtimeSync
    - 같은 `sharedPlaceId`로 함수를 반복 호출하면 짝꿍 기기에 알림이 계속 울림. 또 앱이 열려 있으면 Realtime 로컬 알림(tag `ttogallae-shared-place`)과 Web Push(tag `shared-<id>`)가 따로 떠서 2개가 쌓임.
    - 수정 제안: `push_sent_at` 컬럼을 두고 null일 때만 보내기. 두 알림의 tag를 `shared-<id>`로 통일하기.

15. **[low] `.ics` 캘린더 다운로드가 iOS 홈 화면 PWA에서 동작하지 않을 수 있음** — `calendarAlarm.ts:337-348`, `ShareReceivePage.tsx:181`
    - `await` 저장이 끝난 뒤(사용자 제스처가 끝난 뒤) blob `a.download`를 실행하고, 1초 뒤에 `revokeObjectURL`을 함. iOS standalone 모드에서는 무시되거나 미리보기만 뜰 수 있어서 실기기 확인이 필요함.
    - 수정 제안: 저장 완료 화면이나 공유함 카드의 "캘린더 알람" 버튼(사용자 탭 안에서 실행)으로 안내하기. revoke는 60초 정도로 늘리기.

16. **[low] 복합 FK를 넣는다면 `set null` 대상 컬럼을 지정해야 함** — 위 #4 보충
    - `foreign key (converted_visit_id, couple_id) references visits (id, couple_id) on delete set null`이라고만 쓰면, visit을 삭제할 때 `couple_id`까지 null이 돼서 NOT NULL 위반이 남. `on delete set null (converted_visit_id)`(PG15+)로 써야 함. 이 FK를 넣으면 insert와 update 정책의 `exists(...)`도 스키마 차원에서 함께 보장됨.

#### nit
- `sharedText.ts:192`: `밤 12시`가 정오(12:00)로 해석됨. `3시간 뒤`도 3시로 잡힘(`시(?!간)` 권장).
- `sharedText.ts:84-88`: 인스타·블로그처럼 지도도 예약도 아닌 링크가 먼저 나오면 `reservationUrl`로 분류돼서 "예약 링크 바로가기"로 표시됨.
- `ShareReceivePage.tsx:63`: `takePendingShare()`(sessionStorage 삭제라는 부수효과)가 `useMemo` 안에 있음. StrictMode 개발 모드에서 두 번 호출되면 미리 채우기가 빠질 수 있으니, `useState` 초기화 함수나 ref 1회 가드로 옮기는 걸 권장함.
- `hooks/data.ts:51`: `slice(0, 10)`은 UTF-16 단위로 잘라서 이모지 서로게이트가 깨질 수 있음. `Array.from(val).slice(0, 10).join('')` 권장.
- `NaverPlaceImport.tsx:274`: `onChange`마다 카카오 지오코딩을 호출함. 300ms 디바운스로 쿼터를 아끼는 걸 권장함.
- SETUP.md D절: Supabase **Redirect URLs** 허용 목록(`https://junghan0329.github.io/ttogallae/**`) 안내가 빠져 있음. 없으면 Site URL로 돌아가서 `/join?code=` 경로가 사라짐(초대 코드는 localStorage에 있어서 복구는 됨). 나중에 PKCE로 바꾸면 OAuth `?code=`와 초대 `?code=`가 겹치니 초대 파라미터 이름을 `invite=`로 바꿔 두면 안전함.
- `public/sw.js:11`: 빈 `fetch` 핸들러는 크롬에서 "no-op fetch handler" 경고만 남김. 빼도 됨.

#### 위 판정에 대한 정정 1건
- 위 점검표의 "`@media (pointer: coarse)` 16px: 13px 입력칸이 휴대폰에서 16px로 커짐"은 **실제로는 적용되지 않음**. 이 규칙은 `@layer base` 안에 있어서, `text-sm`·`text-[13px]` 같은 utilities 레이어 클래스에 밀림. 그래서 입력칸 크기는 그대로이고 레이아웃도 안 깨짐. 대신 iOS 포커스 자동 확대는 이 규칙이 아니라 viewport의 `maximum-scale=1`이 막고 있음. 16px를 확실히 적용하려면 규칙을 `@layer utilities`로 옮기거나 `!important`를 붙여야 함.

#### 확인했고 괜찮은 것 (보강)
- Realtime `shared_places`: INSERT·UPDATE는 `couple_id` 필터로 받고, DELETE는 캐시에 있는 id일 때만 다시 불러옴. 보낸 사람이 내 slot이면 알림을 띄우지 않음.
- `sw.js notificationclick`: 범위(scope) 안의 URL이면 기존 창으로 이동하고, 외부 예약 링크는 `openWindow`로 엶. 빌드된 `dist/index.html`도 manifest와 icon 경로가 `/ttogallae/`로 제대로 바뀜. `share_target`(`./share` GET)도 `404.html` 폴백으로 받음.
- 지도 핀치 예외: `MapPage`와 `LocationPicker`의 지도 div에 `data-allow-map-zoom`이 붙어 있고, CSS `touch-action: none`과 JS 제스처 예외가 둘 다 적용돼 있음. `.no-scrollbar` 가로 스크롤은 자기 자신이 스크롤 컨테이너라 body의 `pan-y` 제한을 받지 않음.
- 공유 리다이렉트 흐름: 로그인 전 `/share?…` → `BareLayout`이 sessionStorage에 저장 → 로그인·온보딩 → `/` → `AppLayout`이 `/share`로 보냄 → 폼에서 한 번만 꺼내 씀. 초대(localStorage `pendingInvite`)와 공유(sessionStorage `pendingShare`)는 저장소와 키가 달라서 충돌하지 않음.
- `VisitFormPage ?fromShared=`: visits 스키마 길이 제한(40/20/80/120자)에 맞춰 잘라서 넣고, 저장한 뒤 `markVisited`로 연결함. 지도 앱 버튼은 `MapApp = 'kakao' | 'naver'` 두 가지뿐이라 key가 겹치지 않음.
- `calendarAlarm.ts`: UTC `Z` 시각, RFC 5545 이스케이프(`\\ ; , \n`), `VALARM` 2개(-10분, 정각) 구성이 올바름.
- AppLayout: `+` 버튼 하트 제거와 `우리` → `정보` 탭 이름 변경이 반영돼 있음.

**보강 후 종합 판정: 조건부 통과 유지.** high는 없음. 위 #1·#2에 더해 **#8(모달 스크롤 잠금)·#9(링크 삭제 안 됨)·#10(지역명으로 시작하는 가게 이름 오인)** 3건을 medium으로 추가함. 셋 다 실제 사용 중에 바로 겪을 수 있으니 다음 라운드에서 같이 고치는 걸 권장함.

---

## Claude 반영 결과 (2026-12-14, 기능은 그대로 두고 수정만)

| # | 처리 | 내용 |
|---|---|---|
| 1 | ✅ | 소셜 로그인 버튼은 `/auth/v1/settings`에서 **켜진 공급자만** 보임 (`fetchEnabledOAuthProviders`). 지금은 둘 다 꺼져 있어 숨김, Supabase에서 켜면 코드 수정 없이 나타남 |
| 2 | ⏳ | 최신 `schema.sql` 실서버 재실행 필요 (사용자 Supabase 토큰 또는 SQL Editor) |
| 3 | ✅ | `shared_places_insert`에 `created_by = auth.uid()`, update 는 컬럼 단위 grant (작성자·커플·`push_sent_at` 못 고침) |
| 4 | ✅ | insert 정책에도 `converted_visit_id` 같은 커플 확인 (복합 FK 대신 정책으로 → #16의 `set null` 문제도 피함) |
| 5 | ✅ | 로그아웃 때 이 기기 푸시 구독 해지 + 행 삭제 (`signOut` → `disableDeviceNotifications`) |
| 6 | ✅ | `NaverPlaceImport` 새 입력마다 seq 증가, 300ms 디바운스, 언마운트 시 타이머 정리, 좌표 찾는 중엔 적용 버튼 잠금 |
| 7 | — | 사진 핀치 확대 불가는 화면 고정 요청대로 유지 |
| 8 | ✅ | `overflow-x: clip`을 `html`에서 빼고 `body`에만 → 모달 스크롤 잠금 복구 |
| 9 | ✅ | 공유 수정에서 빈 링크는 `''`로 넘겨 DB에서 지워짐 |
| 10 | ✅ | `isAddressLine`: 시·도 시작 + 행정구역 단어 + 도로명/번지 숫자 셋 다 있어야 주소. 가게 이름 4종·실제 주소 7종으로 확인 |
| 11 | ✅ | 네이버로 가져오면 `kakaoPlaceId` 버리고, 좌표 없으면 이전 핀도 지움 |
| 12 | ✅ | `isMissingSharedTableError`는 `42P01`·`PGRST205`만 |
| 13 | ✅ | `map_url`·`reservation_url`에 `^https?://` CHECK |
| 14 | ✅ | `push_sent_at` 컬럼 + `send-push`가 null일 때만 원자적으로 차지해서 한 번만 발송, 로컬 알림 tag 를 `shared-<id>`로 통일 |
| 15 | 🔶 | revoke 를 60초로 늘림. iOS 홈화면 앱 동작은 실기기 확인 필요 |
| 16 | ✅ | #4 방식으로 대체 |
| nit | ✅ | `시(?!간)`, `takePendingShare`를 `useState` 초기화로, 이름 자르기 `Array.from`, SETUP D절 안내 보강 |
| nit | — | `밤 12시`(다음날 0시라 날짜 처리 필요), 지도·예약 외 링크 분류, `sw.js` 빈 fetch 핸들러는 보류 |

- `npm run build` 통과, `npx oxlint src` 에러 0·경고 12(기존과 같음)
