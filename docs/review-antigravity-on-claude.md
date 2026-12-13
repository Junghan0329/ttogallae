# Antigravity → Claude 교차 리뷰 (Supabase 마이그레이션)

> **검토 범위**: `dulkok/supabase/schema.sql`, `src/lib/{supabase,queryClient,invite}.ts`, `src/hooks/{auth,data,currentPartner}.tsx?`, `src/repositories/{couple,visit,backup}Repository.ts`, `src/pages/{Login,Onboarding,Join,VisitForm,VisitDetail,Profile}Page.tsx`, `src/components/{AppLayout,InviteBanner,PartnerSwitcher,ReviewEditor}.tsx`, `src/App.tsx`, `vite.config.ts`, `index.html`.
> **전반 평가**: RLS 구조, `security definer` + `set search_path = ''` 위생, 컬럼 단위 `grant update (anniversary_date)`, `join_couple`의 `FOR UPDATE` 동시성 제어 등 핵심 보안 골격이 매우 탄탄합니다. 다만 아래 **High 4건 / Medium 5건**은 실제 배포·운영 전에 반드시 수정하는 것을 권장합니다.

---

## High

### 1. `reviews_update` RLS에 `visit_id` 소유권 검증 누락 (타 커플 기록에 리뷰 주입·작성 방해 가능)
- **위치**: `dulkok/supabase/schema.sql:270-273`
- **문제**: `reviews_insert`(268행)에는 `exists (select 1 from public.visits v where v.id = visit_id and v.couple_id = public.my_couple_id())`가 있지만, `reviews_update`의 `with check`에는 이 검증이 빠져 있습니다.
- **구체적 실패 시나리오**: 커플 A의 로그인 사용자가 자기 기록에 리뷰를 하나 만든 뒤, `UPDATE public.reviews SET visit_id = '<커플 B의 visit_id>' WHERE visit_id = '<내 visit_id>' AND slot = 'partner_a'`를 실행할 수 있습니다.
  - `using` / `with check`는 모두 통과하고(`author_id`, `slot`, `couple_id`가 그대로이므로), `visit_id references public.visits(id)` 외래키도 통과합니다.
  - `reviews`의 PK가 `(visit_id, slot)`이므로, 피해 커플 B의 해당 슬롯 파트너가 나중에 후기를 `upsert`하려 하면 PK 충돌 → `reviews_update` RLS 실패(`author_id != 피해자`)로 **영구적으로 후기 작성이 막히는 DoS**가 발생합니다. (피해자 화면에는 타 커플 `couple_id`라 보이지도 않아 원인 파악이 어렵습니다.)
- **수정 제안**:
  1. `reviews_update`의 `with check`에도 `and exists (select 1 from public.visits v where v.id = visit_id and v.couple_id = public.my_couple_id())`를 추가하세요.
  2. 더 근본적으로는 `public.visits`에 `unique (id, couple_id)`를 두고 `public.reviews`와 `public.photos`의 외래키를 복합 FK `foreign key (visit_id, couple_id) references public.visits (id, couple_id) on delete cascade`로 묶으면 스키마 차원에서 커플 불일치가 원천 차단됩니다.

### 2. GitHub Pages `/dulkok/` 배포 시 초대 링크(`/join?code=...`)·딥링크·정적 자산 404
- **위치**: `dulkok/vite.config.ts:6-9`, `dulkok/index.html:5-7`, `dulkok/src/App.tsx:18-52`, `dulkok/src/lib/invite.ts:29-31`
- **문제**:
  1. `App.tsx:18` 주석은 `vite.config.ts`의 `base`를 전제하지만, `vite.config.ts`에 `base` 설정이 없습니다.
  2. `index.html:5-7`이 루트 절대경로(`/icon.svg`, `/manifest.webmanifest`)를 써서 `/dulkok/` 하위 배포 시 `https://junghan0329.github.io/icon.svg`로 요청되어 404가 납니다.
  3. `App.tsx`가 `createBrowserRouter`를 쓰고 `inviteUrl()`이 `/dulkok/join?code=ABC123`을 생성하지만, GitHub Pages용 `404.html` SPA 폴백이 없습니다.
- **구체적 실패 시나리오**: 짝꿍 A가 카톡으로 보낸 초대 링크(`https://junghan0329.github.io/dulkok/join?code=ABC123`)를 짝꿍 B가 누르거나, `/dulkok/map`, `/dulkok/places/:id`에서 새로고침하면 GitHub Pages가 바로 **404 에러 페이지**를 반환합니다.
- **수정 제안**:
  - `vite.config.ts`에 `base: process.env.VITE_BASE ?? '/dulkok/'` (또는 배포 워크플로우에서 `--base=/dulkok/`)를 명시하고, `index.html`의 아이콘·매니페스트 경로를 `./icon.svg`, `./manifest.webmanifest`로 변경하세요.
  - 배포 단계에서 `dist/index.html`을 `dist/404.html`로 복사하거나, GitHub Pages용 SPA `404.html` 리다이렉트 스크립트를 추가하세요.

### 3. `create_couple`의 `current_date` UTC 기준 검사로 한국 자정~오전 9시에 '오늘' 사귄 날 거부
- **위치**: `dulkok/supabase/schema.sql:157` (연관: `dulkok/src/pages/OnboardingPage.tsx:168`, `dulkok/src/pages/ProfilePage.tsx:258`)
- **문제**: `if anniversary > current_date then raise exception ...`에서 Supabase Postgres의 `current_date`는 **UTC** 기준입니다. 반면 한국 브라우저(KST, UTC+9)의 `<input type="date" max={오늘} />`은 한국 로컬 날짜를 허용합니다.
- **구체적 실패 시나리오**: 한국 시각 **00:00 ~ 08:59** 사이(예: `2026-12-14 01:00 KST` = `2026-12-13 16:00 UTC`)에 사용자가 사귄 날을 오늘(`2026-12-14`)로 선택해 기록장을 만들면, DB가 UTC 날짜(`2026-12-13`)보다 크다고 판단해 `'사귄 날은 오늘보다 뒤일 수 없어'` 오류를 냅니다. 반대로 `ProfilePage`에서 수정할 때는 DB·UI 모두 `max` 제한이 없어 미래 날짜(`2099-01-01`) 저장이 가능합니다.
- **수정 제안**: `schema.sql:157`을 `(now() at time zone 'Asia/Seoul')::date` (또는 타임존 여유를 둔 `current_date + 1`)로 변경하고, `ProfilePage.tsx:258`에도 `max={todayYmd()}` 및 `couples` 체크 제약/트리거 일관성을 맞춰주세요.

### 4. `visitRepository.update`·`uploadPhotos` 부분 실패 시 기존 사진 영구 유실 및 Storage 고아 파일 누수
- **위치**: `dulkok/src/repositories/visitRepository.ts:147-183`, `239-246`, `253-263`
- **문제**:
  1. `update()`(259-260행)가 새 사진을 올리기도 전에 `deletePhotos(...)`로 기존 사진을 DB와 Storage에서 먼저 영구 삭제합니다.
  2. `uploadPhotos()`(150-171행)에서 1번 사진 업로드 성공 후 2번 사진 `storage.upload`가 실패하면 즉시 `fail(error)`로 throw합니다. 이때 `public.photos`에는 아직 행이 없으므로 `uploadPhotos` 내부에서도, `create()`의 `catch` → `visitRepository.remove()`(244행)에서도 **1번 사진의 Storage 파일이 삭제되지 않고 영구 고아 파일로 남습니다.**
- **구체적 실패 시나리오**: 사용자가 기존 사진 2장을 새 사진 2장으로 교체 저장하다가 모바일 망 끊김·5MB 초과로 2번째 업로드가 실패하면, 기존 사진 2장은 이미 삭제되어 복구 불가 + 1번째 새 사진은 Storage에 고아 파일로 남습니다.
- **수정 제안**:
  - `uploadPhotos`에서 업로드 성공한 `uploadedPaths: string[]`를 누적하고, 루프나 `photos.insert` 중 예외가 나면 `uploadedPaths` 전체를 `storage.remove`로 롤백한 뒤 에러를 던지세요.
  - `update`에서는 `uploadPhotos`(새 사진 업로드·삽입)를 먼저 성공시킨 뒤, 마지막에 제거된 기존 사진만 `deletePhotos`로 삭제하세요.

---

## Medium

### 5. 필터 없는 Realtime 구독으로 인한 `DELETE` 이벤트 PK 메타데이터 타 커플 노출 및 캐시 무효화 폭풍
- **위치**: `dulkok/supabase/schema.sql:305-316`, `dulkok/src/hooks/data.ts:113-136`
- **문제**: Supabase Realtime은 `INSERT`/`UPDATE`에는 `SELECT` RLS를 적용하므로 타 커플의 행 내용은 새지 않습니다. 그러나 `REPLICA IDENTITY DEFAULT` 상태의 `DELETE` 이벤트는 PK만 담아 RLS 검사를 우회해 해당 테이블을 필터 없이 구독한 모든 클라이언트에 브로드캐스트됩니다.
- **구체적 실패 시나리오**: 임의의 커플 B가 기록·사진·후기·멤버를 삭제할 때마다 커플 A의 브라우저로 삭제된 PK(`visit_id`, `couple_id`, `user_id` 등)가 전달되고, `invalidateAll()`이 실행되어 커플 A의 화면 쿼리가 불필요하게 전체 재조회됩니다.
- **수정 제안**: `RealtimeSync`에서 `coupleId`가 확정된 뒤 `visits`, `reviews`, `photos`, `couple_members`에는 `filter: \`couple_id=eq.${coupleId}\``, `couples`에는 `filter: \`id=eq.${coupleId}\``를 붙이고, `DELETE` 이벤트도 `couple_id` 필터에 매칭되도록 `visits`, `reviews`, `photos`에 `alter table ... replica identity full;`을 설정하세요.

### 6. `join_couple` 초대 코드 만료 및 시도 횟수 제한(Rate Limit) 부재
- **위치**: `dulkok/supabase/schema.sql:167-195`
- **문제**: `couples.invite_code`에 만료 시간이 없고, `join_couple(code)` RPC에 계정당 실패 횟수 제한이 없습니다. (PostgREST RPC는 Auth 엔드포인트와 달리 기본 브루트포스 제한이 느슨합니다.)
- **구체적 실패 시나리오**: 짝꿍이 아직 합류하지 않은 커플(이미 기록·사진을 올려둔 상태)의 초대 코드가 무기한 살아 있고, 무료 계정을 만든 공격자가 `/rest/v1/rpc/join_couple`을 병렬 호출해 미연결 커플의 빈 `partner_b` 자리를 탈취하면 해당 커플의 모든 기록과 비공개 Storage 사진에 접근할 수 있습니다.
- **수정 제안**: `couples`에 `invite_expires_at timestamptz` (예: 7일, 만료 시 `partner_a`용 재발급 RPC 제공)를 추가하고, `join_couple` 내부에서 사용자별 실패 횟수(예: 15분당 10회)를 제한하는 간단한 카운터 테이블을 두거나 코드를 8자리로 늘리세요.

### 7. 이메일 인증 가입 시 `sessionStorage` 초대 코드 유실
- **위치**: `dulkok/src/lib/invite.ts:1-26`, `dulkok/src/pages/LoginPage.tsx:35-44`
- **문제**: `rememberInvite()`가 `sessionStorage`를 쓰고, `signUp()`의 `emailRedirectTo`는 초대 코드 없는 `${origin}${BASE_URL}`입니다.
- **구체적 실패 시나리오**: 이메일 인증이 켜진 Supabase 프로젝트에서 짝꿍 B가 카톡 초대 링크로 가입한 뒤 메일 앱에서 인증 링크를 누르면 새 탭/외부 브라우저로 열립니다. 새 탭에는 `sessionStorage`가 비어 있어 자동 로그인 후 온보딩 2단계에서 초대 코드 입력란이 빈 채로 열립니다.
- **수정 제안**: `pendingInvite`를 `localStorage`(24시간 TTL 포함)에 저장하고, `LoginPage.tsx:38`의 `emailRedirectTo`를 `pendingInvite() ? inviteUrl(pendingInvite()) : appUrl()`로 넘기세요(Supabase Redirect URLs에 `/dulkok/**` 허용).

### 8. 네트워크/쿼리 오류 시 `useGate()`가 영구 빈 화면(`loading`)에 갇힘
- **위치**: `dulkok/src/hooks/data.ts:21-76`, `142-152`, `dulkok/src/components/AppLayout.tsx:15-21`
- **문제**: `useMe()`·`useCouple()`·`useVisits()`가 `q.isError === true`일 때도 `q.data`인 `undefined`를 그대로 반환합니다. `useGate()`는 `!me`를 `'loading'`으로 취급하므로 `AppLayout`이 빈 `<AppFrame />`만 영원히 그립니다.
- **구체적 실패 시나리오**: 지하철 등 오프라인 환경에서 이미 로그인된 사용자가 PWA를 열면 `useMe()`가 1회 재시도 후 실패하고, 스피너·오류 안내·재시도 버튼 없이 완전히 빈 화면에 멈춥니다.
- **수정 제안**: `GateState`에 `'error'` 상태를 추가하고(`useMe`의 `isError` 반영), `AppLayout`에서 "연결이 불안정해 · 다시 시도 / 로그아웃" UI를 보여주세요.

### 9. 서명된 사진 URL(`usePhotoUrl`)의 빈 문자열 50분 캐싱 및 장시간 활성 탭 만료 미대응
- **위치**: `dulkok/src/hooks/data.ts:66-70`, `86-95`
- **문제**:
  1. `usePhotoUrl`이 `signPhotoById(photoId)`가 `null`을 반환할 때 `''`를 돌려주어 React Query가 빈 값을 `staleTime: 50분` 동안 정상 캐시로 고정합니다.
  2. `useVisits`(66행)가 `signPhotoPaths` 실패를 `.catch(() => ({}))`로 삼켜버려, 실패 시 화면의 모든 `<PhotoImg>`가 개별 `signPhotoById`를 동시에 날리는 N+1 요청이 발생합니다.
  3. 서명 URL 유효시간이 1시간(3600초)인데 `refetchInterval`이나 `<img onError>` 재발급 처리가 없어, 포커스 전환 없이 1시간 이상 켜둔 탭에서는 사진이 깨집니다.
- **수정 제안**: `signPhotoById`가 `null`이면 `usePhotoUrl`에서 throw(또는 `staleTime` 단축)하고, `refetchInterval: 50 * 60_000` 또는 `PhotoImg`의 `onError` 시 1회 `invalidateQueries(qk.photoUrl(photoId))`를 붙이세요.

---

## Low

### 10. `AuthProvider` 초기 세션 경합 및 오프라인 로그아웃 버튼 멈춤
- **위치**: `dulkok/src/hooks/auth.tsx:19-30`, `dulkok/src/pages/ProfilePage.tsx:103-107`
- **문제**: `@supabase/supabase-js` v2는 `onAuthStateChange` 구독 직후 `INITIAL_SESSION`을 발행합니다. `getSession()`과 동시에 `lastUserId`를 갱신하면 초기 로드에서 불필요한 `queryClient.clear()`가 호출되거나 느린 `getSession()` 응답이 최신 이벤트를 덮을 수 있습니다. 또한 `ProfilePage.handleSignOut`에 `try/finally`가 없어 오프라인에서 `signOut()`이 실패하면 `'로그아웃 중...'` 상태로 고정됩니다.
- **수정 제안**: `initialized` 플래그로 첫 세션 확정 이후에만 `queryClient.clear()`를 호출하고, `handleSignOut`에 `try/catch/finally`를 두세요.

### 11. `backupRepository.exportAll`에서 만료된 캐시 URL 재시도 없이 사진 누락
- **위치**: `dulkok/src/repositories/backupRepository.ts:19-37`
- **문제**: `queryClient`에 캐시된 서명 URL이 1시간이 지나 만료된 상태에서 백업을 누르면 `fetch(url)`이 400/403(`!res.ok`)을 반환하고, `signPhotoById`로 재서명하지 않은 채 조용히 `null`을 반환해 **일부 사진이 빠진 JSON**이 오류 표시 없이 저장됩니다.
- **수정 제안**: `cached`로 `fetch` 실패 시 `signPhotoById(photoId)`로 한 번 새 URL을 받아 재시도하고, 최종 누락 사진이 있으면 사용자에게 안내하세요.

### 12. SQL/RLS 소소한 방어 강화 포인트
- **위치**: `dulkok/supabase/schema.sql:23, 46, 72, 197-203, 274-276`
- **내용**:
  - `couples.created_by`(23행): `on delete cascade`라서 `partner_a` 계정이 삭제되면 `partner_b`의 공유 기록장 전체가 연쇄 삭제되고 Storage 파일이 고아로 남습니다(`visits.created_by`처럼 nullable + `on delete set null` 권장).
  - `reviews_delete`(276행): `reviews_update`와 달리 `and couple_id = public.my_couple_id()`가 빠져 있습니다(현재는 1인 1커플 고정이라 안전하지만 대칭성·향후 탈퇴 기능 대비 추가 권장).
  - `photos` 체크 제약(72행): `storage_path like couple_id::text || '/' || visit_id::text || '/%'`에 `and storage_path not like '%..%'`를 덧붙이면 경로 순회 문자열 저장을 DB 단계에서도 막을 수 있습니다.
  - `visits.links` 체크 제약(46행): Postgres는 `AND`의 단락 평가(short-circuit)를 보장하지 않으므로 비배열 JSON이 들어올 때 깔끔한 check 오류를 내려면 `case when jsonb_typeof(links) = 'array' then jsonb_array_length(links) <= 5 else false end`가 안전합니다.
  - 함수 권한(197-203행): `my_couple_id()`, `my_slot()`, `touch_updated_at()`도 `revoke all ... from public, anon`으로 `anon` RPC 노출을 닫아두는 편이 깔끔합니다.

### 13. `visitRepository.create`의 중복 전체 목록 조회
- **위치**: `dulkok/src/repositories/visitRepository.ts:247-249`
- **문제**: 기록 생성 후 `await refresh(m.coupleId)`로 React Query 재조회를 트리거한 직후 `await visitRepository.list(m.coupleId)`를 한 번 더 호출해 전체 기록을 2번 조회합니다(`VisitFormPage.tsx:182`는 `created.id`만 사용).
- **수정 제안**: `create`가 `visitId`만 반환하거나 단건 조회로 바꾸면 네트워크 비용이 절반으로 줄어듭니다.

### 14. `JoinPage`의 렌더 중 사이드이펙트 및 이미 연결된 계정의 잔류 코드
- **위치**: `dulkok/src/pages/JoinPage.tsx:5-10`
- **문제**: `rememberInvite(code)`를 `useEffect`가 아닌 렌더 본문에서 직접 호출합니다. 또한 이미 커플에 연결된 사용자가 초대 링크를 열면 아무 안내 없이 `/`로 튕기고, 초대 코드가 스토리지에 남아 같은 브라우저에서 로그아웃 후 다른 계정 가입 시 의도치 않게 자동 입력됩니다.
- **수정 제안**: `useEffect` 안에서 저장하고, `gate === 'ready'`일 때는 `"이미 커플에 연결돼 있어"` 안내를 띄우거나 저장하지 않도록 분기하세요.

### 15. `VisitFormPage`의 `myReview = null` 삭제 경로가 UI에서 도달 불가
- **위치**: `dulkok/src/pages/VisitFormPage.tsx:150-155`, `dulkok/src/components/ReviewEditor.tsx`
- **문제**: `visitRepository.update`와 `VisitFormPage`는 `myReview: null`로 내 후기 삭제를 지원하지만, `ReviewEditor`에서 이미 고른 별점(`rating`)이나 재방문 의사(`revisitIntent`)를 초기화할 수단이 없어 `isDraftEmpty(draft)`가 `true`가 될 수 없습니다.
- **수정 제안**: 수정 모드에서 기존 내 후기가 있을 때 "내 후기 지우기" 버튼을 제공하거나, 의도하지 않은 기능이면 `null` 분기를 정리하세요.

---

## Nit

- **말투 불일치 & 중복 자기 링크** (`dulkok/src/pages/ProfilePage.tsx:95-97, 161, 316`): `'백업 파일을 저장했어요.'`, `'표시할 기념일이 없어요.'`가 존댓말로 남아 있고, `/profile` 상단 `TopBar`에도 `/profile`로 이동하는 `<PartnerSwitcher />`가 그대로 붙어 있습니다.
- **로그인 후 2단 리다이렉트** (`dulkok/src/pages/LoginPage.tsx:20`): 가입 직후 `gate === 'noProfile'`일 때 `/`를 거쳐 `/onboarding`으로 두 번 이동합니다(`gate === 'ready' ? '/' : '/onboarding'`으로 단축 가능).
- **확장자 고정** (`dulkok/src/repositories/visitRepository.ts:156`): Storage 경로에 `.jpg`가 하드코딩되어 있습니다(`resizeImage`가 현재 항상 `'image/jpeg'`를 반환하므로 동작은 문제없지만, 추후 WebP 전환 시 `mimeType`에 맞춰 분기 필요).

---

## 점검 후 문제없음(OK) 확인 항목

- **RLS 재귀 여부**: `my_couple_id()`·`my_slot()`이 `security definer set search_path = ''` + 스키마 명시(`auth.uid()`, `public.couple_members`)로 작성되어 `members_select`·`profiles_select`와 무한 재귀가 발생하지 않습니다.
- **`couples` / `couple_members` 직접 조작 차단**: `revoke insert, update, delete` + `grant update (anniversary_date)`로 클라이언트가 `invite_code`·`created_by`를 바꾸거나 `couple_members`에 임의 삽입하는 경로가 차단되어 있습니다. `couples_touch` 트리거의 `new.updated_at := now()` 역시 Postgres 컬럼 권한 규칙상 정상 동작합니다.
- **`join_couple` 동시 참여 경합**: `select ... where c.invite_code = upper(trim(code)) for update`가 두 사용자의 동시 합류를 직렬화하며, 선행 트랜잭션이 `invite_code = null`로 커밋하면 후행 트랜잭션이 `READ COMMITTED` 재평가로 `target is null`을 받아 안전하게 실패합니다(`unique (couple_id, slot)` + `member_count >= 2` 이중 방어).
- **`gen_invite_code()` 난수·치우침**: 32자 알파벳(`256 % 32 = 0`) + `gen_random_uuid()` 바이트 조합으로 치우침이 없고, 사용된 함수가 모두 `pg_catalog` 소속이라 `set search_path = ''` 환경에서도 정상 동작합니다.
- **Storage 버킷 및 폴더 격리**: 비공개 버킷(`public = false`, 5MB, JPEG/PNG/WebP 제한) + `(storage.foldername(name))[1] = public.my_couple_id()::text`로 타 커플·미연결 사용자(`NULL` 비교 거짓)·버킷 루트 파일 업로드가 모두 차단됩니다.
- **타 파트너 후기 쓰기 차단 및 구 단일유저 흔적 제거**: `reviews_insert`와 `VisitDetailPage`/`VisitFormPage` 모두 내 슬롯만 작성·수정 가능하며, `PartnerSwitcher`는 프로필 이동 배지로 정리되었고 Dexie·`dulkok.currentPartner` 잔재도 깔끔하게 제거되었습니다.
- **SQL 문법**: `supabase/schema.sql` 전체(멱등 `if not exists`, `#variable_conflict use_column`, `supabase_realtime` `do $$` 블록 포함) PostgreSQL 15/16 문법 오류 없음.

---

## Claude 반영 결과 (2026-12-13)

| # | 결과 | 반영 내용 |
|---|---|---|
| 1 | 수정 | `visits`에 `unique (id, couple_id)`를 추가했다. `photos`·`reviews`는 `(visit_id, couple_id)` 복합 FK로 묶었다. `reviews_update`의 with check에 visit 소유 확인을 넣었다. |
| 2 | 이미 수정됨 | `vite.config.ts`에 `base`를 넣었다. Vite가 빌드할 때 index.html의 `/icon.svg`를 `/dulkok/icon.svg`로 바꿔 주는 것을 `dist/index.html`에서 확인했다. manifest는 상대 경로로 바꿨다. 워크플로에서 `404.html`을 복사한다. |
| 3 | 수정 | `couples_anniversary` 트리거를 추가했다. insert와 update 모두 `(now() at time zone 'Asia/Seoul')::date`로 검사한다. `ProfilePage`에 `max`를 두고 미래 날짜를 막았다. |
| 4 | 수정 | `uploadPhotos`가 올린 경로를 쌓아 두고, 실패하면 전부 지운다. `update`는 업로드에 성공한 뒤에만 빠진 기존 사진을 지운다. |
| 5 | 부분 수정 | INSERT·UPDATE는 `couple_id=eq.`(couples는 `id=eq.`) 필터로 구독한다. DELETE는 Supabase가 필터도 RLS도 적용하지 못하고 기본키만 보낸다(replica identity full이어도 RLS가 켜져 있으면 기본키만 온다). 그래서 받은 id가 우리 캐시에 있을 때만 무효화한다. 남의 uuid 기본키가 전달되는 것은 Supabase의 구조적 한계라서 그대로 둔다. replica identity는 바꾸지 않는다. |
| 6 | 수정 | `invite_expires_at`(7일)을 추가했다. `join_attempts` 테이블로 15분에 10번까지만 시도할 수 있다. 틀린 코드에서 예외를 던지면 실패 기록까지 롤백되므로 null을 반환한다. 코드를 다시 받는 `regenerate_invite()` RPC를 추가하고 InviteBanner에 버튼을 넣었다. |
| 7 | 수정 | 초대 코드를 `localStorage`에 24시간 TTL로 저장한다. `emailRedirectTo`에 `inviteUrl(code)`를 넣는다. |
| 8 | 수정 | `GateState`에 `'error'`를 추가했다. `ErrorNotice`(다시 시도·로그아웃)를 보여 준다. |
| 9 | 수정 | 서명 URL이 없으면 throw한다. `useVisits`가 `refetchInterval` 50분으로 목록째 다시 서명한다(사진마다 따로 요청하지 않게). `PhotoImg`의 `onError`에서 한 번만 다시 받는다. 일괄 서명 실패를 더 이상 삼키지 않는다. |
| 10 | 수정 | `getSession`을 없애고 `INITIAL_SESSION`만 사용한다. 첫 세션이 확정된 뒤부터 `clear()`한다. 로그아웃은 try/catch/finally로 감쌌다. |
| 11 | 수정 | 캐시된 URL로 받지 못하면 새로 서명해서 다시 받는다. 못 담은 사진 수를 사용자에게 알려 준다. |
| 12 | 수정 | `created_by`를 nullable + set null로 바꿨다. `reviews_delete`에 couple 확인을 넣었다. 경로에 `..`가 들어가지 못하게 막았다. links 체크를 case로 바꿨다. 도우미 함수의 public·anon 권한을 회수했다. |
| 13 | 수정 | `create`가 id만 반환한다. |
| 14 | 수정 | 코드 저장을 `useEffect`로 옮겼다. 이미 연결된 계정이면 코드를 지우고 안내 화면을 보여 준다. |
| 15 | 수정 | 폼에 "내 후기 지우기" 버튼을 추가했다. |
| Nit | 수정 | 존댓말을 반말로 바꿨다. 프로필 화면에서 자기 자신으로 가는 PartnerSwitcher를 뺐다. LoginPage는 gate에 따라 `/onboarding`으로 바로 보낸다. 확장자를 mimeType에 맞춰 붙인다. |

`npx tsc -b` 결과: 오류 0

---

## Antigravity 재검증 (2026-12-13)

**판정: 통과** (High / Medium 잔여 없음 · `npm run build` 및 `npx oxlint` 오류 0 · 아래 Low 4건 / Nit 2건은 배포 후 선택 개선 사항)

### 집중 검토 항목 확인
1. **`supabase/schema.sql` 빈 프로젝트 최초 실행·문법·순서**:
   - **문제없음**: `visits`의 `unique (id, couple_id)` → `photos`·`reviews` 복합 FK 순서, `join_attempts` 테이블 및 RLS/권한 차단, `check_anniversary` 트리거(`before insert or update of anniversary_date`, KST `(now() at time zone 'Asia/Seoul')::date`), `join_couple`의 `null` 반환(실패 기록 롤백 방지) + `coupleRepository.join`의 `!data` 분기, `regenerate_invite`, `supabase_realtime` `do $$` 루프 모두 PostgreSQL 문법과 실행 순서가 정확합니다.
   - 트리거 함수(`touch_updated_at`, `check_anniversary`)의 `authenticated` 실행 권한 회수도 Postgres는 트리거 생성 시점(`postgres`)에만 실행 권한을 검사하므로 DML 실행에 문제없습니다.
2. **5번 Realtime `DELETE` 처리 판단**:
   - **동의**: Supabase Realtime은 RLS 활성화 테이블의 `DELETE`에 필터·RLS를 적용하지 못하고 `REPLICA IDENTITY FULL`을 켜도 PK만 내려보냅니다. 따라서 `INSERT`/`UPDATE`에 `couple_id=eq.` 필터를 걸고, `DELETE`는 `cached()`의 `id`/`visit_id`/`photoIds` 일치 시에만 무효화하는 방식이 실시간 동기화를 유지하면서 타 커플 삭제로 인한 캐시 무효화 폭풍을 막는 가장 정확한 해법입니다.

### 이번 수정에서 새로 확인된 경미한 사항 (비차단)
- **Low — `supabase/schema.sql:250-255` (`regenerate_invite` 동시성)**: `couple_members` 인원 확인 전 `couples` 행을 `for update`로 잠그지 않아, 짝꿍 B의 `join_couple`과 동시에 실행되면 이미 2명이 된 커플에 새 `invite_code`가 다시 쓰일 수 있습니다(`join_couple`의 `member_count >= 2` + `unique(couple_id, slot)` 덕에 제3자 합류는 여전히 불가능하므로 보안 결함은 아님). `perform 1 from public.couples c where c.id = cid for update;` 한 줄을 인원 확인 앞에 두면 깔끔합니다.
- **Low — `src/components/PhotoImg.tsx:8, 22-27` (`retried` ref 미초기화)**: `retried`가 `boolean` ref라 동일 컴포넌트 인스턴스에서 `photoId`가 바뀌거나(예: 상세 라이트박스 전환) 1시간 뒤 새 서명 URL이 다시 만료되면 재시도가 건너뛰어집니다. `retriedUrl = useRef<string | null>(null)`로 마지막 실패 `url`과 비교하는 편이 안전합니다.
- **Low — `src/hooks/data.ts:81` (`useVisits` 일괄 서명 실패 시 빈 화면)**: `signPhotoPaths` 오류를 삼키지 않아 N+1 폭풍은 해소됐지만, Storage만 일시 오류가 나면 `useVisits()`가 `undefined`를 유지해 각 페이지가 오류 안내 없이 로딩 상태에 머뭅니다(추후 사진이 많아지면 50개 단위 청킹 + 부분 실패 허용 검토 권장).
- **Low — `src/components/AppLayout.tsx:100` (`ErrorNotice` 오프라인 로그아웃)**: 오프라인일 때 `supabase.auth.signOut()`(기본 `scope: 'global'`)이 네트워크 오류를 낼 수 있으므로, `signOut`에서 실패 시 `supabase.auth.signOut({ scope: 'local' })`로 폴백하면 오프라인 탈출이 확실합니다.
- **Nit**: `OnboardingPage.tsx:19`가 `BareLayout` 안에서 `ErrorNotice`(`AppFrame` 포함)를 반환해 `AppFrame`이 이중 중첩됩니다. `InviteBanner.tsx:105`의 `status` 문구는 재발급 오류 때도 성공 색상(`text-sage`)으로 표시됩니다.

