## 작업 요약

터미널 렌즈 그리드 우측 상단(여백 `--space-2`)에 저장된 프롬프트 플로팅 버튼(lucide `Archive`)을 추가했습니다. 탭하면 기존 `SavedPromptsDialog`가 열리고, 고른 프롬프트는 전송하지 않습니다. 터치 기기에서는 `putInLine`으로 입력 줄 초안에 넣고, 데스크톱에서는 클립보드에 복사한 뒤 노트로 알립니다.
길게 누르면(0.6 s, 터치·마우스) 그리드 안 어디로든 끌어 옮길 수 있습니다. 위치는 기기별 설정 `terminalPromptButton`에 그리드 비율로 저장하므로 새로고침·크기 변경·회전 뒤에도 그리드 안에 다시 그려집니다.

## 변경 전후

| 전 | 후 |
| --- | --- |
| ![데스크톱 1280x800 터미널 렌즈 - 전](https://github.com/user-attachments/assets/486e5e80-7cb1-48a8-8413-42b569a9bcf9) | ![데스크톱 1280x800 터미널 렌즈 - 후](https://github.com/user-attachments/assets/0c7ab627-9241-4773-85f6-a2283621968f) |
| ![폰 390x844 터미널 렌즈 - 전](https://github.com/user-attachments/assets/3db41936-dea3-4b16-b723-aabad535e292) | ![폰 390x844 터미널 렌즈 - 후](https://github.com/user-attachments/assets/1a947433-9b9b-45fb-9040-d7ebf3f7784e) |

빨간 박스가 변경 구간입니다. 전에는 터미널 그리드에 저장된 프롬프트로 가는 진입점이 없었고, 후에는 그리드 우측 상단에 버튼이 있습니다.

동작 확인(데모 회귀 테스트 캡처):

| 데스크톱: 버튼 → 다이얼로그 | 폰: 끌어 옮긴 버튼 + 입력 줄 초안 |
| --- | --- |
| ![데스크톱에서 버튼으로 연 저장된 프롬프트 다이얼로그](https://github.com/user-attachments/assets/7c962720-1d18-420e-bf0e-86b5a2e4d243) | ![폰에서 길게 눌러 옮긴 버튼과 입력 줄에 들어간 프롬프트](https://github.com/user-attachments/assets/b90e7027-7cea-447f-9153-1b6dd228d6a6) |

캡처 출처는 데모 앱(127.0.0.1)이며, 사용자 herdr 세션은 쓰지 않았습니다.

## 변경 파일

- `src/components/SavedPromptsButton.tsx` / `.css` (신규) — FAB, 길게 누르기·끌기, 끈 뒤 click 억제, 컨텍스트 메뉴·선택·스크롤 차단, 다이얼로그 열기
- `src/lib/promptButtonSpot.ts` (신규) — 위치 비율의 복원·보정, 놓은 자리 → 비율 변환
- `src/components/TerminalViewportTools.tsx` — Jump to bottom과 같은 층에 FAB를 그리고 그리드 영역을 넘김
- `src/components/PaneTerminal.tsx` — view-only·비밀번호 입력 중에는 넘기지 않음. 터치는 `putInLine`, 데스크톱은 복사·노트·터미널 포커스 유지(`toggleDirect`를 쓰지 않음)
- `src/lib/settings.ts` — 기기별 설정 `terminalPromptButton`(기본 `{x:1,y:0}`, `sanitizeSettings` 검사, 별도 저장 키 `ovis:terminal-prompt-button`, 텔레메트리 제외)
- `src/lib/i18n*` — ko/ja/zh 새 문구. "Prompt copied"·"Couldn't copy the prompt"는 터미널도 쓰게 되어 base로 옮김
- 테스트: `src/lib/promptButtonSpot.test.ts`, `src/components/SavedPromptsButton.test.tsx`, `scripts/terminal-prompt-button-demo-regression.ts`
- `DESIGN.md` 항목·AoE 문장 수정, `changelog.d/terminal-saved-prompts-button.md`

## 검증

- `bun test src/lib/promptButtonSpot.test.ts src/components/SavedPromptsButton.test.tsx` — 18 pass. 비율·보정·복원, 탭→열기, 터치·마우스 길게 눌러 끌기, 끈 뒤 click 없음, 두 번째 손가락, 키보드 click, 위치 복원을 다룹니다.
- `bun scripts/terminal-prompt-button-demo-regression.ts` — PASS. 1280x800 마우스에서 우측 상단 표시, 복사·노트·포커스 유지·무전송, 끌기·새로고침 유지, 창 축소 뒤 그리드 안, 채팅 렌즈에서 숨김을 확인합니다. 390x844 터치에서는 입력 줄 초안·무전송, CDP 터치 끌기(스크롤·선택·메뉴 없음), 가로·세로 회전 뒤 그리드 안을 확인합니다. view-only에서는 그리지 않습니다.
- `bun run check fast`: generate·typecheck·build 통과. test:unit은 변경과 무관한 2건이 실패했습니다.
  - `src/lib/i18n.test.ts`의 app/web 테스트: `app/web` 폴더가 없어 main에서도 똑같이 실패합니다.
  - `server/account/device-journal.test.ts`: 병렬 실행에서만 실패하고, 단독으로는 3/3 통과합니다.
- 코드 리뷰(issue-review, 별도 서브에이전트): critical 0 / high 0 / medium 0 / low 4. 1차의 medium(데스크톱에서 고른 뒤 터미널 포커스 유실)과 low(두 번째 손가락)는 `acda35cc1`에서 고쳤습니다.

## 남은 이슈

- (low) 재사용한 다이얼로그 행의 힌트가 "Tap to put it in the message box. Hold to copy it."입니다. 터미널에서는 탭이 데스크톱에선 복사, 터치에선 입력 줄 넣기라서 문구가 정확하지 않습니다.
- (low) 버튼을 그리드 우하단에 놓으면 Jump to bottom을 가릴 수 있습니다.
- (low) 데모 회귀의 "그리드 안" 검사는 그리드 셀 영역이 아니라 터미널 오버레이 층을 기준으로 잽니다.
- (low) view-only 검사가 버튼이 그려질 시점 전에 셀 수 있습니다. 종료된 pane·비밀번호 입력 중 숨김은 브라우저 테스트가 없습니다(게이트는 코드상 `enabled`·`secretActive` 조건).
- 키보드만으로 버튼을 옮기는 방법은 이슈의 범위 밖(후속 질문)입니다.
