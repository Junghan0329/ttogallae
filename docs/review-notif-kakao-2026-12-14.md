# 교차 검증 리포트: 알림 스위치 + 카카오 연결 칸 (2026-12-14)

- **검토 대상**: `dulkok/src/lib/notifications.ts`, `dulkok/src/pages/ProfilePage.tsx` (+ 연관 동작 확인: `dulkok/public/sw.js`, `dulkok/supabase/functions/send-push/index.ts`, `dulkok/src/lib/supabase.ts`)
- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **종합 판정**: **통과 (PASS — 차단·중간 이슈 없음, 권장 보완 Low 2건 · Nit 2건)**
  - `ToggleSwitch` 공용화, `ttogallae.deviceNotify` 기본 ON(기존 사용자 무중단 호환), `turnOffDeviceNotifications`의 Push 구독 해제+DB 삭제, 로그아웃(`signOut`)과 스위치 플래그의 깔끔한 분리, 카카오/구글 항상 노출 및 `준비 중` 상태 표현 모두 안정적이다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/lib/notifications.ts` | **통과** | `isDeviceNotifyOn()` 기본 ON, `enabled = granted && isDeviceNotifyOn()`, `turnOffDeviceNotifications`가 플래그 OFF + `disableDeviceNotifications`(구독 해제·DB 삭제), `showLocalNotification` 플래그 가드 모두 정확함. |
| `dulkok/src/pages/ProfilePage.tsx` | **통과 (Low 1건 · Nit 2건)** | `ToggleSwitch` 재사용(`SecretReviewSetting` 포함), `NotificationSetting` 상태 분기 및 `[🔔 잠금화면 Push 다시 연결]` 복구 경로, `LoginLinkSetting` 카카오/구글 상시 표시 모두 깔끔함. OS 설정에서 권한을 다시 허용한 뒤 복귀 시 상태 재조회(Low 1건) 권장. |
| *(참고)* `dulkok/src/lib/supabase.ts` | **Low 보완 1건** | 카카오에서 이메일 동의 미제공 시 Supabase가 돌려주는 `Error getting user email from external provider` 한국어 매핑 추가 권장. |

---

## 2. 알림 스위치 중점 확인

### ① 스위치 OFF 뒤 원격 `push` 이벤트(`sw.js` / `send-push`) 도달 가능 경로
- **판정: 통과 (설계 일치)**
- **확인 내용**:
  - `sw.js`는 서비스 워커 컨텍스트라 `window.localStorage`를 읽을 수 없으며, `send-push/index.ts:70-74`도 `push_subscriptions` 테이블 기준으로만 발송한다.
  - 대신 `turnOffDeviceNotifications(userId)`(`notifications.ts:184-187`)가 `sub.unsubscribe()`(브라우저 푸시 엔드포인트 즉시 무효화)와 `push_subscriptions` 해당 `endpoint` 삭제를 함께 수행한다.
  - 따라서 정상 상태에서 스위치를 끄면 이 기기로 원격 푸시가 더 이상 오지 않는다.
  - 만약 오프라인 상태에서 꺼서 DB 행 삭제가 실패하더라도, 브라우저 쪽 `sub.unsubscribe()`가 성공했으므로 FCM/APNs가 `404`/`410`을 반환하고 `send-push/index.ts:100-101`이 다음 발송 시 DB 행을 자동 정리한다.
  - 같은 계정의 **다른 기기**(예: PC 크롬)에 등록된 별도 `endpoint`는 유지되므로 **"이 기기 알림"**이라는 카드 제목·범위와 정확히 일치한다.

### ② 권한 `'denied'` → OS/브라우저 설정에서 허용 후 앱 복귀 시 갱신
- **판정: 권장 보완 (Low 1건)**
- 현재 `NotificationSetting`(`ProfilePage.tsx:632-634`)은 마운트 시 1회만 `getDeviceNotificationStatus()`를 호출한다.
- 사용자가 `"브라우저에서 알림이 차단돼 있어..."` 안내를 보고 OS/브라우저 설정에서 알림을 허용한 뒤 앱으로 돌아와도, `ProfilePage`가 언마운트되지 않아 스위치 비활성·차단 문구가 그대로 남는다(다른 탭 이동·새로고침 전까지).
- **제안 코드 (`ProfilePage.tsx:632-634`)**:
  ```tsx
  useEffect(() => {
    const refresh = () => void getDeviceNotificationStatus().then(setStatus)
    refresh()
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  ```

### ③ iOS 홈 화면 앱(PWA) 동작
- **판정: 통과**
- 일반 iOS Safari 탭: `'Notification' in window === false` → `supported: false` → `"아이폰은 사파리에서 '홈 화면에 추가'한 앱에서 켤 수 있어"` 안내 + 스위치 비활성(`L679, L692`).
- iOS 16.4+ 홈 화면 PWA: `ToggleSwitch` `onClick` → `turnOn()` → `enableDeviceNotifications()` → `Notification.requestPermission()` 사이에 선행 `await`가 없어 **iOS 사용자 제스처(user activation) 요건을 완벽히 충족**한다.

---

## 3. 카카오 연결 칸 중점 확인

### ① 카카오 이메일이 기존 계정과 다를 때 / 같을 때
- **판정: 통과**
- `supabase.auth.linkIdentity({ provider: 'kakao', options: { redirectTo: `${appUrl()}profile` } })`는 **수동 연결(Manual Linking)**이므로 현재 로그인된 `auth.uid()`에 카카오 identity를 직접 붙인다. 따라서 카카오 이메일이 기존 또갈래 이메일과 **달라도 정상 연결**되며, 같아도 동일하게 연결된다.
- 단, 해당 카카오 계정이 **이미 다른 Supabase 계정**에 붙어 있으면 `error_code=identity_already_exists`로 돌아오고, `ProfilePage.readLinkError()`(`L45-46`)가 `"이 소셜 계정은 이미 다른 계정에 연결돼 있어"`로 정확히 안내한다.

### ② 카카오가 이메일을 안 주는 계정일 때 실패 경로 & 안내 문구
- **판정: 권장 보완 (Low 1건)**
- **비즈 앱 전환 전**: 현재 Supabase 카카오가 OFF라 버튼이 `준비 중`(비활성)이므로 `KOE205` 오류가 발생할 경로가 차단돼 있다.
- **비즈 앱 전환 후**: 카카오 개발자 콘솔에서 `account_email`을 **필수 동의**로 설정하면 이메일 누락을 사전에 막을 수 있다. 만약 **선택 동의**로 두어 사용자가 이메일 제공을 체크 해제하거나 계정에 이메일이 없으면, Supabase(기본 `Allow users without an email` OFF)가 `/profile#error=server_error&error_description=Error+getting+user+email+from+external+provider`로 돌려보낸다.
- 현재 `lib/supabase.ts`의 `errorMessage()`에 이 문구 매핑이 없어 영문 원문이 그대로 노출된다. 아래 1줄을 추가해 두면 카카오 오픈 시점에도 자연스러운 한국어 안내가 나온다:
  ```ts
  // dulkok/src/lib/supabase.ts errorMessage() 내부
  if (/getting user email|email.*external provider/i.test(msg))
    return '카카오에서 이메일 정보를 받지 못했어. 동의 화면에서 이메일 제공을 허용해줘'
  ```

### ③ 연결 후 `identity_data`에 이메일이 없을 때 UI 표시
- **판정: 통과**
- `ProfilePage.tsx:834, 848-849`: `${email ? `${email} · ` : ''}연결됨`으로 처리되어 이메일이 없어도 앞쪽 구분점(`·`) 없이 `"연결됨"`만 깔끔하게 표시된다.

### ④ 기타 경미한 선택 보완 (Nit 2건)
1. **`ProfilePage.tsx:869` (`준비 중` 버튼 스타일)**: 현재 비활성 `준비 중` 버튼도 `bg-primary text-white shadow-pop`(opacity-50)로 보여 활성 버튼과 톤이 겹친다. `providers.includes(p)`가 거짓이면 `border border-line bg-paper text-ink-muted`로 구분하면 "준비 중" 상태가 한눈에 더 명확하다.
2. **`ProfilePage.tsx:728` (`providers` 초기 로딩 깜빡임)**: `oauthProviders` 쿼리가 로딩(`isPending`) 중인 짧은 순간 `providers = []`라 Google 칸도 잠시 `"준비 중"`으로 보일 수 있다. `providersQuery.isPending`일 때는 `"확인 중…"`으로 두면 깜빡임이 사라진다.
