## 작업 요약

승인 클릭 누락을 재현했고 원인을 찾았습니다. 승인 창의 Approve는 창이 뜬 뒤 500ms 동안 포인터 클릭을 오클릭 방지 가드(`APPROVE_POINTER_GUARD_MS`)로 버립니다. 그런데 그동안 버튼은 바로 눌러도 되는 것처럼 보여서, 이른 클릭이 아무 표시 없이 사라졌습니다. #70 E2E의 클릭은 창이 뜬 뒤 약 550ms에 들어가서 여유가 50ms 정도밖에 없었습니다. 실행이 조금만 빨라도 가드에 걸렸습니다.

수정 후에는 가드가 도는 동안 Approve(첫 가입 창에서는 Allow)에 `aria-disabled="true"`가 붙고 비활성 모양으로 표시됩니다. 가드가 끝나면 다시 그립니다. 가드 판정 자체는 바꾸지 않았습니다. 사람은 아직 누를 수 없다는 것을 볼 수 있고, Playwright는 버튼이 준비될 때까지 기다린 뒤 누릅니다.

## 재현과 결과

같은 스크립트(`.issue/86/evidence/e2e/approval-click.ts`)를 수정 전 `c9c394887`와 수정 후 `e0b21716e`에서 돌렸습니다. 시간은 창이 도착한 때부터 Approve를 누른 때까지입니다.

| 실행 | 수정 전 | 수정 후 |
| --- | --- | --- |
| 일반 실행 10회 | **4회 MISSED** (447 / 485 / 485 / 471ms), 6회 통과 (548~618ms) | **10회 통과** (536~803ms) |
| 이른 클릭 4회 / 3회 | **3회 MISSED** (348 / 144 / 449ms), 1회 통과 (561ms) | **3회 통과** (562 / 594 / 562ms, 준비될 때까지 기다림) |
| 창 도착 순간 Approve | `aria-disabled` 없음, 눌러도 되는 모양 | `aria-disabled="true"`, 흐리게 표시 |

MISSED는 모두 500ms 미만이었고, 500ms를 넘긴 클릭은 모두 서버에 도달했습니다. MISSED 실행의 페이지 트레이스에서는 버튼이 활성이었고 `click`(detail 1)도 발생했지만 `POST /api/relay/pairing`은 나가지 않았습니다.

| 전 | 후 |
| --- | --- |
| ![창이 도착한 순간의 Approve - 수정 전, 눌러도 되는 모양](https://github.com/user-attachments/assets/788f3292-7524-47cb-855b-bccf66e2d293) | ![창이 도착한 순간의 Approve - 수정 후, 흐리게 표시](https://github.com/user-attachments/assets/329596a8-ca8e-4fb5-94c3-d40f3bdb94cb) |

빨간 박스가 변경 구간(Approve 버튼)입니다.

<details>
<summary>수정 전 실패 실행의 화면 (보존본)</summary>

일반 실행 1회차: Approve를 누르고 5초가 지나도 T의 창이 남아 있고, 기기는 승인을 계속 기다립니다.

![수정 전 일반 실행 1회차 - Approve 후에도 남은 T의 승인 창](https://github.com/user-attachments/assets/766f6a4a-1692-47d8-9db8-067317ae57f8)
![수정 전 일반 실행 1회차 - 승인을 기다리는 기기 화면](https://github.com/user-attachments/assets/46ecea80-755a-4ab9-90c9-da08ff88361d)

일반 실행 2·3·6회차의 T 창

![수정 전 일반 실행 2회차 - 남은 T의 승인 창](https://github.com/user-attachments/assets/cb9fd497-7ec3-4c6f-94af-61ff3827f5cf)
![수정 전 일반 실행 3회차 - 남은 T의 승인 창](https://github.com/user-attachments/assets/bebf0fe5-5ba1-4637-90d0-fce4b93a81b3)
![수정 전 일반 실행 6회차 - 남은 T의 승인 창](https://github.com/user-attachments/assets/4b6702d1-308e-4d58-8a14-3d6ef17017df)

이른 클릭 실행

![수정 전 이른 클릭 - 남은 T의 승인 창](https://github.com/user-attachments/assets/54dabd62-1082-403a-ab22-d4dc3288c80b)

</details>

로그와 트레이스 원본(모든 실행의 `run-*.out`, `issue86-e2e.log`), 실행 방법은 `.issue/86/evidence/README.md`에 있습니다. 실행마다 폴더를 따로 두므로 실패한 실행의 증거가 덮어써지지 않습니다.

## 변경 파일

- `src/components/RelayPairingPrompt.tsx` — 포인터 가드가 끝나는 시각을 상태로 두고, 그 전까지 Approve·Allow에 `aria-disabled`를 붙인다. 끝나는 시각에 다시 그린다.
- `src/components/RelayPairingPrompt.css` — `aria-disabled`인 버튼을 `.btn:disabled`와 같은 모양(불투명도 0.55, 기본 커서)으로 그리고 hover 색 변화를 막는다.
- `src/components/RelayPairingPrompt.test.tsx` — 도착 직후 499ms까지 `aria-disabled`, 500ms에 해제, 해제 뒤 클릭 승인, 위로 올라온 창은 다시 `aria-disabled`가 되는지 검사한다. 수정을 빼면 이 테스트가 실패하는 것을 확인했다.
- `changelog.d/approve-not-ready-yet.md`

## 검증

- `bun run check fast` 통과: typecheck, build, unit 27,420 pass / 0 fail. 워크플로 문법 검사는 이 환경에서 건너뛰었습니다.
- `bun test src/components/RelayPairingPrompt.test.tsx` 28 pass
- `scripts/relay-pairing-prompt-regression.ts` 브라우저 회귀 PASS. 키 가드, 더블클릭, 위로 올라온 창, 포커스 이동이 그대로 동작합니다.
- 재현 스크립트 수정 전후 비교는 위 표와 같습니다. 격리된 herdr 테스트 세션과 임시 상태만 사용했습니다.
- 코드 리뷰(독립 서브에이전트): critical 0 / high 0 / medium 0 / low 1

## 남은 이슈

- (리뷰 low) 키보드 가드는 알리지 않습니다. Enter·Space는 창 도착 또는 포커스 진입 뒤 1초 동안 무시되는데, 이번 변경은 500ms 포인터 가드만 표시합니다. 그래서 500ms~1초 사이에 누른 키는 여전히 조용히 무시됩니다. 이슈 범위는 포인터 클릭이라 이번에는 다루지 않았습니다.
- `scripts/relay-shell-browser-qa.ts`와 `scripts/relay-panel-regression.ts`도 Approve를 클릭합니다. 수정 후에는 Playwright가 버튼이 준비될 때까지 기다리므로 같은 누락이 생기지 않을 것으로 보이지만, 두 스크립트를 직접 돌려 보지는 않았습니다.
