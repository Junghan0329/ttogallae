# 로그인 중 이탈 시 메인 로그인 화면 무한 로딩 버그 — 원인 분석 및 수정안 검토 (Antigravity)

- 검토 기준: `main` (`3d795d3`), 설치된 `@supabase/auth-js` (`GoTrueClient.js`, `fetch.js`) 직접 열람
- 대상 파일: `src/lib/supabase.ts`, `src/hooks/auth.tsx`, `src/hooks/data.ts`, `src/pages/LoginPage.tsx`, `src/components/AppLayout.tsx`, `src/pages/HomePage.tsx`, `src/lib/queryClient.ts`, `public/sw.js`

---

## 1. 클로드 1차 분석 검증 및 놓친 원인

### 맞다고 확인한 부분
1. **`navigator.locks` 교착 아님**: 설치된 `GoTrueClient.js:154, 197-208` 확인 결과 `settings.lock == null`이면 lockless 경로를 쓰므로 예전 `navigator.locks` 교착은 해당 없음.
   - 다만 lockless 경로에서도 `this.initializePromise`(`GoTrueClient.js:346, 2413, 3709`)와 `this.refreshingDeferred`(`GoTrueClient.js:4257`)가 single-flight로 모든 후속 호출을 묶기 때문에, 내부 `fetch`가 타임아웃 없이 매달리면 **체감상 lock 교착과 똑같은 전체 Auth 정지**가 발생함.
2. **타임아웃 없는 `fetch`가 핵심 근본 원인**: `src/lib/supabase.ts:19-23`의 `createClient`에 `global.fetch` 타임아웃이 없고, `auth-js/dist/module/lib/fetch.js:113`도 `fetcher(url, requestParams)`를 무기한 대기함. 모바일 OS(특히 iOS Safari/PWA)가 백그라운드 전환 시 TCP 소켓을 조용히 끊으면 Promise가 영원히 `pending`으로 남아 `LoginPage` 버튼(`"잠깐만… 💭"`), `INITIAL_SESSION`, `useMeQuery`가 모두 멈춤.
3. **bfcache로 인한 `oauthBusy` 고정**: OAuth 도입 후 외부 페이지에서 뒤로가기 시 bfcache 복원으로 `oauthBusy`가 `true`로 남는 문제 맞음.

### 클로드가 놓쳤거나 보완이 필요한 원인 4가지

1. **`LoginPage`가 `gate === 'loading'`을 처리하지 않음 (가장 직접적인 "메인 로그인 화면 무한 대기" 원인)** — `src/pages/LoginPage.tsx:29-31`
   - `LoginPage`는 `ready` / `noProfile` / `noCouple` / `unconfigured` / `error`만 리다이렉트하고 **`gate === 'loading'`일 때는 로그인 폼을 그대로 렌더**함.
   - `signInWithPassword`는 성공해 `session`이 세팅됐는데 직후의 `useMeQuery`(`profiles` + `couple_members`)가 이탈로 매달리면 `useGate()`(`data.ts:304-315`)는 `'loading'`을 돌려줌.
   - 그러면 사용자는 **로그인에 성공했는데도 다시 메인 로그인 화면**을 보게 되고, 로그인을 또 눌러도 `s.user.id === lastUserId`라 `queryClient.clear()`도 안 불리고 TanStack Query가 매달린 `qk.me(userId)` Promise를 그대로 재사용해 **영원히 로그인 화면에서 빠져나오지 못함**.
2. **TanStack Query 기본값 `networkMode: 'online'`의 `paused` 함정** — `src/lib/queryClient.ts:3-7`, `src/hooks/data.ts:310-311`
   - 앱 이탈·복귀 직후 `navigator.onLine`이 순간 `false`로 잡히거나 연결이 끊기면 `useMeQuery`가 `fetchStatus: 'paused'`에 멈춤.
   - 이때 `q.data`는 `undefined`, `q.isError`는 `false`이므로 `useGate()`는 `'error'`가 아니라 **`'loading'`에 영원히 머무름**(심지어 `retry: 1`도 실행되지 않음). iOS standalone PWA에서는 복귀 시 `online` 이벤트가 누락되는 경우도 잦아 치명적임.
3. **iOS Standalone PWA의 OAuth `SFSafariViewController` 닫기 이벤트 특성**
   - 홈 화면에 추가한 iOS PWA에서 `signInWithOAuth`로 외부 도메인(카카오·구글)을 열면 인앱 `SFSafariViewController` 시트가 뜸.
   - 사용자가 시트를 "완료/취소"로 닫고 돌아올 때 `pageshow(persisted)`는 안 뜨고 `visibilitychange`도 iOS 버전에 따라 누락될 수 있음 → `focus` 이벤트까지 함께 걸어야 `oauthBusy`가 안전하게 풀림.
4. **로그인 후 `HomePage` 등의 무표시 빈 화면** — `src/components/AppLayout.tsx:20`, `src/pages/HomePage.tsx:81`
   - `AppLayout.tsx:20`: `gate === 'loading'`이 스피너·안내·탈출 버튼 없는 빈 `<AppFrame />`만 그림.
   - `HomePage.tsx:81`: `if (!couple || !visits) return null`이라 `useCouple`/`useVisits`가 매달리거나 에러(`isError`)가 나도 빈 화면으로 멈춤.

### 기타 후보 점검 결과
- **`detectSessionInUrl` 해시 처리 (`GoTrueClient.js:388-431`)**: implicit 흐름에서 `#access_token=...` 복귀 시 내부적으로 `_getUser(access_token)`을 호출하는데 이 역시 타임아웃 없는 `fetch`라 이탈 시 `_initialize()`가 매달릴 수 있음(수정안 1로 함께 해결됨). 사용자가 OAuth 동의창에서 취소해 `#error=...`로 돌아오면 `INITIAL_SESSION(null)`이 정상 발행돼 무한 로딩은 안 걸림.
- **`onAuthStateChange` 콜백 안의 `setState` (`hooks/auth.tsx:27-33`)**: 콜백 안에서 `supabase.auth.*` 비동기 메서드를 부르지 않고 동기 `queryClient.clear()` + `setSession(s)`만 호출하므로 교착 없음.
- **`queryClient.clear()` 타이밍 (`hooks/auth.tsx:29`)**: `INITIAL_SESSION(null)` 이후 로그인(`SIGNED_IN`) 시 1회 정상 호출. 백그라운드 복귀(`_onVisibilityChanged` → `_recoverAndRefresh`) 시 같은 `userId`면 `clear()`가 안 불려 정상 캐시 유지(단, 위 원인 1처럼 이미 매달린 `useMeQuery`가 있을 땐 재로그인해도 캐시가 안 깨짐).
- **서비스 워커 (`public/sw.js:11`)**: `fetch` 리스너가 `event.respondWith()`를 부르지 않는 no-op이라 요청을 가로채거나 캐시 교착을 일으키지 않음.
- **`/login` ↔ `/` 리다이렉트 루프**: 모든 `GateState` 분기 점검 결과 순환 리다이렉트는 없음.

---

## 2. 재현 시나리오 (코드 근거)

### 시나리오 A — 이메일 로그인 버튼 `"잠깐만… 💭"` 무한 고정 (가장 흔함)
1. `/login`에서 이메일·비밀번호 입력 후 로그인 버튼 탭 → `LoginPage.tsx:63` `setBusy(true)` → 버튼이 `"잠깐만… 💭"`으로 잠김.
2. `LoginPage.tsx:66` `supabase.auth.signInWithPassword()` → `GoTrueClient.js:931` → `fetch.js:113` `fetch('/auth/v1/token?grant_type=password')` (타임아웃 없음).
3. 응답 전 사용자가 홈 화면으로 나가거나 앱 전환 → 모바일 OS가 백그라운드 소켓을 조용히 끊어 Promise가 영원히 `pending`.
4. 복귀 후에도 `finally { setBusy(false) }`(`LoginPage.tsx:88-90`)에 도달하지 못해 메인 로그인 화면이 무한 대기.

### 시나리오 B — 로그인은 성공했는데 로그인 화면에 갇힘
1. 시나리오 A에서 `signInWithPassword`는 성공(`session` 저장 + `SIGNED_IN` → `AuthProvider` `setSession(s)`, `LoginPage` `busy = false`).
2. `useMeQuery`(`data.ts:60-76`)가 `profiles` + `couple_members` 조회를 시작하는 순간 사용자가 앱 이탈 → fetch가 pending(또는 `networkMode: 'online'`으로 `fetchStatus: 'paused'`).
3. `useGate()`(`data.ts:304-315`)가 `'loading'` 반환 → `LoginPage.tsx:29-31`에 `loading` 처리가 없어 로그인 폼이 그대로 노출됨.
4. 사용자가 다시 로그인을 눌러도 `qk.me(userId)`에 매달린 요청이 남아 있어 영원히 로그인 화면에 멈춤.

### 시나리오 C — 저장된 세션 만료 후 앱 재진입 시 빈 화면 무한 로딩
1. `AuthProvider`(`hooks/auth.tsx:18-33`)가 `session = undefined`로 시작하고 `onAuthStateChange`의 `INITIAL_SESSION`을 기다림.
2. `GoTrueClient.js:3709` `await this.initializePromise` → `433행` `_recoverAndRefresh()` → `4190행` `_callRefreshToken()` → `fetch` (타임아웃 없음) 도중 이탈.
3. `INITIAL_SESSION` 미발행 → `session === undefined` 유지 → `useGate() === 'loading'` → `AppLayout.tsx:20`이 빈 `<AppFrame />`만 계속 표시.

### 시나리오 D — OAuth(카카오·구글) 왕복 중 뒤로가기 / 취소 시 버튼 잠금
1. `LoginPage.tsx:36` `setOauthBusy(provider)` → 외부 OAuth 페이지 이동.
2. 사용자가 뒤로가기(bfcache 복원) 또는 iOS PWA `SFSafariViewController` 닫기로 복귀 → `oauthBusy`가 `null`로 초기화되지 않아 모든 로그인 버튼이 영구 비활성화.

---

## 3. 클로드 수정안 평가 및 대안

### 수정안 1: `createClient`의 `global.fetch` 타임아웃 — **찬성 · P0 최우선 (핵심 근본 수정)**
- **평가**: `initializePromise`, `refreshingDeferred`, `signInWithPassword`, `useMeQuery`를 한 번에 해결하는 유일한 근본 수정.
- **타임아웃·부작용 검토**:
  - **일반 API 12~15초**: 느린 LTE에서도 정상 로그인/조회는 보통 1~4초라 12~15초면 오탐 위험이 매우 낮음. 단, TanStack Query의 `retry: 1`과 합쳐지면 최악의 경우 `타임아웃 × 2`(30초)가 되므로 **일반 요청 12초**, **Storage(`/storage/v1/object`) 60초** 정도가 체감과 안정성의 균형이 좋음.
  - **사진 업로드 영향**: 앱이 `resizeImage`로 장당 수백 KB 수준으로 축소한 뒤 요청별로 업로드하므로 Storage 60초는 느린 LTE에서도 충분함.
- **구현 주의사항 3가지**:
  1. `AbortSignal.any`는 iOS Safari 17.4+부터 지원하므로(iOS 16~17.3 미지원), `AbortController` + `setTimeout` + 기존 `init?.signal` 리스너(`finally`에서 `clearTimeout` 및 `removeEventListener`)로 폴백을 기본 구현하는 게 안전함.
  2. `global.fetch(input, init)`의 `input`은 `string | URL | Request` 모두 가능하므로 `typeof input === 'string' ? input : input instanceof URL ? input.href : input.url`로 안전하게 URL 추출.
  3. `lib/supabase.ts:37`의 `fetchEnabledOAuthProviders()`는 `createClient`를 안 거치므로 같은 타임아웃 fetch(예: 6초) 적용. `errorMessage()`(`lib/supabase.ts:47`)에 `/abort|timeout|timed out/i` → `'서버 응답이 늦어지고 있어. 연결을 확인하고 다시 눌러줘'` 추가.

### 수정안 2: `AppLayout` / `useGate` 로딩 화면 & 10초 초과 탈출 UI — **찬성 · P0**
- **평가**: 빈 `<AppFrame />` 대신 로딩 표시 + 일정 시간 초과 시 탈출구(`[다시 시도]` / `[새로고침]`)를 주는 방향 아주 좋음.
- **추가 보완**:
  - `useGate()`(`data.ts:310`)에서 `if (!me && (q.isError || q.fetchStatus === 'paused')) return 'error'`를 추가하면 오프라인 `paused`로 인한 무한 `'loading'`이 즉시 `<ErrorNotice />`로 풀림.
  - **`LoginPage.tsx:29-31`**에서도 `session != null && gate === 'loading'`일 때는 로그인 폼 대신 로딩 카드(+ 10초 초과 시 `[다시 시도]` / `[새로고침]`)를 보여줘 시나리오 B를 차단해야 함.
  - `[다시 시도]` 클릭 시 `retryMe()`가 매달린 기존 쿼리에 막히지 않도록 `queryClient.cancelQueries({ queryKey: ['me'] })` 후 `refetchQueries`하거나, `session === undefined` 상태면 `window.location.reload()`를 실행하는 편이 확실함.

### 수정안 3: `LoginPage` `pageshow` / `visibilitychange` 복구 — **조건부 찬성 · P0 (부작용 주의)**
- **평가**: `pageshow(persisted)`에서 `busy`/`oauthBusy`를 푸는 것은 부작용 없이 완벽함.
- **부작용 주의**: `visibilitychange(visible)`에서 **이메일 `busy`를 무조건 `false`로 풀면**, 사용자가 로그인 버튼 직후 알림창을 잠깐 내렸다 올렸을 때 원래 `signInWithPassword`/`signUp` 요청은 아직 정상 진행 중인데 버튼이 다시 활성화되어 **중복 요청**(회원가입 시 `"이미 가입된 이메일이야"` 오표시 등)이 생길 수 있음.
- **권장 대안**:
  - `oauthBusy`: `pageshow(persisted)` + `visibilitychange(visible)` + `focus`(OAuth 이동 시작 후 1초 이상 지났을 때, iOS `SFSafariViewController` 대응)에서 해제.
  - 이메일 `busy`: `hidden`으로 갔다가 `visible`로 복귀했을 때 `busy`가 `true`이면 무조건 풀지 말고, **(a)** `fetchWithTimeout`(12~15초)으로 자연 타임아웃되게 두되, **(b)** `hidden` 경과 시간이 3초 이상이면 현재 로그인 요청에 연결된 `AbortController`를 abort(또는 별도 안내 `"잠시 나가서 연결이 끊겼을 수 있어. 다시 눌러줘"`와 함께 해제)하는 편이 안전함.

### 수정안 4: `AuthProvider` 10초 후 `getSession()` 재시도 → `null` 폴백 — **⚠️ 반박 / 수정 권장**
- **문제 1 (`getSession()` 재시도는 구조적으로 무효)**: `GoTrueClient.js:2413`에서 `getSession()`은 `onAuthStateChange`와 **정확히 같은 `await this.initializePromise`와 `this.refreshingDeferred`를 기다림**. `INITIAL_SESSION`이 10초 안에 안 왔다면 `getSession()`도 똑같이 매달려 절대 끝나지 않음.
- **문제 2 (타이밍 충돌 — 정상 사용자 강제 로그아웃)**: 수정안 1의 fetch 타임아웃이 15초인데 수정안 4가 10초에 `session = null`로 밀어 버리면, 느린 LTE에서 11초 만에 성공할 세션 갱신을 10초에 잘라내어 정상 사용자를 `/login`으로 튕겨냄.
- **문제 3 (후속 영구 정지 위험)**: `initializePromise`가 정말 아직 안 끝난 상태에서 `session = null`만 세팅하면, 사용자가 `/login`에서 다시 로그인해도 직후 `profiles` 조회(`fetchWithAuth` → `getSession()`)가 그 `initializePromise`에 걸려 다시 무한 대기함.
- **권장 대안**:
  - `GoTrueClient.js:3733`은 `_initialize()`가 네트워크 오류(abort 포함)로 끝나면 `catch`에서 반드시 `INITIAL_SESSION(null)`을 발행하므로, **수정안 1(`fetch` 타임아웃 12~15초)만 있으면 `INITIAL_SESSION` 미발행 문제가 근본적으로 해소됨**.
  - 따라서 `AuthProvider`에서 10초에 `session = null`로 덮어쓰는 로직은 **넣지 않는 것을 권장**함. 대신 수정안 2(`AppLayout`에서 `'loading'`이 fetch 타임아웃보다 살짝 긴 **15초** 이상 지속되면 `"연결이 느려"` + `[새로고침]` 버튼 표시)를 최후의 탈출구로 두는 것이 부작용이 전혀 없고 확실함.

---

## 4. 권장 적용 우선순위

1. **P0 (필수 · 근본 해결)**:
   - **수정안 1**: `createClient` `global.fetch` 타임아웃 (일반 12~15초, Storage 60초, `AbortController` 호환 래퍼 + `errorMessage` 타임아웃 번역 + `fetchEnabledOAuthProviders` 동일 적용)
   - **수정안 2 보강**: `useGate()`에 `q.fetchStatus === 'paused'` → `'error'` 처리 + `LoginPage`의 `session != null && gate === 'loading'` 로딩/탈출 화면 + `AppLayout` 로딩 스피너 및 12~15초 초과 시 `[다시 시도]` / `[새로고침]` 버튼
   - **수정안 3 보강**: `LoginPage` `pageshow(persisted)`에서 `busy`/`oauthBusy` 해제 + `visibilitychange(visible)`/`focus`에서 `oauthBusy` 해제(iOS PWA 대응)
2. **P1 (같이 정리하면 좋음)**:
   - `HomePage.tsx:81`에서 `useCouple()`/`useVisits()`의 로딩 스켈레톤 및 `isError` 재시도 처리(현재 `null` 빈 화면 방지)
   - OAuth 취소 복귀 시 URL 해시의 `error_description`을 정리하고 간단한 안내 표시
3. **비추천 (제외)**:
   - 수정안 4의 `10초 후 getSession() 재시도 → session = null 강제`(위 근거 3가지로 무효·역효과).

---

## 5. 수정 교차 검증 (Antigravity)

- **판정: 통과** (커밋·배포 진행 가능 — 발견된 blocking/medium/low 이슈 없음)
- **정적 검증**: `cd dulkok && npm run build` 통과, 대상 6개 파일 `npx oxlint` **에러 0 · 신규 경고 0** (기존 경고 2건만 유지).

### 1. 이전 검토 반영 확인
- `fetchWithTimeout` (일반 12초 / Storage 60초 / Functions 30초 / `fetchEnabledOAuthProviders` 6초, `AbortController` 직접 결합으로 iOS 16~17.3 호환, `errorMessage`에 타임아웃·`fetch failed`·`Load failed` 번역 추가) — 정확히 반영됨.
- `postgrest-js` 2.120 `fetchWithRetry`(`dist/index.mjs:212`)에서 `TimeoutError`는 바깥 `request.signal`이 안 끊어지면 3회 재시도(55초)되는 문제를 짚어 **`AbortError`**로 처리한 판단이 매우 정확함.
- `useGate`의 `fetchStatus === 'paused'` → `'error'` 처리, `LoginPage`의 `gate === 'loading' && session` → `<LoadingNotice />`, `AppLayout`/`HomePage`/`OnboardingPage`의 `<LoadingNotice />`(15초 후 `[다시 시도]`·`[새로고침]`), `retryMe`/`retryActiveQueries`의 `cancelQueries` 선행, 수정안 4 제외 모두 일치함.

### 2. 부작용 6개 항목 점검 결과
1. **성공 응답 뒤 타이머 유지 (`supabase.ts:48-57`)**: **문제 없음**.
   - Auth/REST JSON 응답은 수십 KB 미만이라 수 ms 안에 본문 읽기가 끝나고, 완료 후 12초 뒤 발동하는 `controller.abort()`는 Fetch 규격상 no-op임.
   - 사진 표시는 서명 URL을 `<img src>`로 직접 불러 `global.fetch`를 타지 않고, Storage 업로드/다운로드는 60초 제한이라 리사이즈된 사진(수백 KB)에 충분함. Realtime은 WebSocket이라 `global.fetch`와 무관하며, 앱 내 HTTP 스트리밍도 없음.
2. **`AbortError` 이름이 `auth-js` / `storage-js`에 미치는 영향**: **문제 없음**.
   - 설치된 `@supabase/auth-js`(`lib/fetch.js:113-120`)는 `fetcher` 예외를 종류 무관하게 `AuthRetryableFetchError(_getErrorMessage(e), 0)`로 감싸므로 `AbortError`를 "사용자 취소"로 특별 분기하지 않음(`AbortError` 분기는 미사용인 `locks.js`·`webauthn.js`에만 존재). 메시지가 `'Request timed out'`이라 `_recoverAndRefresh`/`_emitInitialSession`이 안전하게 처리하고 `errorMessage()`도 한국어 시간 초과 문구로 매핑됨.
   - `@supabase/storage-js` 역시 `AbortError` 특별 분기 없음.
   - `@supabase/postgrest-js`만 `AbortError` 시 불필요한 3회 재시도를 생략해 의도대로 12초에 종료됨.
3. **`fetchStatus === 'paused'` → `'error'` 첫 진입 시 번쩍임 (`hooks/data.ts:318`)**: **허용 가능 (OK)**.
   - `navigator.onLine === false`이면서 `me` 캐시가 없을 때만 발생함. 실제 오프라인이면 15초 대기 대신 즉시 `<ErrorNotice />`가 뜨는 편이 낫고, 네트워크가 붙어 `online` 이벤트가 오면 TanStack Query가 자동 재개해 별도 조작 없이 정상 화면으로 넘어감.
4. **`retryActiveQueries()`의 화면 밖 쿼리 / Realtime 영향 (`hooks/data.ts:95-98`)**: **문제 없음**.
   - `{ type: 'active' }`는 현재 마운트된 옵저버가 있는 쿼리만 대상이라 화면 밖 비활성 쿼리를 건드리지 않음. `RealtimeSync`는 WebSocket 채널이라 영향 없음. (레포지토리가 `queryFn({ signal })`을 Supabase에 전달하지 않아도 `cancelQueries`가 TanStack Query의 매달린 구독을 끊고 `refetchQueries`가 새 요청을 시작하며, 옛 요청은 `fetchWithTimeout`이 12초에 정리함.)
5. **`LoginPage` 이벤트 경합 (`LoginPage.tsx:36-75, 83-105`)**: **문제 없음**.
   - `oauthStartedAt` 1초 가드로 OAuth 탭 직후 `focus` 반사에 의한 조기 해제를 막고, 1초 이후 `visibilitychange(visible)`·`focus`와 bfcache `pageshow(persisted)`에서 모두 `oauthBusy`를 안전하게 품(iOS standalone PWA `SFSafariViewController` 닫기 포함).
   - 이메일 로그인은 3초 미만 짧은 이탈(알림창 등)에서는 유지, 3초 이상 이탈 복귀 시에만 `reqSeq` 증가로 옛 응답을 무시하고 버튼을 풀어 줌. 늦게 성공해도 `SIGNED_IN` 이벤트로 정상 전환됨.
6. **`HomePage`에서 `couple === null`일 때 `<LoadingNotice />` 영구 표시 가능성 (`HomePage.tsx:85`)**: **문제 없음**.
   - `HomePage`는 `AppLayout` 안에서만 렌더되며, `membership === null`이면 `useGate()`가 `'noCouple'`을 반환해 `AppLayout`이 `/onboarding`으로 먼저 리다이렉트함. `couple_members.couple_id`는 `couples(id) on delete cascade` 외래키라 정상 상태에서 `couple === null`이 될 수 없고, 드물게 조회 직전 커플이 삭제돼도 15초 뒤 `LoadingNotice`의 `[다시 시도]`(`retryActiveQueries`가 `me`도 재조회)로 `/onboarding`에 복구됨.

### 3. 참고 Nit (수정 불필요 · 추후 참고용)
- `supabase.ts:48-57`: `fetchWithTimeout`이 성공한 응답에도 타이머를 남겨 두므로 `outer?.addEventListener('abort', forward)` 리스너가 최대 12초(Storage 60초) 동안 유지되지만, 커플 2인 앱의 요청 빈도상 메모리 영향은 무시 가능한 수준임.
- `LoginPage.tsx:62`: 이메일 로그인 도중 3초 이상 나갔다가 돌아왔을 때 옛 요청이 실제로 실패해 12초 뒤 만료되면 무시되지만, `mode === 'signup'`에서 첫 요청이 서버에 이미 도달한 뒤 사용자가 재시도하면 두 번째 요청에 `"이미 가입된 이메일이야. 로그인해줘"` 안내가 뜨므로 사용자가 로그인으로 전환할 수 있어 실사용 혼선은 적음.
