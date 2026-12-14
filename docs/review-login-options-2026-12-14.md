# 교차 검증 리포트: 로그인 유지 · 이메일 저장 · 소셜 계정 연결 (2026-12-14)

- **검토 대상**: `dulkok/src/lib/authStorage.ts`, `dulkok/src/hooks/useOAuthRelease.ts`, `dulkok/src/lib/supabase.ts`, `dulkok/src/pages/LoginPage.tsx`, `dulkok/src/pages/ProfilePage.tsx` (작업 트리 미커밋 변경분)
- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **종합 판정**: **조건부 통과 (수정 권장 Medium 1건 · 선택 보완 Low/Nit 3건)**
  - 회의안(`docs/meeting-login-options-2026-12-14.md`)의 핵심 요구사항과 `e3ce7a2` 무한 로딩 수정이 매우 깔끔하게 구현됐다.
  - 다만 `remember = false` (`sessionStorage` 모드)에서 **두 탭이 동시에 열려 있을 때 `BroadcastChannel`로 인해 빈 탭이 `/onboarding`으로 잘못 튕기는 경로(Medium 1건)**가 확인되어 3줄 가드 추가를 권장한다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/lib/authStorage.ts` | **수정 필요 (Medium 연계)** | 기본 구현은 훌륭함. 멀티탭 `BroadcastChannel` 가드용 헬퍼(`hasSessionInActiveStorage`) 1개 추가 권장. |
| `dulkok/src/hooks/useOAuthRelease.ts` | **통과** | `pageshow(persisted)`·`visibilitychange(visible)`·`focus`·1초 가드·최신 콜백 `ref` 동기화 모두 깔끔함. |
| `dulkok/src/lib/supabase.ts` | **통과** | `auth.storage: authStorage` 주입 및 연결 오류 3종 한국어 매핑 정확함. |
| `dulkok/src/pages/LoginPage.tsx` | **통과 (Nit 1건)** | 체크박스 UX, `setRememberEnabled` 시점, `e3ce7a2` 이메일/OAuth 해제 동작 모두 정상. `L125`에 `!stale()` 가드 권장(선택). |
| `dulkok/src/pages/ProfilePage.tsx` | **통과 (Low 2건)** | `LoginLinkSetting` 훅 순서·`TopBar` "정보" 통일·`readLinkError` 모두 정상. `error_description` 폴백 및 `identitiesQuery` `staleTime: 0` 권장(선택). |

---

## 2. 요청한 7개 중점 항목별 검증 결과

### 1) `setRememberEnabled(false)`를 로그인 요청 직전에 호출 — 실패 시 플래그 `'0'` 잔류
- **판정: 통과**
- **근거**:
  - `LoginPage.tsx:22`가 `useState(isRememberEnabled)`로 초기값을 읽어 오므로, 로그인 실패나 OAuth 취소 후 `'0'`이 남아도 현재 화면의 체크박스(`false`) 및 다음 방문 시 체크박스(`false`)와 완전히 일치한다. UI와 실제 저장소 정책이 어긋나는 경로가 없다.
  - 이미 로그인된 사용자는 `LoginPage.tsx:74-78`에서 리다이렉트되므로 활성 세션을 지울 위험도 없다.

### 2) OAuth(`implicit`) 복귀 직후 `_initialize` → `_saveSession` → `authStorage.setItem`
- **판정: 통과**
- **근거 (`GoTrueClient.js` 실측)**:
  - `signInSocial`(`LoginPage.tsx:83`)이 이동 직전 `localStorage['ttogallae.remember'] = '0'`을 동기 저장한다.
  - OAuth 복귀(전체 페이지 로드) 시 `createClient` 생성자 → `_initialize()`(`GoTrueClient.js:403-421`) → `_getSessionFromURL()` → `_saveSession(session)` → `authStorage.setItem(key, value)` 순서로 실행된다.
  - `authStorage.setItem`이 `isRememberEnabled()`로 `localStorage`의 `'0'`을 읽어 `sessionStorage`에 저장하고 `localStorage`의 동일 키를 삭제하므로 의도한 저장소로 정확히 들어간다.

### 3) `linkIdentity` 복귀(`#access_token` / `#error`) 경로 — `AppLayout`·`gate`·GitHub Pages·Vercel
- **판정: 통과**
- **근거**:
  - **Vercel (`vercel.json:6`)**: `/(.*) -> /index.html` rewrite이므로 `/profile#...` 주소와 해시가 그대로 유지된다.
  - **GitHub Pages (`.github/workflows/deploy.yml:40`)**: `dist/index.html`을 `dist/404.html`로 복사하므로 `/ttogallae/profile#...` 접속 시 리다이렉트 없이 SPA가 부팅되며 `#hash`가 보존된다.
  - **`AppLayout` / `useGate`**: 초기화 중(`session === undefined` 또는 `!me`) `gate === 'loading'`이며 `AppLayout`은 `<LoadingNotice />`만 렌더링하고 `<Navigate>`를 호출하지 않는다(`AppLayout.tsx:20-25`). 이후 `gate === 'ready'`가 되면 같은 URL(`/profile`)에서 `<ProfilePage />`가 마운트된다.
  - **성공 시**: `GoTrueClient._getSessionFromURL()`(`L3334`)이 `#access_token`을 소비·저장 후 `window.location.hash = ''`로 지우고 `SIGNED_IN`을 발행한다. 전체 페이지 로드이므로 `['identities', userId]`가 서버에서 새로 조회된다.
  - **실패 시**: `GoTrueClient._initialize()`(`L405-417`)가 해시를 지우지 않고 종료하지만, `onAuthStateChange`의 `_emitInitialSession()`(`L3722-3730`)이 저장소의 기존 세션을 복원해 로그인 상태를 유지한 채 `ProfilePage`까지 도달한다.

### 4) `readLinkError`의 `useState` 초기값 + `useEffect` `replaceState` (StrictMode · 스켈레톤)
- **판정: 통과 (Low 선택 보완 1건)**
- **근거**:
  - **StrictMode**: 1·2차 렌더 시점에는 아직 `useEffect` 전이므로 `readLinkError()`가 동일하게 알림 객체를 반환한다. 1차 effect가 `replaceState`로 해시/쿼리를 정리한 뒤 2차 effect가 다시 돌면 `readLinkError()`가 `null`이라 no-op이며, React가 `notice` state를 그대로 보존한다.
  - **스켈레톤 우선 렌더 (`ProfilePage.tsx:161-172`)**: `couple`/`visits` 로딩 중 스켈레톤을 반환하더라도 `ProfilePage` 컴포넌트 인스턴스는 언마운트되지 않으므로, 데이터 로딩이 끝나 본문이 그려질 때 `notice` 배너(`L217-236`)가 정상 표시된다.
- **선택 보완 (Low) — `error_description` 폴백**:
  - Supabase가 간혹 `error_code` 없이 `error=server_error&error_description=Identity+is+already+linked+to+another+user`만 보낼 경우 현재 `readLinkError()`(`L37-54`)는 일반 문구로 떨어진다. `desc`를 읽어 `errorMessage({ message: desc })`를 마지막 폴백으로 쓰면 정확도가 올라간다:
  ```ts
  const desc = hash.get('error_description') ?? query.get('error_description')
  // ... 기존 code/err 분기 뒤:
  : desc ? errorMessage({ message: desc }) : '소셜 계정을 연결하지 못했어. 다시 해줘'
  ```

### 5) `LoginLinkSetting` 훅 순서 & `['identities', userId]` 캐시 갱신
- **판정: 통과 (Low 선택 보완 2건)**
- **근거**:
  - `ProfilePage.tsx:681-704`: `useQueryClient`, `useState` ×2, `useOAuthRelease`, `useQuery` ×2가 모두 `if (isDemo || !userId) return null`(`L704`)보다 위에 있어 Rules of Hooks를 완벽히 지킨다.
  - `linkIdentity`는 외부 전체 이동 후 복귀하므로 새 `QueryClient`에서 `getUserIdentities()`가 새로 호출된다. `unlinkIdentity` 성공 후에도 `refreshSession()` + `qc.invalidateQueries({ queryKey: ['identities', userId] })`로 즉시 갱신된다.
- **선택 보완 (Low)**:
  1. `identitiesQuery`(`L693-701`)에 `staleTime: 0`을 두면(기본 `queryClient.ts:5`는 30초), 다른 탭에서 소셜을 연결한 직후 돌아와 창 포커스(`refetchOnWindowFocus: true`)될 때도 30초를 기다리지 않고 즉시 최신 연결 상태를 반영한다.
  2. `ProfilePage.tsx:783-785`: 이메일 행에서 `identity_data?.email`이 비어 있을 때 `' · 연결됨'`처럼 앞쪽 구분점이 남지 않게 소셜 행(`L806`)과 같은 조건식으로 맞추면 깔끔하다.

### 6) `useOAuthRelease` 분리 후 `e3ce7a2` 무한 로딩 수정 동작 유지 여부
- **판정: 통과**
- **근거**:
  - `pageshow (e.persisted)`: `LoginPage.tsx:52-54`가 `releaseEmail()`을, `useOAuthRelease.ts:19-21`이 `setOauthBusy(null)`을 각각 호출해 bfcache 복원 시 이메일·OAuth 버튼이 둘 다 즉시 풀린다.
  - `visibilitychange`: `LoginPage.tsx:55-65`의 3초 이상 이탈 시 `releaseEmail` + `reqSeq` stale 무효화 규칙이 그대로 유지되며, `useOAuthRelease.ts:22-24`의 visible + 1초 가드 해제도 동일하다.
  - `focus`: `useOAuthRelease.ts:27`에서 1초 가드 후 OAuth 버튼만 해제(이메일 버튼은 건드리지 않음)하는 것도 기존 `e3ce7a2`와 100% 동일하다.
- **Nit (선택)**: `LoginPage.tsx:125`의 `setSavedEmail(saveEmail ? email.trim() : null)` 앞에 `if (!stale())`를 붙이면, 3초 이탈로 버튼이 풀린 뒤 사용자가 `이메일 저장` 체크를 해제했는데 뒤늦게 옛 로그인 요청이 성공해 이메일을 다시 저장하는 미세 경합도 막을 수 있다.

### 7) 기존 기능 회귀 위험 (로그아웃·푸시 정리·멀티탭)
- **판정: 수정 필요 (Medium 1건)**
- **통과 부분**:
  - `signOut()`(`hooks/auth.tsx:47-58`): `getSession()`으로 현재 저장소 세션을 읽어 푸시 구독을 정리한 뒤 `signOut()`/`signOut({ scope: 'local' })`이 `authStorage.removeItem`을 호출해 `localStorage`·`sessionStorage` 양쪽 키를 모두 지운다. 회귀 없음.
  - 다른 화면(홈·지도·캘린더·모아보기·공유함) 영향 없음.
- **수정 필요 (Medium) — `remember = false` 멀티탭 `BroadcastChannel` → `/onboarding` 오동작**:
  - **재현 경로**:
    1. 같은 브라우저에서 Tab 1, Tab 2를 둘 다 `/login`으로 열어 둔다.
    2. Tab 1에서 **로그인 유지 OFF**(`sessionStorage`)로 로그인한다.
    3. `GoTrueClient.js:267-288`이 `BroadcastChannel(storageKey)`로 `SIGNED_IN` 이벤트와 `session` 객체를 Tab 2에 전달한다.
    4. Tab 2의 `AuthProvider`(`hooks/auth.tsx:27-33`)가 `setSession(s)`를 호출해 로그인 상태로 전환하지만, **Tab 2의 `sessionStorage`는 비어 있다**.
    5. Tab 2의 `useMeQuery`가 `profiles`를 조회할 때 `supabase.auth.getSession()`이 Tab 2의 빈 `sessionStorage`에서 `null`을 읽어 **`anon` 권한으로 요청** → RLS가 0행을 반환 → `useGate()`가 `!me.profile`로 판단해 **이미 프로필이 있는 사용자를 `/onboarding`으로 잘못 보낸다**.
  - **제안 코드** (`authStorage.ts` + `hooks/auth.tsx`):
    ```ts
    // dulkok/src/lib/authStorage.ts 에 추가
    /** 현재 활성 저장소에 Supabase 세션 토큰이 실제로 들어 있는지 */
    export function hasSessionInActiveStorage(): boolean {
      const s = isRememberEnabled() ? local() : session()
      if (!s) return false
      try {
        for (let i = 0; i < s.length; i++) {
          const k = s.key(i)
          if (k?.startsWith('sb-') && k.endsWith('-auth-token')) return true
        }
      } catch {
        /* 무시 */
      }
      return false
    }
    ```
    ```ts
    // dulkok/src/hooks/auth.tsx 의 onAuthStateChange 콜백 맨 앞에 추가
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      // 로그인 유지 OFF(sessionStorage)에서 다른 탭의 BroadcastChannel SIGNED_IN 이 넘어오면
      // 이 탭의 sessionStorage 에는 토큰이 없어 API 가 anon 으로 실패하므로 무시한다
      if (s && !isRememberEnabled() && !hasSessionInActiveStorage()) return
      if (initialized && s?.user.id !== lastUserId) queryClient.clear()
      initialized = true
      lastUserId = s?.user.id
      setSession(s)
    })
    ```
    *(참고: 로그인한 본인 탭에서는 `GoTrueClient`가 `_saveSession()` 완료 후에 `_notifyAllSubscribers('SIGNED_IN', ...)`를 호출하므로 `hasSessionInActiveStorage()`가 항상 `true`다.)*

---

## 3. `Confirm email` 결정에 대한 의견

- **판정: 동의 (현 상황에서 최선의 판단)**
- **이유**:
  - Supabase 기본 메일(Custom SMTP OFF)이 조직 팀원 주소로만 발송되는 제약 아래에서는, 지금 `Confirm email`을 켜는 순간 짝꿍의 이메일 가입 자체가 불가능해진다.
  - 두 사람이 각자 본인 이메일로 가입을 마치면 해당 이메일 주소는 `auth.users`에 등록되어 제3자 선점(Pre-ATO)이 불가능하므로, 비공개 2인 앱에서 실질 위험이 매우 낮아진다.
- **추후 무료 대안 (사용자 보고 시 참고용)**:
  1. **Brevo 무료 플랜(일 300통)** 또는 **사용자 본인 Gmail 앱 비밀번호 SMTP(`smtp.gmail.com:465`)**: 자체 도메인 없이도 무료 SMTP 연동이 가능하지만, 사용자 개인 계정/앱 비밀번호 발급이 필요하므로 사용자가 원할 때 선택해 붙이면 된다.
  2. *(참고)* Resend 무료 플랜은 자체 도메인 DNS 인증이 없으면 본인 이메일로만 발송 가능해 커플 2인 앱에는 부적합하다.
  3. 당장은 **Confirm email OFF 유지 + 두 사람 가입 후 안내**하고, 추후 원하면 무료 SMTP를 붙여 켜는 Claude의 제안이 가장 현실적이고 안전하다.

---

## 4. 재검증 (2차)

- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일), `npm run build` (0)
- **최종 종합 판정**: **통과 (PASS — 4건 모두 반영 확인, 차단 이슈 없음)**

| # | 항목 | 판정 | 확인 내용 |
|---|---|---|---|
| 1 | **Medium — 멀티탭 `BroadcastChannel` 가드** (`authStorage.ts:91-103`, `hooks/auth.tsx:31`) | **통과** | `GoTrueClient.js` 전수 대조 결과, 모든 로컬 로그인·갱신 경로(`signInWithPassword` `L781`, `signUp` `L540`, OAuth `_initialize` `L421`, `TOKEN_REFRESHED` `_commitRefresh`)에서 `_saveSession()`이 `_notifyAllSubscribers()`보다 **항상 먼저** 완료되므로 본인 탭에서는 `hasSessionInActiveStorage()`가 항상 `true`로 정상 통과한다. `SIGNED_OUT`(`s === null`)과 빈 탭의 `INITIAL_SESSION`(`s === null`)은 `s && ...` 조건에 걸리지 않아 항상 `setSession(null)`이 호출되므로, 무시된 탭이 로딩(`session === undefined`)에 갇히는 경로도 없다. |
| 2 | **Low — `readLinkError` `error_description` 폴백** (`ProfilePage.tsx:42, 53-55`) | **통과** | `hash`/`query` 양쪽에서 `error_description`을 읽어 `code`/`err` 미매칭 시 `errorMessage({ message: desc })`로 한국어 변환한다. |
| 3 | **Low — `identitiesQuery` `staleTime: 0` 및 이메일 행 구분점** (`ProfilePage.tsx:704, 788`) | **통과** | `staleTime: 0` 반영 및 이메일 존재 시에만 `' · '`를 출력하도록 `L806`과 통일됐다. |
| 4 | **Nit — `LoginPage` `setSavedEmail` `!stale()` 가드** (`LoginPage.tsx:125`) | **통과** | 3초 이탈 해제 뒤 늦게 도착한 응답이 변경된 체크 상태를 덮어쓰지 않도록 `if (!stale())`로 보호됐다. |

