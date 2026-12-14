# 로그인 편의·소셜 연동 설계 회의안 (Antigravity 검토 · 2026-12-14)

> **목적**: 사용자의 로그인 유지·아이디 저장·일반 가입 후 소셜 계정 연동 요청 및 회원 정보 관리 질문에 대해, 실제 코드(`dulkok/src/lib/supabase.ts`, `hooks/auth.tsx`, `pages/LoginPage.tsx`, `pages/ProfilePage.tsx`)와 설치된 `@supabase/auth-js` v2 내부 구현(`GoTrueClient.js`), `supabase/schema.sql`을 대조 검증하고 Claude와 최종 구현 계획을 합의한다.
> **전제 조건**: 유료 API/계정 금지(완전 무료 유지), 기존 로그인 사용자 무중단 호환, 모바일/iOS PWA 안정성 확보.

---

## 0. 핵심 결론 요약 (TL;DR)

| 항목 | 의견 | 핵심 보완점 / 주의사항 |
|---|---|---|
| **A. 로그인 유지 (기본 ON)** | **찬성 (보완안)** | `SupportedStorage` 어댑터의 `setItem`/`removeItem`에서 반대쪽 저장소까지 동시 정리(키 하드코딩 불필요). `ttogallae.remember` 미설정 시 기본 ON으로 기존 사용자 100% 호환. `GoTrueClient`의 `BroadcastChannel`과 `sessionStorage` 멀티탭 차이·iOS PWA 백그라운드 종료 특성 명시 필요. |
| **B. 아이디(이메일) 저장 (기본 OFF)** | **찬성** | 키는 기존 컨벤션에 맞춰 `ttogallae.savedEmail`. 체크 해제 즉시 삭제, 비밀번호 미저장, 공용 기기 1줄 안내 추가. |
| **C. 일반 가입 뒤 소셜 연동** | **찬성 (필수 보완 3건)** | ① **`mailer_autoconfirm: true`는 Pre-ATO 실제 취약** → 두 사람 가입 완료 직후(또는 즉시) `Confirm Email` ON 권장. ② **`linkIdentity` 실패 시 `GoTrueClient`가 URL `#error` 해시를 지우지 않고 이벤트도 안 보냄** → `ProfilePage`에서 해시 에러 파싱·표시·정리 필수. ③ **`updateUser({ password })`는 `auth.identities`에 `'email'`을 추가하지 않는 Supabase 제약** → 이번 범위는 `linkIdentity`/`unlinkIdentity`에 집중하고 비밀번호 추가 UI는 보류(또는 제약 명시) 추천. |
| **D. 회원 정보 관리 설명** | **찬성 (보충 3건)** | `schema.sql` 기준 `cascade` vs `set null` 차이, Storage `photos` 버킷 수동 정리 필요, `auth.identities` 위치 보충. |
| **전체 구현 순서** | **로그인(A·B·C) 먼저 → 재미 기능 배치(시크릿 후기 → 싱크로율 → 룰렛)** | 사용자 직접 요청 + 실사용 온보딩 시점 + `ProfilePage.tsx` 충돌 최소화. |

---

## 1. A. 로그인 유지 (체크박스, 기본 ON)

### 의견: **찬성 (아래 어댑터·UX 보완 포함)**

### 1-1. 스토리지 어댑터 설계 (키 하드코딩 제거)
- **플래그 키 네이밍**: 기존 로컬 설정 키(`ttogallae.mapApp`, `ttogallae.pendingInvite`)와 일관되게 **`ttogallae.remember`** (`'1'` / `'0'`) 사용을 권장한다 (`localStorage`에 저장해 OAuth 외부 리다이렉트 왕복에서도 유지).
- **기본값 & 기존 사용자 호환성**:
  - `isRememberEnabled()`: `localStorage.getItem('ttogallae.remember') !== '0'` → 키가 없는 기존 로그인 사용자는 자동으로 `true`(`localStorage`)로 동작해 **기존 세션이 전혀 끊어지지 않는다**.
- **커스텀 `SupportedStorage` 어댑터 동작**:
  - `getItem(key)`: `isRememberEnabled() ? localStorage.getItem(key) : sessionStorage.getItem(key)`
  - `setItem(key, value)`: 현재 활성 저장소에 기록하고 **반대쪽 저장소에서는 `removeItem(key)` 즉시 삭제**.
  - `removeItem(key)`: **`localStorage`와 `sessionStorage` 양쪽 모두에서 `removeItem(key)` 삭제**.
  - **장점**: `sb-<ref>-auth-token` 문자열을 하드코딩하지 않아도 SDK가 쓰는 모든 인증 키(`sb-...-auth-token`, `sb-...-auth-token-user` 등)가 양쪽에 중복 잔류하지 않는다.
  - 추가 안전장치: `setRememberEnabled(next)` 호출 시(로그인 버튼 클릭 직전) 반대쪽 저장소에 남아 있는 `sb-` 접두사 키도 함께 비워 만료/유령 토큰 혼입을 원천 차단한다. 모든 storage 접근은 시크릿 모드/차단 브라우저 대비 `try/catch`로 감싼다.

### 1-2. 클로드가 확인 요청한 5가지 기술 쟁점
1. **기존 사용자 호환성**: 통과(플래그 부재 = `true` → `localStorage` 그대로 읽음).
2. **플래그 전환 시 반대쪽 잔류 세션 정리**: 통과(위 양쪽 `removeItem` + `setRememberEnabled` 시 반대쪽 `sb-` 키 정리로 해결).
3. **멀티 탭 동작 & `BroadcastChannel` 주의점 (실측 발견)**:
   - `GoTrueClient.js:267-289`는 `new BroadcastChannel(this.storageKey)`로 탭 간 `SIGNED_IN`/`SIGNED_OUT`/`TOKEN_REFRESHED`를 전파한다.
   - `remember = false`(`sessionStorage` 모드)에서 **새 탭을 열면 로그아웃 상태**가 되는 것은 브라우저 표준 동작이라 수용 가능하다.
   - 다만 **이미 두 탭을 띄워 둔 상태**에서 Tab 1이 `remember = false`로 로그인하면, `BroadcastChannel`로 `SIGNED_IN`을 받은 Tab 2는 React 상태(`AuthProvider`)가 로그인된 것처럼 보이지만 Tab 2의 `sessionStorage`는 비어 있어 API 요청 시 `null` 세션이 되는 불일치가 발생할 수 있다.
   - **대응**: 모바일 2인 앱에서 다중 탭 로그인은 드문 시나리오이므로 `sessionStorage` 제약을 수용하되, `remember = false` 체크 해제 시 `"이 탭·앱을 닫으면 로그아웃돼 (새 탭은 다시 로그인)"` 안내를 짧게 붙인다. (선택적으로 `AuthProvider`에서 `SIGNED_IN` 수신 시 `remember === false`이고 현재 탭 `sessionStorage`에 세션이 없으면 무시하는 가드 3줄을 넣으면 탭 불일치까지 완전히 막을 수 있다.)
4. **iOS 홈 화면 앱(PWA, standalone)에서 `sessionStorage` 수명**:
   - iOS PWA에서는 사용자가 앱을 위로 쓸어 닫을 때뿐만 아니라, **백그라운드 상태에서 iOS가 메모리 회수(jetsam)로 WebView를 종료할 때도 `sessionStorage`가 즉시 지워진다**.
   - 반면 OAuth 왕복 자체는 현재 `implicit` flow + `ttogallae.remember`의 `localStorage` 보관 조합 덕분에, 돌아온 뒤 `_getSessionFromURL()`이 새 세션을 `sessionStorage`에 정상 기록한다(PKCE처럼 `code_verifier`가 유실돼 실패할 위험도 없음).
   - 결론: 기본값을 **ON**으로 유지하고, 사용자가 직접 OFF로 바꿀 때만 짧은 안내를 보여주면 iOS PWA에서도 기대와 실제가 일치한다.
5. **`fetchWithTimeout` 및 무한 로딩 수정과의 충돌 여부**:
   - **충돌 없음**. `fetchWithTimeout`은 네트워크 `fetch` 계층이고 `auth.storage`는 동기 저장소 계층이다. `LoginPage.tsx`의 `pageshow`/`visibilitychange`/`focus` 버튼 해제 로직과도 충돌하지 않는다. `setRememberEnabled(remember)`만 `signInWithPassword` / `signUp` / `signInWithOAuth` 호출 **직전**에 동기 호출하면 된다.

### 1-3. UI 배치 팁
- "로그인 유지"는 이메일 로그인·회원가입·소셜 로그인 **모두에 적용**되므로, 이메일 폼과 소셜 버튼 양쪽에 걸쳐 인식될 수 있는 위치(예: 이메일 폼의 제출 버튼 위 + 소셜 버튼에서도 적용됨이 자연스러운 체크박스 행)에 배치한다.

### 1-4. 영향받는 파일 (A)
- 신규: `dulkok/src/lib/authStorage.ts` (remember 플래그 + `SupportedStorage` 어댑터 + savedEmail 유틸 묶음)
- 수정: `dulkok/src/lib/supabase.ts` (`auth.storage` 주입), `dulkok/src/pages/LoginPage.tsx` (체크박스 + 제출/소셜 직전 플래그 저장), (선택) `dulkok/src/hooks/auth.tsx` (멀티탭 `sessionStorage` 가드)

---

## 2. B. 아이디(이메일) 저장 (체크박스, 기본 OFF)

### 의견: **찬성**

### 2-1. 세부 설계
- **저장 키**: `localStorage` 키 `ttogallae.savedEmail`.
- **초기 상태**: 마운트 시 `savedEmail`이 있으면 `email` 입력창에 미리 채우고 `saveEmail = true`로 시작; 없으면 `''` + `false`.
- **저장/삭제 시점**:
  - 로그인(`signInWithPassword`) 또는 가입(`signUp`) 성공 시 `saveEmail === true`면 `email.trim()` 저장, `false`면 삭제.
  - **보안 디테일**: 사용자가 체크박스를 **OFF로 바꾼 순간 즉시** `localStorage.removeItem('ttogallae.savedEmail')`를 실행한다(로그인하지 않고 닫아도 공용 기기에 이메일이 남지 않게).
- **모드별 표시**: `mode === 'login'`일 때만 "이메일 저장" 체크박스 표시(`signup` 모드에서는 숨김). 비밀번호는 절대 저장하지 않음(기존 `autoComplete="email"`, `autoComplete="current-password"` 유지).
- **공용 기기 문구**: "이메일 저장"을 켰거나 "로그인 유지"가 켜진 상태에서 `LoginPage` 체크박스 줄 아래 작은 보조 텍스트 1줄(`"공용 기기에서는 체크를 해제해줘"`) 정도면 화면을 어지럽히지 않으면서 충분하다.

### 2-2. 영향받는 파일 (B)
- `dulkok/src/lib/authStorage.ts` (A와 공용), `dulkok/src/pages/LoginPage.tsx`

---

## 3. C. 이메일 가입 뒤 소셜 계정 연동 (및 해제)

### 의견: **찬성 (보안 검증 결과 + SDK 함정 2건 반드시 반영)**

### 3-1. [핵심 보안 질문] `mailer_autoconfirm: true`일 때 사전 하이재킹(Pre-ATO)은 실제로 가능한가?
- **검증 결과: 예, 기술적으로 실제로 가능합니다.**
  - Supabase Auth(GoTrue `auth/internal/api/external.go`)에는 사전 하이재킹 방어 코드가 있지만, **`if hasEmails && !user.IsConfirmed()` 조건(즉 `email_confirmed_at IS NULL`)일 때만** 미인증 이메일/비밀번호 identity를 제거(`RemoveUnconfirmedIdentities`)한다.
  - 현재 프로젝트처럼 **`mailer_autoconfirm: true`**이면, 제3자가 피해자의 Gmail 주소 + 임의 비밀번호로 가입하는 즉시 `email_confirmed_at`이 채워져 **`IsConfirmed() === true`**가 된다.
  - 이후 진짜 주인이 같은 Gmail로 "Google로 계속하기"를 누르면, Supabase는 이미 인증된 기존 사용자로 간주해 **제3자의 비밀번호를 지우지 않은 채 구글 계정을 자동 연결**해 버린다. 결과적으로 제3자가 비밀번호로 계속 로그인해 계정에 접근할 수 있다.
- **대안 비교 및 추천**:
  1. **대안 1 — `Confirm Email` 켜기 (`mailer_autoconfirm: false`) [권장]**
     - Pre-ATO를 **원천 차단**한다(미인증 비밀번호 계정은 진짜 주인이 구글 로그인하는 순간 자동 삭제됨).
     - 무료이고, **`LoginPage.tsx:136-139`에 이미 인증 메일 안내 UI가 구현돼 있다**(`"메일함에 가입 인증 링크를 보냈어..."`).
     - 이미 가입·인증된 기존 계정에는 영향이 없다.
     - 단점: Supabase 기본 SMTP 무료 한도는 **시간당 2통**이고 간혹 스팸함으로 들어갈 수 있다. 하지만 또갈래는 **2인 전용 앱**이라 신규 가입 자체가 2건뿐이어서 실질 부담이 작다.
  2. **대안 2 — `autoconfirm: true` 유지 (제한적 위험 감수)**
     - 이미 두 사람이 본인 이메일로 가입을 끝낸 상태라면 그 이메일은 선점이 불가능하므로, **실제 2인의 Pre-ATO 공격 창은 닫힌다**. 다만 추후 새 이메일로 가입하거나 앱 URL이 외부에 알려졌을 때 취약점이 남는다.
  - **최종 권고**: 사용자에게 이 사실을 투명하게 안내하고, **① 지금 바로 `Confirm Email`을 켜거나, ② 여자친구 초기 가입·연결 완료 직후 `Confirm Email`을 ON으로 전환**하는 안을 추천한다. (②는 초기 스팸함 마찰 0 + 향후 Pre-ATO 차단까지 모두 잡는 절충안.)

### 3-2. [실측 검증] `linkIdentity` + `implicit` flow + `detectSessionInUrl` 동작 및 함정
설치된 `dulkok/node_modules/@supabase/auth-js/dist/module/GoTrueClient.js`를 직접 확인한 결과:
1. **정상 연결 흐름 — 현재 `implicit` flow와 호환됨 (`GoTrueClient.js:3944-3984`)**:
   - `supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo } })`는 현재 세션 JWT로 `/user/identities/authorize`를 호출해 구글 OAuth URL을 받아 `window.location.assign`으로 이동한다.
   - 연결 성공 후 `redirectTo`로 `#access_token=...`과 함께 돌아오면 `_initialize()`(`L403-430`)가 세션을 갱신·저장하고 `window.location.hash = ''`로 정리한 뒤 `SIGNED_IN`을 발행한다.
   - **경로 주의**: `redirectTo`는 반드시 **`${appUrl()}profile`**(`src/lib/invite.ts`)로 만들어야 Vercel(`/profile`)과 GitHub Pages(`/ttogallae/profile`) 양쪽에서 모두 동작한다. (GitHub Pages는 `.github/workflows/deploy.yml:40`에서 `dist/index.html`을 `dist/404.html`로 직접 복사하므로 리다이렉트 없이 `#hash`가 보존된다.)
2. **치명적 함정 — 연결 실패 시 URL `#error`가 화면에 표시되지 않고 해시도 남음 (`GoTrueClient.js:403-418, 3257-3264`)**:
   - 이미 다른 계정에 연결된 구글 계정을 고르거나(`error_code=identity_already_exists`), 사용자가 구글 동의 화면에서 취소하면(`error=access_denied`):
     - 기존 로그인 세션은 `_emitInitialSession` 덕분에 유지되지만,
     - `GoTrueClient`가 **`window.location.hash`를 지우지 않고, `onAuthStateChange`로 에러도 전달하지 않는다**.
   - **필수 대응**: `ProfilePage` 마운트 시(또는 `AuthProvider` 초기 로드 시) `window.location.hash`와 `window.location.search`에서 `error` / `error_code` / `error_description`을 파싱해 한국어 알림 배너(`notice`)로 띄우고, `window.history.replaceState(window.history.state, '', window.location.pathname)`로 URL을 깨끗이 정리한다.
     - `identity_already_exists` → `"이 소셜 계정은 이미 다른 계정에 연결돼 있어"`
     - `access_denied` → `"소셜 계정 연결이 취소됐어"`
     - `manual_linking_disabled` → `"서버에 소셜 수동 연결 설정이 아직 꺼져 있어"`
     - `single_identity_not_deletable` → `"로그인 수단이 하나뿐이라 연결을 끊을 수 없어"`

### 3-3. [실측 제약] 소셜 가입자의 `updateUser({ password })` — 이번 범위에서 보류 추천
- Supabase Auth에서는 OAuth(구글)로 처음 가입한 사용자가 `supabase.auth.updateUser({ password })`를 호출하면 이메일+비밀번호 로그인이 가능해지지만, **`auth.identities` 테이블에 `'email'` 행이 자동으로 추가되지 않는 알려진 제약**이 있다.
- 이로 인해 두 가지 UX 혼선이 생긴다:
  1. `getUserIdentities()`에 `'email'`이 안 나타나므로 UI가 "비밀번호가 이미 있는지 없는지" 판별할 수 없다.
  2. `identities.length`가 여전히 `1`이라 구글 연결 해제(`unlinkIdentity`)가 계속 실패한다.
- 사용자가 요청한 핵심은 **"일반 회원가입 후 추후 SNS 소셜 로그인 연동"**(이메일 가입 → 구글/카카오 연결 → 해제 가능)이므로:
  - **추천**: 이번에는 **`getUserIdentities` + `linkIdentity` + `unlinkIdentity`에 집중**해 완성도를 높이고, 소셜 가입자의 비밀번호 추가는 **보류**한다. (만약 꼭 넣어야 한다면 `"이메일 로그인 비밀번호 설정 / 변경"`으로 표기하고 `"소셜로 가입한 계정은 소셜 연결을 해제할 수 없어"` 안내를 반드시 명시한다.)

### 3-4. 무한 로딩 수정(OAuth 버튼 해제) 재사용 여부
- **반드시 적용해야 함**. `ProfilePage`의 `[구글 연결]` 버튼도 외부 OAuth 페이지로 떠났다가 뒤로가기 / iOS 홈 화면 앱 창 닫기로 돌아올 수 있다.
- `LoginPage.tsx:36-75`의 `oauthStartedAt` 1초 가드 + `pageshow`/`visibilitychange`/`focus` 해제 로직을 **`dulkok/src/hooks/useOAuthRelease.ts`** 같은 작은 공용 훅으로 분리해 `LoginPage`와 `ProfilePage`가 함께 쓰는 구조를 추천한다.

### 3-5. `ProfilePage` "로그인 연결" 카드 UI 설계
- `fetchEnabledOAuthProviders()`(React Query `['oauthProviders']` 캐시 공유) + `supabase.auth.getUserIdentities()`(React Query 또는 로컬 state)로 현재 연결 상태 표시:
  - **이메일**: `identities.some(i => i.provider === 'email')`이면 `연결됨 ✓ (${email})`
  - **Google** (켜져 있을 때만, 또는 이미 연결돼 있을 때):
    - 미연결: `[연결하기]` → `linkIdentity({ provider: 'google', options: { redirectTo: `${appUrl()}profile` } })`
    - 연결됨: 연결된 구글 이메일(`identity.identity_data?.email`) 표시 + `[연결 해제]` (`identities.length <= 1`이면 비활성화 + `"마지막 로그인 수단은 끊을 수 없어"` 툴팁/안내)
  - **카카오**: `providers.includes('kakao')`이거나 이미 연결된 경우에만 동일하게 표시.
- 해제 시: `window.confirm` 확인 → `unlinkIdentity(identity)` → 성공 후 `getUserIdentities()` 재조회 + `supabase.auth.refreshSession()`으로 최신 세션 반영.
- `errorMessage()`(`lib/supabase.ts:92-102`)에 `Manual linking is disabled`, `Identity is already linked`, `at least 2 identities` 한국어 매핑 추가.

### 3-6. 영향받는 파일 (C)
- 신규: `dulkok/src/hooks/useOAuthRelease.ts`
- 수정: `dulkok/src/lib/supabase.ts` (연결/해제 오류 메시지 매핑), `dulkok/src/pages/LoginPage.tsx` (공용 훅 재사용), `dulkok/src/pages/ProfilePage.tsx` ("로그인 연결" 카드 + URL `#error` 복귀 처리 + `TopBar` 제목 `"정보"` 통일)
- 대시보드 설정 (Claude GUI 작업): Supabase `Authentication → Settings`에서 **"Enable Manual Linking"** ON (+ 사용자 승인 시 `Confirm Email` ON 여부 결정)

---

## 4. D. "회원 정보는 어디서 관리돼?" 답변 보충

클로드 초안에 `dulkok/supabase/schema.sql` 실측 기준 **3가지 사실**을 보충하면 사용자에게 가장 정확한 설명이 된다.

1. **계정 삭제 시 `cascade` vs `set null` 실제 범위 (`schema.sql:10-147`)**:
   - Supabase `Authentication → Users`에서 사용자를 삭제하면 **자동 삭제(`on delete cascade`)**: `profiles`, `couple_members`, 그 사람이 쓴 `reviews`, `push_subscriptions`, `join_attempts`.
   - **짝꿍 보호를 위해 유지(`on delete set null`)**: `couples.created_by`, `visits.created_by`, `shared_places.created_by` — 한 사람이 탈퇴해도 짝꿍의 기록장과 데이트 기록·공유함은 사라지지 않는다(`privacy.html:84`와 일치).
   - **주의 (Storage 파일)**: 두 사람 모두 탈퇴해 기록장까지 완전히 지울 때는 DB `photos` 행만 지워지므로, **Supabase Storage → `photos` 버킷의 `{couple_id}/` 폴더도 직접 삭제**해야 사진 파일까지 완전히 정리된다.
2. **소셜 로그인 연결 내역 확인 위치**:
   - `Authentication → Users`에서 해당 사용자를 클릭하면 연결된 공급자(Email / Google / Kakao) 목록이 보인다(내부 `auth.identities` 테이블).
3. **보안·접근 제어 요약**:
   - 비밀번호는 단방향 해시(`bcrypt`)라 관리자도 원문을 볼 수 없으며, 모든 앱 데이터는 RLS(`my_couple_id()`)로 같은 기록장에 연결된 2명만 읽고 쓸 수 있다.

---

## 5. 전체 작업 순서 추천 (로그인 A·B·C vs 1차 재미 기능 배치)

**추천 순서: ① 로그인 편의·소셜 연동(A·B·C) 먼저 → ② 재미 기능 1차 배치(시크릿 후기 → 싱크로율 → 룰렛) → ③ (추후) 지도 가고 싶은 곳 핀**

### 이유
1. **사용자 직접 요청 우선**: 재미 기능 3종은 우리가 먼저 제안한 후보이고, 로그인 유지·아이디 저장·소셜 연동은 사용자가 방금 직접 요청한 기능이다.
2. **온보딩·실사용 타이밍**: 지금 여자친구와 실제 계정을 만들고 연결하는 시점이라 로그인 옵션·소셜 연동·`Confirm Email` 정책을 먼저 정리해야 이후 사용과 테스트가 안전하고 매끄럽다.
3. **작은 범위 & 충돌 방지**: A·B·C는 인증 파일(`authStorage.ts`, `supabase.ts`, `LoginPage.tsx`, `ProfilePage.tsx`)에 집중되어 있어 빠르게 완료·교차검증·배포할 수 있고, `ProfilePage.tsx`에 "로그인 연결" 카드를 먼저 자리 잡아 두면 다음 배치에서 싱크로율·시크릿 토글을 얹을 때 충돌이 없다.
