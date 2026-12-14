## 작업 요약

preferences.json 의 사본이 저장소보다 뒤처진 상태(64 KB 초과로 빠짐, 쓰기 실패)에서 0.5.20 이 같은 프롬프트를 고치거나 지우면, 다음 시작 때 `takeLegacy` 가 저장소의 더 새 편집을 충돌 없이 덮어썼습니다.
이제 0.5.20 의 변경은 저장소 쪽 프롬프트가 마지막으로 기록한 사본 그대로일 때만 가져옵니다. 저장소에서도 바뀌었다면 0.5.20 버전을 원본 바로 뒤에 별도 프롬프트로 추가해 두 버전을 모두 남기고(사용자가 하나를 지움), 0.5.20 의 삭제는 적용하지 않습니다.
사본이 크기 때문에 쓰이지 않으면 `keepLegacyPrompts` 가 서버 로그에 남깁니다.

## 변경 전후 (재현 테스트)

같은 재현 시나리오 2개를 변경 전 코드와 변경 후 코드에서 돌렸습니다.

| 시나리오 | 전 | 후 |
| --- | --- | --- |
| 사본이 뒤처진 상태에서 0.5.20 이 같은 프롬프트를 편집 | **실패**: 저장소의 새 편집 사라짐 (`["edited under 0.5.20", "notes"]`) | 통과: 두 버전 모두 남음 |
| 사본이 뒤처진 상태에서 0.5.20 이 그 프롬프트를 삭제 | **실패**: 저장소의 새 편집까지 삭제 (`undefined`) | 통과: 저장소 편집 유지 |
| `server/saved-prompts.test.ts` + `server/preferences.test.ts` | 74 pass / 0 fail | 77 pass / 0 fail |

원본 출력: `.issue/123/evidence/before/repro.txt`, `before/baseline.txt`, `after/repro.txt`, `after/tests.txt`

## 완료 기준

- [x] 사본이 뒤처진 상태의 0.5.20 편집이 더 새 편집을 덮지 않고 두 버전이 남음 — 새 테스트 `keeps both versions … (#123)`, 삭제는 `keeps a prompt changed here … (#123)`
- [x] 바뀌지 않은 프롬프트의 0.5.20 편집은 지금처럼 가져옴 — 기존 failed-activation 테스트 통과
- [x] 시작 시 손상된 preferences.json 뒤 롤백 테스트 — `takes what the release rolled back to changed after a start that found preferences.json damaged (#123)`
- [x] 사본이 크기 때문에 빠지면 로그 — 기존 테스트에 로그 단언 추가

## 변경 파일

- `server/saved-prompts.ts` — `takeLegacy` 충돌 판정·별도 프롬프트 추가·삭제 보류, `keepLegacyPrompts` 로그
- `server/saved-prompts.test.ts` — 테스트 3개 추가, 크기 초과 로그 단언
- `changelog.d/saved-prompts-rollback-conflict.md`

## 검증

- `bun test server/saved-prompts.test.ts server/preferences.test.ts` — 77 pass
- `bun run typecheck` — exit 0
- `conventions.test.ts` 전체 — 141 pass, `scripts/changelog-fold.test.ts` — 13 pass
- 코드 리뷰(issue-review): critical 0 / high 0 / medium 0 / low 5

## 남은 이슈

리뷰의 low 지적(이번에는 고치지 않음):
- `preferences.json` 사본은 썼는데 그 직후 기록(note)만 실패한 드문 경우, 바뀌지 않은 프롬프트의 0.5.20 편집도 별도 프롬프트로 추가됩니다. 잃는 것은 없습니다.
- 충돌 로그에 프롬프트 제목이 들어갑니다. id 로 바꾸는 편이 더 안전할 수 있습니다.
- 0.5.20 의 삭제를 건너뛸 때는 로그가 없습니다.
- 목록이 64 KB 를 넘는 동안 "do not fit" 로그가 저장 때마다 반복됩니다.
- 같은 0.5.20 버전을 두 번 추가하지 않는 가드를 직접 타는 테스트가 없습니다(두 번째 시작은 사본이 갱신돼 그 전에 끝남).
- 이슈의 "rollback notes 에 드러내기"는 하지 않았습니다. 서버 시작 로그로 알립니다.
