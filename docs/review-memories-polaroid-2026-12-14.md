# 교차 검증 리포트: 다음 기능 A 묶음 — 진짜 또 갔다 🔁 · 홈 추억 카드 · 폴라로이드 이미지 (2026-12-14)

- **검토 대상**: `dulkok/src/lib/revisits.ts`, `dulkok/src/hooks/revisits.ts`, `dulkok/src/lib/memories.ts`, `dulkok/src/lib/polaroid.ts`, `dulkok/src/repositories/backupRepository.ts`, `dulkok/src/components/VisitCard.tsx`, `dulkok/src/components/ShareSheet.tsx`, `dulkok/src/pages/VisitDetailPage.tsx`, `dulkok/src/pages/HomePage.tsx`
- **직접 실행 검증**: `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **제외 판단 의견 (한 줄)**: 콕 찌르기(`send-push`/VAPID 미설정)·B 묶음(DB+`privacy.html` 변경)·도장깨기 SVG(경계 데이터 필요)를 이번 무DB 묶음에서 뺀 판단에 **전적으로 동의**한다.
- **종합 판정**: **조건부 통과 (수정 권장 Medium 1건 · 선택 보완 Low/Nit 4건)**
  - Union-Find 재방문 묶기, 추억 카드, 2단계 폴라로이드 공유(iOS 제스처·메모리 해제·시크릿 가림) 모두 설계와 완성도가 매우 높다.
  - 다만 `RevisitHistory`로 **상세 화면(`/places/:id`) → 다른 회차(`/places/:otherId`) 직접 이동**이 처음 생기면서, `VisitDetailPage` 내부 상태(`ReviewSlot` 수정 폼·`Gallery` 슬라이드·스크롤)가 `id` 변경 시 초기화되지 않는 **Medium 1건**이 확인되어 수정을 권장한다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/lib/revisits.ts` | **통과** | 카카오 id 우선 + 이름·동네 정규화 + 다른 카카오 id 2개 이상 시 체인점 분리 가드 + `WeakMap` 캐시 모두 깔끔함. |
| `dulkok/src/hooks/revisits.ts` | **통과** | `useVisits()` 배열 참조 변경(삭제·날짜 수정) 시 `visitChainsOf`가 즉시 재계산됨. |
| `dulkok/src/components/VisitCard.tsx` | **통과** | 2회 이상 방문 시 `🔁 N번째 방문` 배지(compact/기본) 배치 깔끔, 시크릿 마스킹 유지. |
| `dulkok/src/pages/VisitDetailPage.tsx` | **수정 필요 (Medium 1건 · Nit 1건)** | `RevisitHistory` 자체와 시크릿 봉인(`mask(v)` → `🔒`)은 안전. 단, `RevisitHistory` 버튼으로 다른 회차 이동 시 `ReviewSlot`·`Gallery`·스크롤이 초기화되지 않음(아래 상세). |
| `dulkok/src/lib/memories.ts` | **통과 (Low 1건)** | 1순위 N년 전 오늘(2/29 안전)·2순위 90일+ `bothWantRevisit`·날짜 시드 고정 모두 정확. 최신 재방문이 `no`로 바뀐 경우 처리(Low 1건) 참고. |
| `dulkok/src/pages/HomePage.tsx` | **통과 (Nit 1건)** | 미확인 공유 배너 우선, `ttogallae.memoryDismissed` 하루 숨김, 시크릿 누설 없음, 문구 톤 자연스러움. |
| `dulkok/src/lib/polaroid.ts` | **통과 (Nit 1건)** | 1080×1350 레이아웃·cover 크롭·글꼴 1.5초 타임아웃·`ImageBitmap.close()`·`AbortError` 처리·폴백 이모지 모두 탄탄함. |
| `dulkok/src/repositories/backupRepository.ts` | **통과** | `fetchPhotoBlob` 추출·만료 서명 URL 재시도 깔끔. |
| `dulkok/src/components/ShareSheet.tsx` | **통과** | 2단계 생성→공유(iOS 제스처 유지), `makeSeq` 경합 차단, `objectURL` 교체·언마운트 해제, `withReviews` 변경 시 무효화, 시크릿 가린 사본 사용 모두 완벽함. |

---

## 2. 영역별 중점 확인 결과

### ⭐1 진짜 또 갔다 🔁

1. **묶기 규칙 균형**: **통과**
   - 카카오 id 일치 → 이름 달라도 묶음, `이름+동네` 정규화 일치 → 묶음(동네 비면 안 묶음), 같은 이름·동네에 서로 다른 카카오 id ≥ 2개 → 체인점 다른 지점으로 보고 이름 묶기 스킵.
   - 오타나 동네 표기 차이는 보수적으로 분리하되, 거짓 합침(다른 지점을 같은 곳으로 오인)을 막는 방향이 커플 기록장 UX에 가장 적절하다.
2. **시크릿 후기 봉인 누설**: **통과 (누설 0%)**
   - `VisitDetailPage.tsx:392, 408`: `RevisitHistory`가 회차마다 `mask(v)`를 거쳐 `shown.sealedPartner`이면 `🔒`를 표시하므로 다른 회차의 미공개 짝꿍 별점도 새지 않는다.
   - *(Nit)*: 현재 보고 있는 회차에서 `[👀 그냥 미리 볼래]`를 눌러도 `RevisitHistory` 안 "지금 보는 중" 행은 계속 `🔒`로 남는다(안전 방향이라 문제없음).
3. **기록 삭제·날짜 수정 시 번호 재계산**: **통과**
   - `visitRepository.remove`/`update` → `qk.visits` invalidate → React Query가 새 배열 참조 반환 → `visitChainsOf` WeakMap이 새 배열 기준으로 즉시 재계산.
4. **[수정 필요 — Medium] `RevisitHistory`로 다른 회차(`/places/:otherId`) 이동 시 내부 상태 잔류 (`VisitDetailPage.tsx`)**:
   - **원인**: 이전까지는 `/places/:id` 안에서 다른 `/places/:otherId`로 직접 이동하는 버튼이 없었으나, `RevisitHistory`(`L400`)가 `navigate('/places/' + v.id)`를 호출하면 React Router가 `VisitDetailPage` 인스턴스를 언마운트하지 않고 `id`만 바꾼다.
   - **실제 문제**:
     1. 1번째 방문에서 내 `ReviewSlot`의 `[✍️ 내 한 줄 남기기]` 또는 수정(`editing = true`)을 열어 둔 채 `RevisitHistory`로 2번째 방문을 누르면, `ReviewSlot`의 `key={pid}`가 그대로라 **1번째 방문의 `editing`·`draft`가 2번째 방문에 유지**되어 그대로 저장하면 2번째 방문 후기를 잘못 덮어쓸 수 있다.
     2. `Gallery`도 `key`가 없어 이전 방문에서 3번째 사진까지 넘겨 둔 `index`와 가로 `scrollLeft`가 다음 방문에 남는다.
     3. 페이지 중간에서 다른 회차를 눌러도 스크롤이 맨 위로 올라가지 않는다.
   - **제안 코드 (`VisitDetailPage.tsx`)**:
     ```tsx
     // 방법 A (가장 깔끔): ReviewSlot·Gallery 에 visit.id 포함 key 부여 + id 변경 시 스크롤 상단 이동
     useEffect(() => {
       window.scrollTo(0, 0)
     }, [id])
     ...
     <Gallery key={visit.id} photoIds={visit.photoIds} alt={visit.placeName} />
     ...
     <ReviewSlot key={`${visit.id}-${pid}`} pid={pid} ... />
     ```
     *(또는 `VisitDetailPage`를 `export default function VisitDetailPage() { const { id } = useParams(); return <VisitDetailBody key={id} id={id} /> }`로 분리하면 `sharing`·`peekedId`·`prevSealed`·`Gallery`·`ReviewSlot` 전부가 한 번에 초기화된다.)*

---

### ⭐2 홈 추억 카드

1. **시크릿 후기 봉인 누설 여부**: **통과 (누설 0%)**
   - *(Nit 참고)*: `HomePage.tsx:53`의 `MemoryCard`는 `HomePage`의 가린 `visits`가 아니라 `useVisits()` 원본을 직접 부른다. 다만 1순위(`onThisDay`)는 방문일만 보고 후기를 표시하지 않으며, 2순위(`forgotten`)는 `bothWantRevisit(v)`(둘 다 후기를 써야 참)만 쓰므로 **봉인된 짝꿍 후기는 어떤 경로로도 새지 않는다**. 일관성 차원에서 `HomePage`의 가린 `visits`를 prop으로 넘겨도 깔끔하다.
2. **날짜 경계(자정·시간대)**: **통과**
   - `todayYmd()`는 로컬 날짜(`yyyy-MM-dd`), `date-fns`의 `parseISO('YYYY-MM-DD')`도 로컬 자정 기준으로 파싱되어 KST 시간대 어긋남이 없다. `2/29` 평년 미노출도 정확.
3. **문구 톤**: **통과** — `"🕰️ N년 전 오늘"` / `"이날 우리 여기 갔었어 💗"`, `"💭 간 지 N일 됐어"` / `"둘 다 또 가고 싶댔잖아! 다시 가볼까?"` 모두 앱 톤과 잘 어울린다.
4. **선택 보완 (Low — `lib/memories.ts:43-49`)**:
   - 같은 장소에서 1번째 방문(`v1`, 200일 전)은 `둘 다 또갈래`였는데, 2번째 방문(`v2`, 100일 전)에서는 둘 다 `한 번으로 충분`으로 평가가 바뀐 경우, 현재 루프는 `v2`를 건너뛰고 `v1`을 꺼내 `daysSince = 100`으로 제안한다. `if (!bothWantRevisit(latest)) continue`처럼 **가장 최근 방문(`latest`)이 `bothWantRevisit`일 때만** 후보로 넣으면 최신 감정에 더 부합한다.

---

### ③ 폴라로이드 이미지 저장 📸

1. **iOS Safari · iOS PWA 파일 공유/저장 흐름**: **통과**
   - `[폴라로이드 이미지 만들기]` → 미리보기 → `[이미지 공유·저장]` 2단계 분리로 iOS 사용자 제스처(user activation) 만료 문제를 정확히 회피했다.
   - `sharePolaroid`의 `AbortError` → `'cancelled'` 처리로 공유 취소 시 불필요한 다운로드나 모달 닫힘이 일어나지 않는다.
   - `a[download]`가 제한되는 구형 iOS PWA 환경을 대비해 미리보기 `<img>` 아래 `"이미지를 길게 눌러 사진에 저장할 수도 있어"` 안내까지 챙긴 점이 매우 좋다.
2. **메모리 관리 (`ImageBitmap` / `objectURL`)**: **통과**
   - `polaroid.ts:142`에서 `ImageBitmap.close()`, `L41` `loadBitmap` `finally`에서 `revokeObjectURL`, `L207` `downloadPolaroid` 10초 뒤 `revokeObjectURL`, `ShareSheet.tsx:45-56`에서 교체·언마운트 시 `revokeObjectURL` + `makeSeq` 경합 차단까지 누수 경로가 없다.
3. **캔버스 이모지 호환성**: **통과 (Nit 1건)**
   - iOS/Android/macOS/Windows 모두 `sans-serif` 폴백으로 OS 컬러 이모지 폰트가 정상 렌더된다.
   - *(Nit)*: `polaroid.ts:54` `fitText`의 `[...text]`는 다중 코드포인트 이모지(ZWJ·변형 선택자 `❤️` 등)가 정확히 말줄임 경계에 걸릴 때 쪼개질 수 있다. 빈도는 매우 낮지만 `Intl.Segmenter`가 있으면 그래프임 단위로 자르면 완벽하다.
4. **개인정보 측면**: **통과 (문제 없음)**
   - 사용자가 직접 버튼을 누를 때만 기기 브라우저 Canvas에서 생성되며 서버로 전송·저장되지 않는다. `ShareSheet`가 `useVisitMasker()`로 가린 사본을 사용하므로 시크릿 봉인 중인 짝꿍 후기도 이미지에 들어가지 않는다. `privacy.html` 변경 불필요.

---

## 3. 반영 결과 (클로드)

- **Medium 반영**: `VisitDetailPage` 를 `VisitDetailBody key={id}` 로 감싸서, 다시 간 기록끼리 이동하면 후기 수정 폼·초안·사진 위치·미리 보기·공개 감지가 전부 새로 만들어짐. 기록이 바뀔 때만 맨 위로 스크롤.
- **Low 반영**: `pickMemory` 2순위를 "그 장소의 마지막 방문이 둘 다 또갈래" 일 때만 꺼내고, 카드에는 그 마지막 회차를 보여줌. 시험 6개 추가 통과 (마음 바뀜·마지막 회차·후기 반쪽 포함).
- **Nit 반영**: `MemoryCard` 는 홈의 가린 사본을 prop 으로 받음. `fitText` 는 `Intl.Segmenter` 가 있으면 글자(그래핌) 단위로 자름.
- **Nit 유지**: 미리 보기 중 `RevisitHistory` 의 지금 회차 🔒 는 안전한 쪽이라 그대로 둠.
- `tsc -b`, `oxlint`(새 경고 없음), `npm run build`, prettier 통과.
