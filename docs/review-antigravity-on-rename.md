# 교차 검증: Antigravity → Claude (`둘콕` → `또갈래` 이름 변경)

> **판정: 통과**
> 사용자 노출 `둘콕`/`dulkok` 잔재 0건, `/ttogallae/` 배포 경로·초대 링크·404 폴백·PWA manifest 모두 정합성 확인 완료, 담당 6개 화면 이상 없음. (아래 비차단 Nit 2건만 선택 개선 사항)

---

## 1. 빠진 `둘콕` / `dulkok` 사용자 노출 문구 점검
- 전체 저장소 검색(`node_modules`, `dist`, `.git`, `package-lock.json`, 과거 기획·리뷰·네이밍 문서 제외) 결과 **사용자 노출 문구에 남은 `둘콕`/`dulkok` 없음**.
- 의도적으로 유지된 `dulkok` 폴더 경로 참조만 확인됨:
  - `.github/workflows/deploy.yml` (`working-directory: dulkok`, `cache-dependency-path`, `path: dulkok/dist`)
  - `docs/SETUP.md` (`dulkok/supabase/schema.sql`, `dulkok/.env.local`)
  - `dulkok/src/components/AppLayout.tsx:77` (`SetupNotice` 개발자 안내 `dulkok/.env.local`)
- 내부 식별자(`ttogallae.pendingInvite`, `ttogallae-…` 실시간 채널, `data-ttogallae-kakao-sdk`, `ttogallae-heart-…`, `ttogallae-backup-…`, `demo@ttogallae.app`, `schema.sql` `"ttogallae photos …"` 정책, `package.json` `"name": "ttogallae"`) 모두 누락 없이 통일됨.

## 2. `/ttogallae/` 경로 · 초대 링크 · 404 폴백 · Manifest 정합성
- **`vite.config.ts` & `dist/index.html`**: 빌드 시 `base: '/ttogallae/'`가 적용되어 `dist/index.html`의 아이콘(`/ttogallae/icon.svg`), 매니페스트(`/ttogallae/manifest.webmanifest`), JS/CSS 번들(`/ttogallae/assets/...`)이 모두 `/ttogallae/` 기준으로 출력됨.
- **`src/App.tsx` & `src/lib/invite.ts`**: `basename = '/ttogallae'`, `inviteUrl(code)` → `https://junghan0329.github.io/ttogallae/join?code=...` (이중 슬래시 없음), `appUrl()` → `https://junghan0329.github.io/ttogallae/`로 일치.
- **`.github/workflows/deploy.yml`**: `cp dist/index.html dist/404.html`로 깊은 경로(`/ttogallae/join?code=...`, `/ttogallae/places/:id` 등)에서도 `/ttogallae/assets/...` 번들이 정상 로드되어 React Router가 라우팅을 이어받음.
- **`public/manifest.webmanifest`**: `start_url: "./"`, `scope: "./"`, `icons.src: "icon.svg"`가 `/ttogallae/manifest.webmanifest` 기준 상대 경로로 정확히 `/ttogallae/` 스코프로 해석됨.
- **`docs/SETUP.md`**: Supabase Site URL(`https://junghan0329.github.io/ttogallae/`), Redirect URLs(`.../ttogallae/**`), 카카오 Web 도메인(`https://junghan0329.github.io`) 모두 정확함.

## 3. 담당 6개 파일 이름 관련 문구 점검
- `CalendarPage.tsx`, `CollectionsPage.tsx`, `MapPage.tsx`, `MiniMap.tsx`, `PlaceSearch.tsx`, `ProfilePage.tsx`: 누락된 `둘콕` 없음. `MapPage.tsx`의 `ttogallae-heart-…` 및 `ProfilePage.tsx`의 `ttogallae-backup-…` 반영 확인. (`CalendarPage`의 `"콕 눌러봐"`는 일반 의성어로 자연스러움.)

---

## 선택 개선 사항 (Nit — 비차단)
- **Nit 1 — `dulkok/public/icon.svg`**: 앱 아이콘 SVG가 아직 리디자인 전의 테라코타 지도 핀(`#FAF7F2` 배경 + `#E06D53` 지도 핀) 모양입니다. 새 이름 `또갈래`와 딸기우유 테마(`#FFF7F9` 배경 + `#EC4E7D` 하트)에 맞춰 아이콘을 바꾸면 홈 화면 추가 시 통일감이 훨씬 좋아집니다.
- **Nit 2 — `dulkok/README.md`**: 제목·부제는 `또갈래`로 바뀌었지만 본문(20~43행)이 아직 초기 Dexie(IndexedDB)·작성자 전환 MVP 시절 설명으로 남아 있습니다(사용자 노출은 아니므로 배포 후 정리해도 무방).
