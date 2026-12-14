# 또갈래 구조 정리 계획서 (Before → After)

> 작성일: 2026-12-14 · 기준 커밋: `main` `5569bde` · 작성: Claude · 안티그래비티 교차 검토 반영 (Medium 1 · Low 3 · Nit 3)
>
> 이 문서는 **아직 반영하지 않은 계획**이다. 오늘 중복 검토에서 나온 정리 항목 중 "동작 변화 없는 작은 정리 9가지"는 이미 반영해 배포했고(`5569bde`), 구조가 조금 더 바뀌는 8가지를 여기서 Before / After로 설명한다. 마지막 장에는 **가입 인증 메일 켜기** 계획을 함께 담았다.

---

## 1. 한눈에 보기

| 순서 | 항목 | 사용자에게 보이는 변화 | 위험도 | 바뀌는 파일 |
| --- | --- | --- | --- | --- |
| 1 | 이름 뒤 조사(이/가) 공통화 | **있음** — "곰돌가 보낸" → "곰돌이가 보낸" | 낮음 | `lib/format.ts`, `CollectionsPage`, `HomePage`, `SharedPlaceAlert`, `SharedPlacesPage` |
| 2 | 이모지 고르기 칸 하나로 | **있음(작게)** — 온보딩 화면 이모지 버튼을 화면 읽기 기능이 읽어 줌 | 낮음 | `components/ui.tsx`, `ProfilePage`, `OnboardingPage` |
| 3 | 기기별 설정 저장 코드 하나로 | 없음 | 중간 | `hooks/localStore.ts`(새 파일), `hooks/mapApp.ts`, `hooks/secretReview.ts` |
| 4 | 공유 장소 → 지도 링크 변환 하나로 | 없음 | 낮음 | `lib/mapApps.ts`, `SharedPlacesPage`, `RoulettePage` |
| 5 | 기념일 계산 하나로 | 없음 | 낮음 | `lib/dday.ts`, `CalendarPage` |
| 6 | 별점 숫자 표기 하나로 | 없음 | 낮음 | `lib/format.ts` 외 6개 파일 |
| 7 | 도달할 수 없는 화면 분기 정리 | 없음 | 낮음 | `LoginPage`, `OnboardingPage` |
| 8 | 알림 코드의 겹친 조건 정리 | 없음 | 낮음 | `lib/notifications.ts` |

**기대 효과**: 같은 코드가 두 벌씩 있던 곳 6군데가 한 벌로 줄어든다. 앞으로 한쪽만 고치고 다른 쪽을 잊는 실수(1번의 "곰돌가"가 바로 그 예)가 생기지 않는다. 줄 수는 약 90줄 줄어들 것으로 예상한다.

---

## 2. 항목별 Before → After

### ① 이름 뒤 조사(이/가) 공통화 — 화면 문법 오류 수정

**문제**: 받침에 맞춰 "콩이가 / 곰돌이가"를 붙이는 함수 `withGa`가 모아보기 화면 안에만 있다. 다른 세 곳은 `가`를 그냥 붙여서, 받침 있는 애칭이면 "**곰돌가 보낸 가고 싶은 곳**"처럼 틀리게 나온다.

**Before**

```tsx
// CollectionsPage.tsx — 이 파일 안에서만 쓰는 함수
function withGa(name: string): string { /* 받침 있으면 '이가', 없으면 '가' */ }

// HomePage.tsx:235
💌 {sender.name}가 보낸 가고 싶은 곳 {unreadShared.length}곳     // → "곰돌가 보낸…"

// SharedPlaceAlert.tsx:41
💌 {sender.name}가 가고 싶은 곳을 보냈어!                          // → "곰돌가 가고 싶은…"

// SharedPlacesPage.tsx:300 (공유함 목록의 보낸 사람)
{sender.name}{item.createdBySlot === mySlot ? ' (나)' : '가 보냄'}  // → "곰돌가 보냄"
```

**After**

```tsx
// lib/format.ts — 공통 함수로 옮김
export function withGa(name: string): string { /* 그대로 */ }

// HomePage.tsx / SharedPlaceAlert.tsx / SharedPlacesPage.tsx / CollectionsPage.tsx
💌 {withGa(sender.name)} 보낸 가고 싶은 곳 {unreadShared.length}곳  // → "곰돌이가 보낸…"
```

**확인 방법**: 받침 있는 이름(곰돌)·없는 이름(콩이)·영문 이름 세 경우의 결과를 시험 스크립트로 비교하고, 미리보기 모드에서 홈 배너를 캡처해 확인한다.

---

### ② 이모지 고르기 칸 하나로

**문제**: 내 이모지를 고르는 6칸 격자가 **정보 탭**과 **온보딩** 두 곳에 따로 있다. 정보 탭 쪽에만 화면 읽기용 이름(`aria-label`)과 눌림 상태(`aria-pressed`)가 있고, 온보딩 쪽은 빠져 있다.

**Before**

```tsx
// ProfilePage.tsx — renderEmojiPicker (aria 있음, 둥근 네모 + 커플 색 테두리)
<button aria-label={`${emoji} 선택`} aria-pressed={active} className="… rounded-2xl …">

// OnboardingPage.tsx — 같은 격자를 직접 그림 (aria 없음, 동그라미 모양)
<button onClick={() => setEmoji(e)} className="… rounded-full …">
```

**After**

```tsx
// components/ui.tsx
export function EmojiPicker({ value, onChange, variant = 'card', theme }: {
  value: string
  onChange: (emoji: string) => void
  variant?: 'card' | 'round'   // 정보 탭 = card, 온보딩 = round (지금 모양 그대로 유지)
  theme?: PartnerTheme
}) { /* AVATAR_EMOJIS 6칸 격자 + aria-label + aria-pressed */ }

// ProfilePage.tsx
<EmojiPicker value={myEmoji} onChange={setMyEmoji} theme={PARTNER_THEME[mySlot]} />
// OnboardingPage.tsx
<EmojiPicker value={emoji} onChange={setEmoji} variant="round" />
```

**확인 방법**: 두 화면을 고치기 전과 후로 캡처해 모양이 같은지 비교한다.

---

### ③ 기기별 설정 저장 코드 하나로

**문제**: "지도 앱 선택"과 "시크릿 후기 켜기/끄기"는 둘 다 이 기기에만 저장되는 설정이다. 저장, 읽기, 다른 탭과 맞추기를 처리하는 **약 40줄이 두 파일에 거의 똑같이** 들어 있다.

**Before**

```ts
// hooks/mapApp.ts (55줄)        // hooks/secretReview.ts 앞부분 (약 50줄)
const KEY = 'ttogallae.mapApp'   const KEY = 'ttogallae.secretReview'
function read() { … }            function read() { … }
let current = null               let current = null
const listeners = new Set()      const listeners = new Set()
function subscribe(l) { … }      function subscribe(l) { … }   // storage 이벤트까지 똑같음
export function setPreferredMapApp(app) { … }
export function usePreferredMapApp() { return useSyncExternalStore(…) }
```

**After**

```ts
// hooks/localStore.ts (새 파일, 약 45줄)
export function createLocalSetting<T>(opts: {
  key: string
  fallback: T
  decode: (raw: string | null) => T
  encode: (value: T) => string
}) {
  /* read · subscribe(storage 이벤트) · set · useValue 를 한 번만 구현 */
  return { set, useValue }
}

// hooks/mapApp.ts (약 10줄)
const store = createLocalSetting<MapApp>({
  key: 'ttogallae.mapApp',
  fallback: 'kakao',
  decode: (raw) => (raw === 'naver' ? 'naver' : 'kakao'),
  encode: (v) => v,
})
export const setPreferredMapApp = store.set
export function usePreferredMapApp() { return store.useValue() }

// hooks/secretReview.ts — 같은 방식 (key 'ttogallae.secretReview', 기본 켜짐, '0'/'1')
```

**주의**: 읽어 둔 값이 있는지는 `null` 대신 따로 둔 "읽었음" 표시로 판단한다. 그래야 저장값 자체가 `null`인 설정을 나중에 만들어도 꼬이지 않는다. 저장 키 이름과 값 형식(`'naver'`, `'0'`/`'1'`)은 **그대로 둔다**. 그래야 이미 폰에 저장된 설정이 그대로 유지된다. 바깥에서 부르는 함수 이름도 바뀌지 않아서, 쓰는 화면은 고칠 필요가 없다.

**확인 방법**: 설정을 바꾼 뒤 새로고침해도 유지되는지, 탭 두 개를 열고 한쪽에서 바꾸면 다른 쪽에도 반영되는지 미리보기 모드에서 확인한다.

---

### ④ 공유 장소 → 지도 링크 변환 하나로

**문제**: 공유함과 룰렛이 "공유받은 장소를 지도 앱 링크로 바꾸는" 코드를 똑같이 복붙해서 쓰고 있다. 좌표와 장소 ID 자리에 `undefined`를 세 번씩 직접 채운다.

**Before**

```tsx
// SharedPlacesPage.tsx · RoulettePage.tsx 두 곳에 똑같이
item.mapUrl ||
  placeUrl(preferredMap, {
    placeName: item.placeName, region: item.region,
    lat: undefined, lng: undefined, kakaoPlaceId: undefined,
  })
```

**After**

```ts
// lib/mapApps.ts
/** 공유받은 장소: 원래 지도 링크가 있으면 그걸, 없으면 이름·동네로 검색 링크 */
export function sharedPlaceMapUrl(app: MapApp, p: { mapUrl?: string; placeName: string; region?: string }) {
  return p.mapUrl || placeUrl(app, { placeName: p.placeName, region: p.region })
}
// 두 화면: const mapHref = sharedPlaceMapUrl(preferredMap, item)
```

`placeUrl`이 받는 값에서 좌표·장소 ID·동네를 "없어도 되는 값"으로 바꾼다. 검색어를 만드는 `mapQuery`도 동네가 없어도 되게 함께 바꾼다. 그래서 `undefined`를 직접 채울 필요가 없어진다. 지금 이 함수를 부르는 곳은 모두 값을 다 넘기고 있어서 영향이 없다. 공유함과 룰렛에서 똑같이 만드는 지도 버튼 이름("🗺️ 지도 열기" / 선호 지도 앱 이름)도 같은 파일로 옮겨 함께 쓴다.

---

### ⑤ 기념일 계산 하나로

**문제**: "100일 단위·주년" 계산이 두 벌이다. 홈과 상세 화면은 하루 앞뒤까지 기념일로 보고, 캘린더는 딱 그날만 표시한다. 계산식은 같은데 허용 범위(±1일, 0일)만 다르다.

**Before**

```ts
// lib/dday.ts
export function anniversaryLabel(a, on) { /* n-1, n, n+1 중 100의 배수 · 주년 ±1일 */ }
// CalendarPage.tsx (같은 반복문을 한 번 더)
function exactAnniversaryLabel(a, on) { /* n 이 100의 배수 · 주년 당일만 */ }
```

**After**

```ts
// lib/dday.ts
export function anniversaryLabel(a: string, on: string, tolerance: 0 | 1 = 1): string | null {
  /* d 를 n-tolerance … n+tolerance 범위에서 확인, 주년도 |diff| <= tolerance */
}
// CalendarPage.tsx
anniversaryLabel(couple.anniversaryDate, ymd, 0)
```

**확인 방법**: 사귄 날 기준 앞뒤 3년치 날짜를 전부 넣어서, 바꾸기 전 두 함수와 결과가 하나도 다르지 않은지 시험 스크립트로 비교한다.

---

### ⑥ 별점 숫자 표기 하나로

**문제**: `formatRating`(소수점 한 자리) 함수가 있는데 정보 탭 한 곳에서만 쓴다. 나머지 6개 파일 8곳은 `.toFixed(1)`을 직접 쓴다.

**Before**: `★{r.rating.toFixed(1)}` (카드, 상세, 공유 글, 별점 입력, 홈 평균 등 8곳) + `formatRating(...)` 1곳

**After**: 9곳 모두 `formatRating(...)`을 쓴다. 단, 상세 화면 위쪽의 커플 평균(`VisitDetailPage.tsx:224`, 소수점 두 자리 `toFixed(2)`)은 일부러 다르게 보여 주는 값이라 그대로 둔다. 나중에 "4.5점"처럼 표기를 바꾸고 싶으면 한 곳만 고치면 된다.

---

### ⑦ 도달할 수 없는 화면 분기 정리

**문제**: 서버 설정이 없을 때(`unconfigured`) 보여줄 안내는 바깥 레이아웃(`BareLayout`)이 **먼저** 처리한다. 그래서 로그인·온보딩 화면 안의 같은 검사는 실행될 일이 없다.

**Before**

```tsx
// LoginPage.tsx
if (gate === 'unconfigured' || gate === 'error') return <Navigate to="/" replace />
// OnboardingPage.tsx
if (gate === 'ready' || gate === 'unconfigured') return <Navigate to="/" replace />
```

**After**

```tsx
// LoginPage.tsx
if (gate === 'error') return <Navigate to="/" replace />
// OnboardingPage.tsx
if (gate === 'ready') return <Navigate to="/" replace />
// (unconfigured 는 BareLayout 이 SetupNotice 로 먼저 처리)
```

---

### ⑧ 알림 코드의 겹친 조건 정리

**문제**: 미리보기 모드(`isDemo`)는 "서버 설정이 없을 때"만 켜진다. 그래서 `isSupabaseConfigured && !isDemo`는 `isSupabaseConfigured`와 똑같은 뜻이다.

**Before**: `if (… && isSupabaseConfigured && !isDemo)` (3곳)

**After**: `if (… && isSupabaseConfigured)`, 그리고 미리보기 모드는 서버 설정이 없을 때만 켜진다는 설명을 한 줄 단다.

---

## 3. 진행 방식

1. 항목마다 따로 커밋한다. 문제가 생기면 그 항목만 되돌릴 수 있다.
2. 매 항목: 타입 검사(`tsc -b`) · 린트(`oxlint`) · 빌드(`npm run build`) 통과를 확인한다.
3. ①·②는 미리보기 모드에서 고치기 전과 후를 캡처해 비교하고, ③·⑤는 시험 스크립트로 결과가 같은지 확인한다.
4. 안티그래비티 교차 검증을 통과한 뒤 두 주소(Vercel, GitHub Pages)에 배포한다.
5. 기존 기능은 하나도 빼지 않는다. 화면에서 보이는 변화는 ①의 조사 수정과 ②의 화면 읽기 개선뿐이다.

---

## 4. 가입 인증 메일 켜기 (Before → After)

### 왜 켜나

지금은 가입하자마자 인증된 계정으로 처리된다. 그래서 **남이 내 이메일로 먼저 가입해 두면**, 나중에 내가 같은 이메일의 구글로 로그인할 때 그 계정에 합쳐질 수 있다. 메일 인증을 켜면 이메일 주인만 가입을 마칠 수 있어서 이 구멍이 막힌다.

### 가입 흐름 Before → After

| 단계 | Before (지금) | After (켠 뒤) |
| --- | --- | --- |
| 이메일로 회원가입 | 누르자마자 로그인됨 | "메일함에 가입 인증 링크를 보냈어"가 뜸 (이 안내 문구는 앱에 이미 있음) |
| 인증 | 없음 | 메일의 링크를 누르면 인증 완료 → 앱으로 돌아와 로그인 |
| 인증 전 로그인 시도 | — | "메일함에서 가입 인증 링크를 먼저 눌러줘" (이미 있음) |
| 짝꿍 초대 링크로 가입 | 바로 연결 | 인증 링크에 초대 코드가 따라가서 인증 후 바로 연결 (이미 구현됨) |
| 구글 로그인 | 그대로 | 그대로 (구글이 이메일을 확인해 줌) |
| 이미 가입한 두 사람 | — | **영향 없음** (이미 인증된 상태로 저장돼 있음) |

앱 코드는 이미 인증 메일 흐름을 처리하게 만들어져 있다. 그래서 **바꿀 것은 Supabase 설정뿐이다.**

- 구글로 먼저 가입한 사람이 같은 이메일로 다시 회원가입하면, 켠 뒤에는 Supabase가 오류 대신 "빈 결과"를 돌려준다. 오늘 반영한 가입 화면(`LoginPage`)이 이 경우도 알아보고 "구글로 들어와서 비밀번호를 설정해줘"라고 안내한다.
- 앱은 Supabase 기본 방식으로 로그인한다. 그래서 인증 메일 링크를 다른 브라우저에서 열어도 인증은 정상으로 끝난다.
- **아이폰 홈 화면 앱**으로 쓰는 경우: 메일의 링크를 누르면 Safari가 열린다. Safari에서 인증이 끝나면 홈 화면의 또갈래 앱으로 돌아가 로그인하면 된다. 가입 완료 안내 문구에 이 내용을 한 줄 더한다.
- "인증 메일 다시 보내기" 전용 버튼은 없다. 메일이 안 왔으면 1분쯤 뒤에 같은 이메일로 회원가입을 다시 누르면 된다. 켠 뒤 시험할 때 실제로 다시 오는지 확인한다.

### 메일 서버: Gmail 앱 비밀번호 (무료)

Supabase 기본 메일은 **팀원 주소로만, 시간당 2통**까지라 짝꿍 같은 새 가입자에게는 쓸 수 없다. 그래서 Gmail을 메일 서버로 연결한다.

**사용자가 먼저 할 일 (본인 인증이 필요해서 직접 해야 함)**

1. 보내는 메일로 쓸 구글 계정에 **2단계 인증**이 켜져 있는지 확인한다.
2. 구글 계정 → 보안 → **앱 비밀번호**에서 이름을 "또갈래"로 하나 만든다. 16자리가 나온다.
3. 16자리는 Supabase 화면에 **직접 붙여 넣는다**. 클로드에게 보내지 않는다.

**Supabase 대시보드 설정값 (클로드가 크롬으로 입력, 비밀번호 칸만 사용자 입력)**

| 위치 | 항목 | 값 |
| --- | --- | --- |
| Authentication → Emails → SMTP Settings | Enable custom SMTP | 켜기 |
| | Sender email | 앱 비밀번호를 만든 Gmail 주소 |
| | Sender name | 또갈래 |
| | Host / Port | `smtp.gmail.com` / `465` |
| | Username | 같은 Gmail 주소 |
| | Password | 앱 비밀번호 16자리 (**사용자 입력**) |
| Authentication → Sign In / Providers → Email | Confirm email | 켜기 |
| Authentication → URL Configuration | Redirect URLs | 두 배포 주소가 들어 있는지 확인 |
| Authentication → Emails → Templates → Confirm signup | 제목·본문 | 한국어 안내문으로 교체 (아래 초안) |

**인증 메일 한국어 초안**

- 제목: `[또갈래] 가입을 마치려면 이메일을 인증해줘 💗`
- 본문:

```html
<h2>또갈래에 온 걸 환영해 🐰💗🐻</h2>
<p>아래 버튼을 누르면 가입이 끝나.</p>
<p><a href="{{ .ConfirmationURL }}">이메일 인증하고 시작하기</a></p>
<p>직접 가입한 게 아니라면 이 메일은 무시해도 돼.</p>
```

### 켠 뒤 확인

1. 시험용 이메일로 가입한다. 인증 메일이 오는지, 링크를 누르면 앱으로 돌아와 로그인되는지 확인한다.
2. 인증 전에 로그인하면 안내 문구가 제대로 나오는지 확인한다.
3. 이미 가입한 계정으로 평소처럼 로그인되는지 확인한다.
4. 시험용 계정은 커플을 만들지 않고 확인만 한 뒤 대시보드에서 지운다. 실수로 커플을 만들었다면 남은 커플 데이터도 같이 지운다.
5. Gmail 발송 한도는 하루 약 500통이라 둘이 쓰는 앱에는 충분하다.
