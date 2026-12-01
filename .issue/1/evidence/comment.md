## 작업 요약

새 워크스페이스·새 탭 대화상자의 에이전트 선택에 Settings → Terminal → **Custom commands** 로 정의한 명령줄이 Shell·에이전트 뒤에 나옵니다. 고르면 Shell pane 을 열고 서버가 저장된 명령줄을 입력·실행합니다. 요청에는 명령줄이 아니라 `command_id` 만 실리고, 서버가 저장된 설정에서 id 로 조회합니다.
설정에는 이름 + 명령줄 편집기(최대 20개)를 추가했고, 기기 간 동기화는 명령 id 단위로 병합합니다. 다른 머신에서는 서버가 `other_machine` 으로 거절하고 클라이언트는 항목을 숨깁니다.

## 변경 전후

에이전트 선택 목록의 끝을 같은 조건(1440x900, 목록 끝까지 스크롤)으로 찍었습니다. 빨간 박스가 변경 구간입니다. 후에는 `pi` 뒤에 Terminal 아이콘의 사용자 정의 명령 두 개가 나옵니다.

| 전 | 후 |
| --- | --- |
| ![에이전트 목록 - 전](https://github.com/user-attachments/assets/aeb2bcea-76b2-49d0-af46-2178447fad72) | ![에이전트 목록 - 후](https://github.com/user-attachments/assets/686cf2b3-adf2-4cce-9609-94756a714d74) |

새로 생긴 설정 편집기입니다(전 화면 없음: 신규 UI).

![설정 편집기 - 후](https://github.com/user-attachments/assets/6048cb34-0b2b-40ab-a992-40139bf16a60)

증거는 데모(가상 세션)에서 찍었고 사용자의 herdr 세션은 건드리지 않았습니다.

## 변경 파일

- `shared/custom-commands.ts` — 설정 타입, sanitize(상한 초과 명령줄은 자르지 않고 버림), id 병합 `rebaseCustomCommands`
- `shared/workspace-lifecycle.ts`, `shared/preferences.ts`, `src/lib/settings.ts` — `command_id`, 공유 설정 `customCommands`
- `server/custom-command.ts`, `server/index.ts`, `server/workspace-routes.ts` — id 로 조회해 새 Shell pane 에 입력, 거절 규칙(agent 와 동시 지정, 다른 머신, 제어 문자)
- `src/components/NewSessionDialog.tsx`, `AgentPicker.tsx`, `src/lib/newSession.ts` — 피커 항목, 요청의 `command_id`, 기억된 선택을 WorktreeDialog 와 분리
- `src/components/SettingsTerminalPage.tsx`, `SettingsDialog.css`, `src/lib/paletteSettings.ts` — 편집기와 팔레트 항목
- `src/lib/preferencesSync.ts` — 명령 단위 병합
- `src/lib/i18n/settings.{ko,ja,zh}.ts`, `DESIGN.md` — 번역 7개, 디자인 항목(VS Code terminal profiles / Zed tasks 참고)

## 검증

- `bun run typecheck` 통과
- `bun test` (shared/custom-commands, server/workspace-routes, NewSessionDialog, SettingsTerminalPage, newSession, preferencesSync, settings, SettingsDialog, i18n, 두 conventions): 517 통과, 1 실패
- 실패 1건은 `src/lib/i18n.test.ts` 의 `app/web` 항목으로, origin/main 에도 없는 디렉터리를 읽는 기존 실패입니다(이 변경과 무관)
- 코드 리뷰(별도 서브에이전트 2회): critical 0 / high 0 / medium 0 / low 8. 1차의 medium 2건(동시 편집 유실, 다른 머신 거절 테스트 없음)은 고쳤습니다
- 실제 herdr 에 명령을 입력하는 E2E 는 하지 않았습니다 (미측정: 이 세션에서 사용자의 herdr 를 쓰지 않는다는 규칙). 입력 호출은 서버 단위 테스트에서 `paneSendText` / `paneSendKeys` 를 가로채 확인했습니다

## 남은 이슈

- 입력 시점: 글과 Enter 를 pane 생성 직후 연달아 보냅니다. 셸이 아직 뜨는 중이면 입력이 씹힐 수 있습니다 (low)
- 입력이 실패하면 대화상자는 "did not start… installed" 라는 에이전트용 문구를 보여 줍니다. `command_id` 를 모르는 예전 브리지는 빈 셸을 열고 성공으로 답합니다 (low)
- 편집기는 이름·명령줄이 비었거나 탭 같은 제어 문자가 있는 행이 대화상자에서 숨겨지는 이유를 알려 주지 않습니다 (low)
- 다른 기기가 지운 명령을 이 기기에서 편집 중이면 삭제가 이깁니다. 합쳐서 20개를 넘으면 이 기기의 새 행이 잘립니다 (low)
- hc 머신이 아닌 원격 머신(ssh·relay·address)은 `other_machine` 이 아니라 그 머신 자신의 설정에서 id 를 못 찾아 `invalid_command` 로 거절됩니다 (low)
- 대화상자의 선택이 주소창 `agent=` 에 들어가지 않으므로, 새로고침하면 사용자 정의 명령 선택은 기억된 값(없으면 Shell)으로 돌아갑니다 (low)
