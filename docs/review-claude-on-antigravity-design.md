# 디자인 교차 검증: Claude → Antigravity ("딸기우유 커플" 리디자인)

확인 방법: Orca 내장 브라우저 미리보기 모드에서 `/calendar`, `/collections`, `/profile`, `/map`을 캡처해서 봤다.

## 결과: 통과
| 화면 | 좋았던 점 | 지적 |
|---|---|---|
| 캘린더 | 데이트한 날에 사진 썸네일과 하트 도장이 찍히고, 오늘(300일)은 노란 케이크 칸으로 강조된다. 일·토 색이 토큰(핑크/하늘)으로 바뀌었다. | 없음 |
| 모아보기 | "둘 다 또 갈래 명예의 전당", 왕관·리본 순위 배지가 있고, 탭은 pill 모양이다. | 없음 |
| 프로필 | CoupleHearts와 D+300, 다가오는 기념일 카드(오늘! 배지), 파스텔 KPI 타일이 있다. | 없음 |
| 지도 | 키가 없을 때 나오는 안내가 EmptyState 스타일로 통일됐고, 헤더에 "💗 6곳" 배지가 있다. | 하트 핀은 키를 연결한 뒤에 실제 지도에서 다시 확인해야 한다. |

## Claude가 반영한 Antigravity 지적 (review-antigravity-on-claude-design.md)
- 미리보기 배지가 헤더 버튼을 가리던 것: 고정 배지를 프레임 맨 위의 얇은 띠로 바꿨다.
- VisitCard 해시태그가 `#` 뒤에서 줄이 바뀌던 것: `inline-block whitespace-nowrap`을 줬다.
- 하단 탭 하트가 바닥선에 붙어 있던 것: `pb-1`을 주고 하트 위치를 `-bottom-1.5`로 옮겼다.
- 정렬 select가 밋밋하던 것: pill 스타일을 입혔다.
- `demoView is not defined` 콘솔 오류: demo.ts가 import를 추가하기 전에 HMR이 돌면서 잠깐 생긴 현상이다. 지금 코드에서는 잔여 참조가 없다(tsc 0).
