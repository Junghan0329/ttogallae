# 교차 검증 리포트: 데이트 비용 (`feature/date-cost`, 커밋 `690c7bc`) (2026-12-14)

- **검토 대상**: `git diff main..feature/date-cost` (작업 트리 `C:\Users\junghan\Desktop\ttogallae-cost`, 10개 파일)
- **직접 실행 검증**: `ttogallae-cost/dulkok`에서 `npx tsc -b` (0), `npx oxlint src` (0 errors, 기존 12 warnings 동일 — 신규 경고 0), `npm run build` (0)
- **종합 판정**: **수정 필요 (High 1건 반드시 수정 후 머지 · Low 2건 · Nit 1건)**
  - 전체 구조·DB 스키마·캘린더 합계·개인정보처리방침·시크릿 후기/공유 격리는 매우 깔끔하다.
  - 다만 **`lib/format.ts:23`의 `parseWon` 정규식에 백슬래시가 빠져 `/[^d]/g`로 들어가 있어, 실제 입력칸에 숫자를 한 글자도 칠 수 없고 기존 비용도 수정 저장 시 지워지는 치명적 버그(High 1건)**가 발견됐다. 이 1건은 브랜치 머지 전 반드시 고쳐야 한다.

---

## 1. 파일별 판정

| 파일 | 판정 | 요약 |
|---|---|---|
| `dulkok/src/lib/format.ts` | **수정 필요 (High 1건)** | **`L23`: `text.replace(/[^d]/g, '')` 오타** → `[^\d]`가 아니라 문자 `'d'` 외 전부 제거됨! 숫자 입력 전부 삭제, `'d'` 입력 시 `NaN`, 수정 저장 시 기존 비용 소실. `/\D/g` 또는 `/[^0-9]/g`로 수정 필수. |
| `dulkok/src/repositories/visitRepository.ts` | **통과 (Low 1건)** | `VISIT_SELECT`, `toVisit`, `toRow` 정확. `toRow`에 `Number.isFinite` + `Math.min(..., MAX_COST)` 방어 추가 권장. |
| `dulkok/src/pages/CalendarPage.tsx` | **통과 (Low 1건)** | 월 합계·일 합계 위치와 미입력 시 숨김 처리 깔끔. 같은 날 일부 장소만 비용을 적었을 때 `(N곳 합계)` 표시 정확도 보완 권장. |
| `dulkok/src/pages/VisitFormPage.tsx` | **통과** | `inputMode="numeric"`, 쉼표 표시, 빈칸→`null` 지우기, 0원 공짜 데이트 안내 모두 깔끔 (`parseWon` 수정 시 정상 동작). |
| `dulkok/src/pages/VisitDetailPage.tsx` | **통과** | 날짜 아래 `💸 데이트 비용 45,000원`(있을 때만) 배치·스타일 자연스러움. |
| `dulkok/supabase/schema.sql` | **통과** | `create table` 및 기존 DB용 `alter table ... add column if not exists cost integer check (cost between 0 and 100000000)` 모두 멱등·안전. |
| `dulkok/public/privacy.html` | **통과 (Nit 1건)** | `데이트 비용(적은 경우만)` 문구 충분. 나중에 실제 배포하는 날짜로 시행일(`L49`) 갱신 체크만 추가 권장. |
| `dulkok/src/types.ts`, `dev/demo.ts`, `docs/todo-date-cost-2026-12-14.md` | **통과** | 타입·데모 데이터·적용 절차 문서 모두 명확함. |

---

## 2. 치명적 발견 (High — 머지 전 필수 수정)

### `dulkok/src/lib/format.ts:22-26` — `parseWon` 정규식 오타 (`/[^d]/g`)
- **현재 코드**:
  ```ts
  export function parseWon(text: string): number | undefined {
    const digits = text.replace(/[^d]/g, '')
    if (!digits) return undefined
    return Math.min(Number(digits), MAX_COST)
  }
  ```
- **문제**:
  1. `[^d]`는 숫자가 아니라 **소문자 `'d'`가 아닌 모든 문자**를 지운다. 사용자가 `'45000'`을 입력하면 `digits === ''` → `undefined` → `setCostText('')`가 즉시 지워 버려 **숫자 입력 자체가 불가능**하다.
  2. 영문 `'d'`를 입력하면 `Number('d') === NaN` → `Math.min(NaN, MAX_COST) === NaN` → 입력칸에 `'NaN'`이 표시된다.
  3. 기존에 비용이 저장된 기록(`cost: 23000`, 초기 표시 `'23,000'`)을 수정 화면에서 그대로 저장하면 `parseWon('23,000')`이 `undefined`를 반환해 **저장돼 있던 비용이 `null`로 지워진다**.
  - *(미리보기 캡처에서 `'23,000 원'`이 보였던 이유는 초기 `useState`가 `visit.cost.toLocaleString('ko-KR')`을 직접 넣었기 때문이며, 실제 타이핑/저장 경로를 타면 바로 깨진다.)*
- **제안 코드**:
  ```ts
  export function parseWon(text: string): number | undefined {
    const digits = text.replace(/[^0-9]/g, '')
    if (!digits) return undefined
    return Math.min(Number(digits), MAX_COST)
  }
  ```
  *(추가로 `parseWon('45,000') === 45000`, `parseWon('0') === 0`, `parseWon('abc') === undefined`, `parseWon('999999999') === 100_000_000` 단위 테스트를 브랜치 반영 시 한 번 돌려 두면 안전하다.)*

---

## 3. 요청한 5개 중점 항목별 검증

### 1) 배포 순서 위험 (`VISIT_SELECT`에 `cost` 포함)
- **판정: 현재 전략(브랜치 격리 + DB 먼저 → 머지 → 배포)에 동의**
- 조회(`list`)에만 `cost` 누락 재시도 폴백을 넣더라도, 저장(`create`/`update`) 시 `cost` 컬럼이 없으면 실패하거나 비용이 조용히 버려져 반쪽 상태가 된다. 불필요한 폴백 코드를 넣기보다 표준 Expand→Deploy 순서로 **"SQL 먼저 실행 → 확인 → main 머지 → 배포"**를 문서로 고정하는 편이 훨씬 깔끔하다.
- `docs/todo-date-cost-2026-12-14.md` 1절 끝에 확인용 `select cost from public.visits limit 1;` 한 줄만 추가해 두면 실수 방지 완성도가 더 높아진다.

### 2) 기존 기능 연동 (시크릿 후기 · 공유 글 · 폴라로이드 · JSON 백업 · 공유함 `?fromShared`)
- **판정: 통과**
- **시크릿 후기**: `cost`는 방문 메타데이터로 `maskVisit`과 무관하며 누설 없음.
- **공유 글 (`lib/share.ts`) · 폴라로이드 (`ShareSheet.tsx`)**: 비용을 포함하지 않아 외부 공유 시 사적 지출이 새지 않음.
- **JSON 백업 (`backupRepository.ts`)**: `visits` 전체 객체를 그대로 내보내므로 `cost`가 자동 포함됨(향후 복원 구현 시 그대로 활용 가능).
- **공유함 전환 (`?fromShared=...`)**: `VisitFormPage.tsx:78`에서 빈칸으로 시작, `markVisited` 영향 없음.

### 3) 입력 UX (쉼표 포맷 · 커서 · 아이폰 숫자 키패드 · 0원 · 1억 상한)
- **판정: `parseWon` 수정 후 통과 (Low 1건)**
- **커서 위치**: 숫자 끝에서 이어 입력하는 일반 패턴은 자연스럽고, 중간 자리 수정 시 커서가 끝으로 가는 React controlled input 특성만 있으나 4~6자리 금액에서는 실시간 쉼표 가독성 이점이 커 수용 가능.
- **아이폰 키패드**: `inputMode="numeric"` 단독 적용 적절(쉼표 때문에 `pattern="[0-9]*"`을 안 건 선택이 옳음).
- **0원 처리**: `parseWon('0') === 0` → DB `0` 저장, `sumCost` 포함, `"공짜 데이트"` 안내 문구까지 자연스러움.
- **1억 상한 (Low 보완)**: `visitRepository.ts:134` `toRow`에도 `Number.isFinite(input.cost)`와 `Math.min(Math.round(input.cost), MAX_COST)`를 걸어 두면 혹시 잘못된 숫자가 들어와도 DB CHECK 위반을 원천 차단한다.

### 4) 같은 날 합계 해석 & 월 합계 위치·문구
- **판정: 통과 (Low 1건)**
- 같은 날 여러 장소를 기록해 합산해 보는 해석은 사용자 요청(*"같은 날에 총 데이트 비용도 볼 수 있게"*)에 정확히 부합한다.
- 월 합계 위치(`CalendarPage.tsx:152-157`)와 미입력 달 숨김 처리도 기존 화면과 잘 어우러진다.
- **선택 보완 (Low — `CalendarPage.tsx:327-328`)**: 같은 날 3곳을 갔는데 2곳만 비용을 적은 경우 현재는 `selectedVisits.length`를 써서 `"이날 데이트 비용 (3곳 합계)"`로 표시된다. 실제 비용을 적은 개수(`costCount = selectedVisits.filter((v) => typeof v.cost === 'number').length`)를 세어 `costCount < selectedVisits.length ? `(${costCount}/${selectedVisits.length}곳 합계)` : selectedVisits.length > 1 ? `(${selectedVisits.length}곳 합계)` : ''`로 표시하면 오해가 없다.

### 5) 개인정보처리방침 (`dulkok/public/privacy.html`)
- **판정: 통과 (Nit 1건)**
- `"데이트 비용(적은 경우만)"` 표현이 명확하고, RLS로 두 사람만 열람하며 외부 공유에도 포함되지 않으므로 충분하다.
- *(Nit)*: 나중에 실제 적용·배포하는 날이 `2026년 12월 14일` 이후라면 `privacy.html:49`의 시행일도 함께 갱신할 것을 `todo-date-cost-2026-12-14.md`에 메모해 두면 좋다.

---

## 반영 결과 (클로드)

- **High 반영**: `parseWon` 정규식을 `/[^0-9]/g` 로 고침. 시험 8개 통과 ('45000', '45,000', '4', '', 'abc', '0', 상한 1억, '1 2 3원'), `sumCost` 0원 포함·전부 비면 null 확인.
- **Low 반영**: `toRow` 에 `Number.isFinite` + `Math.min(Math.round(cost), MAX_COST)`.
- **Low 반영**: 같은 날 일부만 비용을 적었으면 `(3곳 중 2곳)`, 전부 적었으면 `(N곳 합계)`.
- **Nit 반영**: `todo-date-cost-2026-12-14.md` 에 배포일 기준 `privacy.html` 시행일 갱신 메모.
- `tsc -b`, `oxlint`, `npm run build` 통과.
