# Claude 교차 검토 요청서 (Antigravity 단독 진행분)

> **사용법**: 클로드 토큰이 회복되면 클로드에게 `"docs/review-request-for-claude.md 읽고 안티그래비티가 작업한 내용 교차 검토해줘"`라고 요청하면 된다.
> - 기준 시점: 2026-12-14 (클로드 토큰 소진 이후 안티그래비티가 이어서 진행한 배포 + 기능 추가 2라운드)
> - 배포 저장소: `https://github.com/Junghan0329/ttogallae` (`main` 브랜치 → GitHub Pages `https://junghan0329.github.io/ttogallae/`)

---

## 1. 변경 라운드 요약

### Round A — 최초 배포 & "가기 전 공유·예약함" + 1·2·3순위 알림 (커밋 `d5647df`, `84f5384`)
- **GitHub Pages 배포 개시**: `Junghan0329/ttogallae` 생성, `VITE_SUPABASE_URL`·`VITE_SUPABASE_ANON_KEY` 저장소 변수 등록, Pages workflow 활성화 및 배포 완료.
  - ⚠️ `VITE_KAKAO_JS_KEY`(배포용 `feedd3…`)는 로컬에 원문이 없어 미등록 상태 → 사용자에게 키 확인 후 등록 필요.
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

### Round B — 사용자 요청 6건 반영 (이번 커밋)
1. **`+` 버튼 옆 하트 제거**: `dulkok/src/components/AppLayout.tsx` (`BottomNav` 중앙 `+` 버튼의 `💗` 스팬 제거).
2. **모바일 Safari/Chrome 화면 고정 (확대·축소 및 좌우 이동 차단)**:
   - `dulkok/index.html`: viewport에 `maximum-scale=1.0, minimum-scale=1.0, user-scalable=no` 추가.
   - `dulkok/src/index.css`: `html, body`에 `overflow-x: clip`, `overscroll-behavior-x: none`, `touch-action: pan-y`, `-webkit-text-size-adjust: 100%`, `@media (pointer: coarse)` 입력창 `font-size: max(16px, 1em)`(iOS 자동 확대 방지). 가로 스크롤(`.no-scrollbar`)은 `touch-action: pan-x pan-y`, 지도 캔버스(`[data-allow-map-zoom='true']`)는 `touch-action: none` 예외 유지.
   - `dulkok/src/main.tsx`: `lockMobileZoom()`으로 `gesturestart/change/end` 및 멀티터치 `touchmove` 차단 (`[data-allow-map-zoom="true"]` 내부인 `MapPage`·`LocationPicker` 지도는 줌 허용).
3. **배포 사이트 카카오맵 연동 안 됨 원인 확인**:
   - GitHub 저장소 변수(`gh variable list -R Junghan0329/ttogallae`)에 `VITE_KAKAO_JS_KEY`가 미등록된 상태(로컬에는 개발용 키 `a553a6…`만 있고 배포용 키 `feedd3…` 원문이 없음). 사용자에게 배포용 키를 받아 `gh variable set VITE_KAKAO_JS_KEY` 등록 필요.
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

*(클로드 토큰 회복 후 여기에 심각도별 이슈 목록 또는 `통과` 판정을 작성해 주세요.)*
