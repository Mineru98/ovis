## 작업 요약

탭 스트립의 `+` 를 1초 누르고 있으면 셸 탭 대신 New tab with agent 대화상자(`onNewTab`, 메뉴와 같은 경로)를 엽니다.
짧은 클릭은 지금처럼 셸 탭을 바로 열고, 대화상자를 연 누름은 손을 뗄 때 셸 탭을 만들지 않습니다.
slop(8px) 넘게 움직이거나, `+` 밖으로 나가거나, 1초 전에 놓거나, pointercancel 이면 아무것도 열지 않습니다. 보기 전용 `+` 는 무동작입니다.

## 변경 전후

데모 앱 1280x800 light, 같은 조작(`+` 를 1.2초 누른 뒤 놓기)입니다.

| 전 | 후 |
| --- | --- |
| ![+ 1.2초 누르기 - 전: 셸 탭 Tab 3 이 생김](https://github.com/user-attachments/assets/e98cd72a-a19d-43af-b6ee-86945335047a) | ![+ 1.2초 누르기 - 후: New tab 대화상자가 열리고 탭은 늘지 않음](https://github.com/user-attachments/assets/2e8886a4-1cc5-4382-8298-47913c0dadbc) |

빨간 박스가 누른 `+` 와, 후 화면에서 열린 대화상자입니다. 전에는 탭이 2개에서 3개로 늘고 대화상자가 없었고, 후에는 탭이 2개 그대로이고 `New tab · checkout-api` 대화상자가 열립니다.

## 변경 파일

- `src/components/TabStrip.tsx` — `AGENT_TAB_HOLD_MS = 1000`, `+` 의 pointer 누르기 처리(타이머·slop·leave·cancel·놓을 때의 click 무시, 키보드 click 은 그대로 셸 탭), 보기 전용 전환·워크스페이스 변경·언마운트 때 타이머 해제
- `src/components/TabStrip.addHold.test.tsx` — 마우스/터치 hold, 짧은 클릭, 키보드 click, slop·leave·cancel, 보기 전용, hold 도중 보기 전용 전환 (8개)
- `DESIGN.md` — Tab strip 항목에 `+` 누르기 동작 추가 (iPhone Safari 의 `+` 길게 누르기를 따름)
- `changelog.d/tab-strip-plus-hold-agent-tab.md` — Added 항목

## 검증

- `bun test src/components/TabStrip` 23 pass / 0 fail
- `bun run typecheck` 통과, `bun test conventions` 141 pass
- 리뷰 지적으로 추가한 테스트 2개는 수정 전 코드에서 실패하고 수정 후 통과함을 확인
- 코드 리뷰(issue-review, 별도 서브에이전트) 2회: 1회차 medium 1·low 1 → 둘 다 수정, 2회차 critical 0 / high 0 / medium 0 / low 2
- 데모 앱 브라우저 조작으로 전후 확인(탭 수 2→3 vs 2→2, 대화상자 0 vs 1)

## 남은 이슈

- (low) 분할 화면에서 hold 도중 다른 슬롯으로 선택이 옮겨 가면, 타이머가 누를 때 잡은 `onNewTab` 을 불러 다른 슬롯 워크스페이스의 대화상자가 열릴 수 있습니다. 두 번째 손가락·단축키가 필요한 드문 경우라 이번에는 두었습니다.
- (low) 탭 롱프레스와 `+` hold 가 비슷한 로직(타이머·slop·click 무시)을 따로 가집니다. 공용 훅으로 합칠 수 있습니다.
- `+` 의 툴팁에는 hold 안내를 넣지 않았습니다(i18n 문구 추가가 범위 밖).
- 실기기 Android/iOS 터치는 확인하지 않았습니다(컴포넌트 테스트와 헤드리스 Chromium 마우스로 확인).
