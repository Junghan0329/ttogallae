# Antigravity 재검증 및 다음 작업 회의 의견 (2026-12-14)

- 대상 커밋: `61365f3` (`main`, 배포 완료)
- 확인 명령: `cd dulkok && npm run build && npx oxlint src` → **빌드 통과** (`dist/assets/index-*.js` 809.59 kB), **린트 에러 0 / 경고 12** (모두 기존 경고, 신규 경고 0)

---

## 1. 재검증 판정: **조건부 통과**

전반적으로 교차 검토 16건과 nit가 아주 깔끔하게 반영되었고, `schema.sql`의 컬럼 단위 `UPDATE` 권한 및 `sharedPlaceRepository` 호환성, `LoginPage` 훅 순서, `index.css` 모달 스크롤 잠금 복구, `send-push`의 원자적 `push_sent_at` 선점은 모두 정상이다. 다만 **`NaverPlaceImport`에서 이번 수정으로 새로 생긴 UI/타이머 버그 1건(Medium)**과 작은 방어 이슈 2건(Low)을 발견했다.

### 발견 이슈

#### 1. [Medium] `NaverPlaceImport` — 지오코딩 중 미리보기 카드가 통째로 숨겨지고, 텍스트를 비워도 대기 중이던 타이머가 취소되지 않음
- **위치**: `dulkok/src/components/NaverPlaceImport.tsx:61-95, 116, 210, 233-237`
- **문제 A (로딩 UI가 도달 불가)**: `canApply = !geocoding && Boolean(parsed && ...)`로 바꾸면서 미리보기 카드 렌더 조건도 `{canApply && parsed && (...)}`로 묶여 있다. 그 결과 `geocoding === true`인 동안(300ms 디바운스 + API 응답 대기) 카드 자체가 숨겨져서 내부의 `"지도 핀 좌표 찾는 중…"` 스피너(233-237행)가 절대 보이지 않고, 하단 버튼만 이유 표시 없이 비활성화됐다가 카드가 뒤늦게 튀어나온다.
- **문제 B (빈 텍스트 조기 return 시 타이머 미취소)**: 주소를 붙여넣은 직후 300ms 안에 입력창을 전부 비우면 `if (!text.trim()) { ... return }`이 `++geocodeSeqRef.current`와 `clearTimeout(geocodeTimerRef.current)`·`setGeocoding(false)`보다 앞에서 return한다. 300ms 뒤 이전 주소의 `geocodeAddress`가 실행돼 빈 상태에 예전 좌표가 세팅되고, 그전까지 `geocoding`이 `true`로 남는다.
- **제안 수정**:
  1. 미리보기용 `hasParsed = Boolean(parsed && (parsed.placeName || parsed.mapUrl || parsed.reservationUrl))`와 제출 버튼용 `canApply = !geocoding && hasParsed`를 분리하고, 버튼 라벨도 `geocoding ? '좌표 찾는 중…' : '💗 이 장소로 채우기'`로 표시.
  2. `processText` 맨 앞에서 무조건 `const seq = ++geocodeSeqRef.current; window.clearTimeout(geocodeTimerRef.current)`를 실행하고, `!text.trim()` 분기에서 `setGeocoding(false)` 호출. 언마운트 cleanup에서도 `++geocodeSeqRef.current` 추가.

#### 2. [Low] `hooks/auth.tsx` `signOut()` — 오프라인/지연 네트워크에서 푸시 구독 삭제가 로그아웃을 지연시킬 수 있음
- **위치**: `dulkok/src/hooks/auth.tsx:46-54`, `dulkok/src/lib/notifications.ts:141-156`
- **문제**: `disableDeviceNotifications` 전체가 `try/catch`로 감싸져 있어 예외로 로그아웃이 실패하지는 않는다. 그러나 푸시가 구독된 상태에서 네트워크가 끊기거나 패킷이 매달리면(지하철·캡티브 포털 등) `await supabase.from('push_subscriptions').delete()`가 TCP 타임아웃까지 대기해 `signOut({ scope: 'local' })` 진입이 수십 초 지연될 수 있다. 또한 `await supabase.auth.getSession()`이 `try/catch` 밖에 있다.
- **제안 수정**: `getSession()` + `disableDeviceNotifications(userId)`를 `try/catch`와 2.5초 내외 타임아웃(`Promise.race`)으로 감싸 오프라인에서도 로그아웃이 즉시 완료되게 보장.

#### 3. [Low] `sharedText.ts` `isAddressLine` — 단축형 세종 주소 미인식
- **위치**: `dulkok/src/lib/sharedText.ts:26-33`
- **문제**: 서울·광역시·도·특별자치도(`서울특별시`, `강원특별자치도`, `제주특별자치도`, `전북특별자치도`, `세종특별자치시`)는 모두 정확히 잡히고, `서울숲 브런치카페`·`제주 흑돼지 본점`·`광주식당 2호점` 같은 가게 이름 오인도 잘 막혔다. 다만 구·군이 없는 세종시의 단축 주소(`세종 한누리대로 2130`, `세종 조치원읍 새내로 108`)는 `시|도|구|군` 토큰이 없어 `ADDRESS_ADMIN_RE`에서 false가 된다.
- **제안 수정**: `ADDRESS_ADMIN_RE`를 `/(?:^|\s)(?:세종|\S*(?:시|도|구|군))\s/`로 보완 (단축 세종 + 도로명/번지 숫자가 동시에 있을 때만 true이므로 `세종대왕 식당` 같은 가게 이름은 여전히 걸러짐).

#### 4. [Nit] 소소한 정리 3건
- `dulkok/supabase/functions/send-push/index.ts:55`: `push_sent_at` update의 `error`를 무시하고 있어 컬럼 미적용/DB 오류 시 500 대신 `200 { skipped: 'already-sent' }`로 숨겨짐 → `if (claimErr) throw claimErr` 권장.
- `dulkok/src/pages/LoginPage.tsx:22-26`: `useQuery(['oauthProviders'])`에 `enabled: gate === 'signedOut'`을 추가하면 이미 로그인 상태로 `/login` 진입 시 불필요한 `/auth/v1/settings` 요청을 생략할 수 있음.
- `dulkok/src/pages/ShareReceivePage.tsx:56`: React 19 StrictMode 개발 모드에서는 `useState` 초기화 함수도 2회 호출되어 `takePendingShare()`가 두 번째 호출에서 `null`을 반환할 수 있음(프로덕션 빌드는 무관). `peekPendingShare()` + `useEffect`에서 제거하면 개발 모드에서도 안전함.

### 7개 중점 체크포인트 확인 결과
1. **`schema.sql` + `sharedPlaceRepository`**: **통과**. `create`(default `auth.uid()`로 `created_by = auth.uid()` 통과, `converted_visit_id` null 통과), `update`(허용 컬럼 7개만 patch), `markSeen`(`seen_by_partner_at`), `markVisited`(`status`, `converted_visit_id`, `seen_by_partner_at`) 모두 컬럼 단위 `grant update` 및 RLS와 충돌 없음. `touch_updated_at` BEFORE UPDATE 트리거도 PostgreSQL 규칙상 컬럼 grant에 막히지 않음(`couples`와 동일 검증 패턴).
2. **`LoginPage` 훅 순서 & `fetchEnabledOAuthProviders`**: **통과**. 모든 훅(`useGate`, `useState`, `useQuery`)이 조건부 `return` 위에 위치. `/auth/v1/settings` 실패 시 빈 배열 폴백 안전.
3. **`hooks/auth.tsx` `signOut`**: **Low 1건(#2)** 외 예외 안전.
4. **`sharedText.ts` `isAddressLine`**: **Low 1건(#3)** 외 주요 시·도/특별자치도/도로명/지번 정확.
5. **`index.css` `body` 전용 `overflow-x: clip`**: **통과**. `html`이 `visible`로 돌아와 모달의 `document.body.style.overflow = 'hidden'`이 뷰포트로 정상 전파되고, `body { overflow-x: clip }` + `AppFrame`의 `overflow-x-clip` + `overscroll-behavior-x: none`으로 좌우 흔들림 차단과 `position: sticky` 모두 유지됨.
6. **`NaverPlaceImport` 디바운스·seq·버튼 잠금**: **Medium 1건(#1)** 수정 필요.
7. **`send-push` 원자적 `push_sent_at` 선점**: **통과** (`update ... is('push_sent_at', null).select('id')`로 동시 호출 시 1회 발송 보장, Nit 1건).

---

## 2. 회의 의견 (Claude 후보 A~J)

| 항목 | 의견 | 우선순위 | 예상 작업량 | 이유 |
|---|---|---|---|---|
| **A. 최신 `schema.sql` 실서버 반영 + 테스트 계정 8개 정리** | **찬성** | **P0 지금** | 소 (5분, 사용자 토큰 필요) | 지금 실서버가 `84f5384` 정책이라 커밋 `61365f3`의 보안 강화(`created_by` 위조 차단, 컬럼 grant, URL 스킴 CHECK, `push_sent_at`)가 실제로 켜지려면 가장 먼저 반영해야 함. 테스트 계정도 함께 정리해 두면 깔끔함. |
| **B. 카카오·구글 소셜 로그인 켜기** | **찬성 (카카오 우선)** | **P0~P1** | 소 (사용자 GUI 5~10분, 코드 수정 0) | `LoginPage`가 이미 켜진 공급자를 자동 감지하므로 콘솔 설정만 켜면 바로 활성화됨. 카카오는 이미 앱(`1692790`)이 있어 3분이면 켜지니 **카카오 먼저**, 구글은 사용자가 원할 때 이어서 켜는 것을 추천. |
| **C. 공유 파서 보완 (`밤 12시` 다음날 0시 + 인스타/블로그 비예약 분류)** | **찬성** | **P1 다음** | 소 (30분) | 인스타·블로그 맛집 링크를 공유했는데 "예약 링크 바로가기"로 뜨는 건 실사용에서 바로 어색함. 재검증 이슈(#1~#3)와 한 번에 묶어 고치면 효율적. |
| **D. 번들 809KB 라우트별 lazy 로딩** | **찬성** | **P1 다음** | 소 (30~45분) | 현재 단일 청크 809KB(gzip 233KB)에 모든 페이지가 들어가 있음. `React.lazy` + `Suspense`로 페이지 분할만 해도 모바일 첫 진입 속도가 눈에 띄게 빨라지고 Vite 500KB 경고도 해소됨. |
| **E. PC 버전 (`lg` 이상 레이아웃)** | **보류** | **P2 나중** | 대 (1~2일) | 원래 계획대로 커플 두 분이 모바일에서 실사용·안정화한 뒤 진행하는 게 맞음. 지금 들어가면 반응형 검증 범위가 크게 늘어남. |
| **F. 사진 확대 뷰어에서만 핀치 확대 허용** | **찬성 (사용자 확인 후)** | **P1 다음** | 극소 (5분) | 화면 고정 요청은 앱 UI 흔들림 방지 목적이므로, 사진을 크게 보려고 연 확대 뷰어에서는 핀치 줌을 허용하는 편이 자연스러움. 속성 1줄 추가로 끝남. |
| **G. 잠금화면 Web Push 실제로 켜기 (VAPID + `send-push` 배포)** | **보류** | **P2 나중** | 중 (1~2시간 + 토큰) | 사용자가 3순위(필요 시)로 둔 기능이고 iOS 홈 화면 추가·시크릿·Edge Function 배포·실기기 검증이 필요함. 1·2순위 알림을 먼저 써 본 뒤 요청 시 켜는 게 좋음. |
| **H. `sharedText` 파서 단위 테스트 (`vitest`) + 실제 공유 샘플** | **찬성** | **P1 다음** | 소 (30~45분) | `sharedText.ts`·`links.ts`·`mapApps.ts`처럼 정규식/날짜 경계 케이스가 많은 순수 함수는 테스트가 있으면 회귀를 바로 잡음(`vitest`가 Vite TS 설정을 그대로 써서 가장 깔끔). |
| **I. 린트 경고 12개 + `sw.js` 빈 fetch 핸들러 정리** | **찬성** | **P1 다음** | 소 (30~45분) | 기존 경고 12개를 0으로 낮춰 두면 앞으로 새로 생기는 경고를 즉시 잡아낼 수 있음. `sw.js` 빈 fetch 핸들러 제거로 Chrome 콘솔 경고도 깔끔해짐. |
| **J. iOS 홈 화면 PWA `.ics` 캘린더 알람 실기기 확인 + 대안** | **찬성** | **P1 다음** | 소 (확인 후 30분) | 2순위 핵심 기능인데 iOS standalone PWA에서 `a.download` `.ics`가 무시되는 사례가 흔함. 실기기 1회 확인 후 안 되면 Google Calendar 링크 생성 또는 새 탭 열기 대안을 붙이는 게 안전함. |

---

## 3. 안티그래비티 추가 제안

| 항목 | 제안 내용 | 우선순위 | 예상 작업량 | 이유 |
|---|---|---|---|---|
| **K. 재검증 핫픽스 묶음** | #1(`NaverPlaceImport` 로딩 카드/타이머), #2(`signOut` 2.5초 타임아웃), #3(단축 세종 주소), `send-push` `claimErr` 처리 | **P0 지금** | 극소 (15분) | #1은 사용자가 네이버 지도로 장소를 붙여넣을 때 바로 겪는 깜빡임/타이머 잔존 버그라 C와 함께 바로 정리 권장. |
| **L. JSON 백업에 `shared_places` 포함** | `backupRepository.exportAll`에 가기 전 공유함 목록도 같이 내보내기 | **P2 나중** | 극소 (20분) | 기록과 함께 모아둔 가고 싶은 곳 리스트도 백업 파일에 포함되면 데이터 완성도가 높아짐. |
| **M. 사진 다중 업로드 진행률 표시** | `VisitFormPage` 저장 시 `사진 올리는 중 (2/5)…` 진행 상태 표시 | **P2 나중** | 소 (30~45분) | 모바일 LTE에서 사진 3~5장을 한 번에 올릴 때 멈춘 것처럼 보이지 않아 실사용 체감 안정감이 크게 올라감. |
| **N. 아이폰용 iOS 단축어 공유 가이드** | `정보` 탭이나 공유함 팁에 아이폰 단축어로 네이버 지도 → 또갈래 `/share` 연결하는 선택 안내 추가 | **P2 나중** | 소 (30분) | 안드로이드는 `share_target`으로 바로 공유되지만 아이폰은 복붙이 필요함. 자주 쓰게 되면 단축어 하나로 안드로이드와 같은 1탭 경험 가능. |

---

## 4. 추천 진행 순서

1. **지금 바로 (P0 — 안정화 & 실서버 동기화, ~20분)**
   - **K (재검증 핫픽스)** + **C (파서 `밤 12시`·인스타/블로그 분류)**를 한 번에 코드 수정·배포
   - **A (최신 `schema.sql` 실서버 반영 + 테스트 계정 8개 정리)** — 사용자 승인/임시 토큰으로 적용
   - **B (카카오 로그인 먼저 켜기)** — 사용자가 콘솔에서 동의할 경우 바로 활성화 (구글은 선택)
2. **다음 라운드 (P1 — 체감 품질·신뢰성, ~2시간)**
   - **J (아이폰 실기기 `.ics` 확인 + 필요 시 대안)** + **F (사진 뷰어 핀치 줌, 사용자 확인 후)**
   - **D (라우트 lazy 로딩으로 번들 경량화)** + **H (`vitest` 파서/유틸 단위 테스트)** + **I (린트 경고 12개 & `sw.js` 정리)**
3. **실사용 후 (P2 — 확장)**
   - **E (PC 버전)** — 사용자 원래 계획대로 모바일 실사용 안정화 후 착수
   - **G (잠금화면 Web Push)** — 1·2순위 써 본 뒤 사용자가 원할 때 활성화
   - **L / M / N** — 실사용 피드백에 맞춰 선택 반영

---

## 2차 재검증 (`b5e694a` + Vercel 설정 `4a2acf4`)

- **판정: 통과** (push 및 GitHub Pages / Vercel 배포 진행 가능)
- **빌드·린트 검증**:
  - 기본 빌드(GitHub Pages): `npm run build` 통과 → `dist/index.html` 에셋 경로 `/ttogallae/icon.svg`, `/ttogallae/manifest.webmanifest`, `/ttogallae/assets/index-*.js` 정상 확인.
  - Vercel 빌드(`VERCEL=1 npm run build`): 통과 → `dist/index.html` 에셋 경로 `/icon.svg`, `/manifest.webmanifest`, `/assets/index-*.js` 정상 확인.
  - `npx oxlint src`: **에러 0 / 경고 12** (모두 기존 경고, 신규 경고 0).

### 항목별 확인 결과
1. **`NaverPlaceImport` (#1)**: **통과**. 미리보기(`hasParsed`)와 제출 버튼(`canApply = !geocoding && hasParsed`, 문구 `'지도 위치 찾는 중… 💭'`)이 깔끔하게 분리됐고, `processText` 최상단에서 `++geocodeSeqRef.current` + `clearTimeout` 실행 및 빈 칸 시 `setGeocoding(false)`, 언마운트 시 `seq` 증가 + 타이머 정리 모두 정확함.
2. **`signOut` (#2)**: **통과**. `getSession()`과 `disableDeviceNotifications(userId)`를 하나의 IIFE(`.catch(() => undefined)`)로 묶어 `Promise.race` 2.5초 상한을 걸어 오프라인·지연 네트워크에서도 로그아웃이 멈추지 않음.
3. **`isAddressLine` (#3)**: **통과**. `ADDRESS_ADMIN_RE`에 `세종` 추가로 단축 세종 주소(`세종 한누리대로 2130` 등) 인식되고, `세종대왕 식당`·`세종 카페 2호점` 같은 가게 이름은 여전히 오인하지 않음.
4. **nit 3건**: **통과**. `send-push`의 `if (claimErr) throw claimErr`, `LoginPage`의 `enabled: gate === 'signedOut'`, `ShareReceivePage`의 `peekPendingShare` + `useEffect` `clearPendingShare` 분리 모두 깔끔함.
5. **파서 보완 (C)**: **통과 (소소한 경계 1건 참고)**. 인스타·유튜브·블로그 URL을 `referenceUrls`로 분리해 200자 이내일 때만 `note` 끝에 붙이는 처리와, `밤 12시`의 `nextDay` 처리(`오늘/내일/모레/M월 D일/날짜 없음`) 모두 정상.
6. **Vercel 설정 (`4a2acf4`)**: **통과**. `vite.config.ts`의 `VERCEL ? '/' : '/ttogallae/'` 분기가 `App.tsx`의 `basename`, `invite.ts`의 `appUrl`, `manifest.webmanifest`의 상대 경로(`./`, `./share`), `sw.js` scope와 모두 일관됨. `vercel.json`의 SPA rewrite(`/(.*) → /index.html`, 정적 파일 우선)와 `/sw.js` `no-cache`, `.vercelignore` 및 `dulkok/.gitignore`(`.env*` + `!.env.example`)도 깔끔함.

### 남은 참고 사항 (배포 차단 아님 · P1 테스트 시 함께 정리 권장)
- **[Low] `sharedText.ts:280-284` — "오늘과 같은 요일 + 밤 12시" 경계**: 예를 들어 화요일 오후 2시에 `"화요일 밤 12시"`를 쓰면(오늘 밤 자정 = 수요일 0시, 아직 미래), `diff === 0` 판정(281행)이 `done(target)`(+1일) 전에 `target.getTime() <= now.getTime()`을 비교해 7일 뒤(다음 주 수요일 0시)로 밀린다. P1 `vitest` 단위 테스트 추가할 때 `target.getTime() + (nextDay ? 86_400_000 : 0) <= now.getTime()`으로 한 줄 보완하면 완벽하다.
- **[운영 체크] Vercel 도메인 외부 등록**: `https://ttogallae.vercel.app`에서도 카카오맵과 Supabase 리다이렉트가 동작하려면 카카오 개발자 콘솔(배포용 JS 키 도메인)에 `https://ttogallae.vercel.app`을, Supabase `Redirect URLs`에 `https://ttogallae.vercel.app/**`를 추가해 두면 된다.
