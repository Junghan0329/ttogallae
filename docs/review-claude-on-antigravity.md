# 교차 검증: Claude → Antigravity (카카오맵 코드)

대상: `src/lib/kakao.ts`, `src/components/PlaceSearch.tsx`, `src/components/MiniMap.tsx`, `src/pages/MapPage.tsx`

## 지적 사항

| 심각도 | 위치 | 내용 | 실패 시나리오 | 제안 |
|---|---|---|---|---|
| low | `src/pages/MapPage.tsx:102-104` | 핀 z-index를 맞추는 effect의 의존성이 `[selected, gold]`뿐이라, 좌표가 바뀌어 CustomOverlay가 새로 만들어지면(첫 effect 재실행) z-index가 기본값 1로 돌아간다 | 짝꿍이 기록 위치를 고친 순간 내가 그 핀을 선택해 두었다면, 선택된 핀이 다른 핀 아래로 깔린다 | z-index를 생성 옵션에 넣거나 두 번째 effect의 의존성에 `visit.lat, visit.lng`를 추가 |
| nit | `src/pages/MapPage.tsx:435-439` | `<Link>` 안에 `<button>`(PrimaryButton)이 들어 있다 (a 안의 interactive 요소) | 스크린리더가 두 번 읽거나 키보드 포커스가 두 번 멈춘다 | Link에 버튼 스타일 클래스를 직접 주기 |

## 확인했고 괜찮은 것
- SDK 로더: 프로미스 하나만 쓰고, 실패·타임아웃이 나면 초기화해서 다시 시도할 수 있음. `autoload=false` + `kakao.maps.load` 순서도 맞음
- `createPortal`로 감지 안 된 DOM 노드에 그려도 React 이벤트가 정상 동작함 (React가 포털 컨테이너에도 리스너를 단다). `clickable: true`라 핀을 눌러도 지도 클릭으로 처리되지 않음
- 언마운트할 때 `clusterer.removeMarker` / `overlay.setMap(null)`로 정리됨
- `deriveRegion`: 서울 '성수동1가'를 '성수동'으로, 도 단위 '경주시'를 '경주'로 줄이는 것 확인
- 카테고리 매핑: 술집을 FD6보다 먼저 확인하는 것 좋음
- 키가 없거나 SDK를 못 불러올 때 모든 컴포넌트가 안내 문구를 보여주고, MiniMap은 아예 안 그려져서 상세 화면이 깨지지 않음
- 하단 탭 높이(4rem + safe-area)를 피해서 지도 영역을 잡은 것 맞음
