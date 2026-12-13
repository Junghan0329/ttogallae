# 키 연결 체크리스트 (사용자가 할 일)

## A. Supabase (서버·로그인·사진 저장)
1. https://supabase.com 에 가입하고 **New project**를 만든다.
   - Region: **Northeast Asia (Seoul)**
   - Database Password: 아무거나 정해서 **혼자만 보관** (Claude에게 보내지 않는다)
2. 왼쪽 **SQL Editor → New query**에 `dulkok/supabase/schema.sql` 내용을 통째로 붙여넣고 **Run**을 누른다. "Success"가 나오면 된다.
3. **Authentication → Sign In / Providers → Email**에서 **Confirm email을 끈다(OFF)**.
   - 이유: Supabase 기본 메일 서버는 프로젝트 팀 멤버 주소로만 메일을 보내고, 1시간에 2통 제한까지 있다. 켜 두면 여자친구가 가입 인증 메일을 받지 못한다.
   - 대신 비밀번호 찾기 메일도 같은 이유로 안 갈 수 있다. 둘만 쓰는 앱이니 비밀번호는 잘 기억해 두자. (나중에 필요하면 외부 메일 서버(SMTP)를 붙이면 된다)
4. **Authentication → URL Configuration**
   - Site URL: `https://junghan0329.github.io/ttogallae/`
   - Redirect URLs에 두 개 추가: `https://junghan0329.github.io/ttogallae/**`, `http://localhost:5173/**`
5. **Project Settings → API Keys**(또는 Data API)에서 두 값을 복사해서 Claude에게 보낸다.
   - **Project URL** (`https://xxxx.supabase.co`)
   - **Publishable key** (`sb_publishable_...`) 또는 예전 이름인 **anon public key**. 둘 중 아무거나 된다.
   - ⚠️ **secret key / service_role key와 DB 비밀번호는 절대 보내지 않는다.**

### A-완료 (2026-12-14) ✅
- 조직 `ttogallae`(Free), 프로젝트 `ttogallae` — Project URL `https://qusbstzjndarkresmsqt.supabase.co`, 지역 Auto
- Confirm email OFF (`mailer_autoconfirm: true` API로 확인)
- `schema.sql` 실행 — public 테이블 7개, RLS 정책 12개, `photos` 버킷, Realtime 6개 테이블. authenticated만 읽기 가능, anon 불가 확인
- Site URL `https://junghan0329.github.io/ttogallae/`, Redirect URLs `https://junghan0329.github.io/ttogallae/**`, `http://localhost:5173/**`
- Publishable key(`sb_publishable_-YGd…`)를 `.env.local`의 `VITE_SUPABASE_ANON_KEY`에 넣었다. 배포 때 저장소 변수에도 같은 값
- 작업 방법: 게임 중 GUI 방해를 피하려고 이 프로젝트 전용·24시간 만료 관리 토큰("ttogallae 초기 설정용 (임시)")을 만들어 관리 API로 처리했다. 로컬 토큰 파일은 삭제했고, 토큰은 24시간 뒤 자동 만료된다(앱은 이 토큰을 쓰지 않는다)
- 참고: 새 프로젝트는 "Grant API access to new tables automatically"가 기본 OFF라 schema.sql에 테이블 grant를 직접 넣었다
- 무료 플랜은 7일간 활동이 없으면 일시 정지된다 → 대시보드에서 Restore

## B. 카카오 (지도·장소 검색) — ✅ 2026-12-13 완료
1. https://developers.kakao.com 에서 **앱 생성** → 앱 이름 또갈래, 카테고리 라이프스타일 (앱 ID 1692790)
2. **[제품 설정] → [카카오맵] → 사용 설정 ON** (첫 활성화 앱이라 일간 무료 쿼터 대상)
3. **[앱] → [플랫폼 키] → JavaScript 키**를 둘로 나눴다 (배포된 키를 남이 localhost에서 가져다 쓰지 못하게).
   - **배포용 (github.io)** (`feedd3…`): JavaScript SDK 도메인 `https://junghan0329.github.io`만. → GitHub 저장소 변수 `VITE_KAKAO_JS_KEY`에 넣는다.
   - **개발용 (localhost)** (`a553a6…`): `http://localhost:5173`만. → `dulkok/.env.local`의 `VITE_KAKAO_JS_KEY`에 넣었다.
   - 같은 와이파이의 폰에서 개발 서버(`http://192.168.x.x:5173`)로 지도를 보려면 그 주소도 도메인에 추가해야 한다.

## C. Claude가 하는 일 (키를 받은 뒤)
- `dulkok/.env.local`을 만든다(커밋되지 않음).
- GitHub 저장소 `ttogallae`를 만들고 올린 뒤, 저장소 변수(VITE_SUPABASE_URL 등)를 등록하고 Pages 배포를 켠다.
- 두 계정으로 가입 → 커플 연결 → 기록 → 실시간 반영을 테스트한다.
- 최종 공유 링크: `https://junghan0329.github.io/ttogallae/`

## 미리보기 모드로 화면 보기 (키 없이, 개발 서버에서만)
- 커플 연결된 화면: `http://localhost:5173/`
- 로그인 화면: `http://localhost:5173/?demo=signedout`
- 온보딩 1단계(프로필): `http://localhost:5173/?demo=noprofile`
- 온보딩 2단계(커플 연결): `http://localhost:5173/?demo=nocouple`

## D. 소셜 로그인 (Google · 카카오) 활성화 방법
앱 화면(`LoginPage`)에 구글·카카오 간편 로그인 버튼이 이미 연결되어 있다. Supabase 대시보드에서 원하는 공급자만 켜면 바로 동작한다.
- 로그인 화면의 카카오·구글 버튼은 **Supabase에서 켜진 공급자만 자동으로 보인다** (`/auth/v1/settings` 확인). 켜기 전엔 숨겨져 있으니 앱 코드는 안 고쳐도 된다.
- 돌아올 주소는 위 A절 Redirect URLs(`https://junghan0329.github.io/ttogallae/**`)가 있어야 초대 링크(`/join?code=`)로 정확히 돌아온다.
- **공통 Supabase Callback URL**: `https://qusbstzjndarkresmsqt.supabase.co/auth/v1/callback`
- **Google**: Google Cloud Console → API 및 서비스 → 사용자 인증 정보 → OAuth 2.0 클라이언트 ID(웹) 생성(승인된 리디렉션 URI에 위 Callback URL 추가) → Supabase **Authentication → Sign In / Providers → Google** ON 후 Client ID / Client Secret 입력.
- **카카오**: 이미 만들어 둔 카카오 앱(`또갈래`, ID `1692790`) → **[제품 설정] → [카카오 로그인]** 활성화 ON + Redirect URI에 위 Callback URL 추가 + **[동의항목]** 닉네임·이메일 설정 → Supabase **Authentication → Sign In / Providers → Kakao** ON 후 REST API 키(Client ID) / Client Secret 입력.

## E. 2026-12-14 서버 마무리 (완료)
- 카카오 배포용 JS 키 허용 도메인에 `https://ttogallae.vercel.app` 추가 (SDK 응답으로 확인)
- 최신 `schema.sql` 실서버 적용: 공유함 작성자 위조·남 커플 기록 연결 차단, 컬럼 단위 update, 링크 http(s)만, `push_sent_at`
- Supabase Redirect URLs에 `https://ttogallae.vercel.app/**` 추가
- 실서버 재시험 통과 후 테스트 계정·테스트 기록장 전부 삭제 (실제 계정 2개, 기록장 1개만 남음)
- 관리 토큰은 프로젝트 1개·Database와 Auth config 읽기쓰기·24시간 만료로 만들었고, 로컬 파일은 삭제함

## F. 2026-12-14 구글 로그인 상시 활성화 (완료, 전부 무료)
- Google Cloud 프로젝트 `ttogallae` (결제 계정 연결 없음, "무료로 시작하기·$300 체험판" 미사용)
- Google 인증 플랫폼: 앱 이름 "또갈래", 대상 "외부", **로고 없음**(로고를 올리면 구글 인증 심사 필요), 기본 범위(openid·email·profile)만
  - 홈페이지 `https://ttogallae.vercel.app/`, 개인정보처리방침 `https://ttogallae.vercel.app/privacy.html` (`dulkok/public/privacy.html`)
  - 승인된 도메인: `qusbstzjndarkresmsqt.supabase.co`, `ttogallae.vercel.app`
  - 게시 상태: **프로덕션 단계** (누구나 구글 로그인 가능, 심사 불필요)
- OAuth 웹 클라이언트 "또갈래 Supabase": 리디렉션 URI는 Supabase Callback URL 하나
- Supabase Google 공급자 ON (Client ID·Secret 입력, Skip nonce 꺼짐). 비밀번호는 Google 콘솔 클라이언트 상세에서만 확인·추가 가능
- 구글 로그인 화면에 "qusbstzjndarkresmsqt.supabase.co(으)로 이동"이 보이는 건 무료 Supabase에선 정상
- 카카오는 비즈 앱 전환(사용자 본인인증) 뒤에 이메일 동의항목 → Supabase Kakao ON 순서로 남아 있음
