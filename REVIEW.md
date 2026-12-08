# REVIEW.md — Repository Tacit Knowledge & Review Context

> **목적**: 코드만 읽어서는 알 수 없는 이 저장소의 **암묵지(장애 패턴, 고위험 경계, 설계 불변식, 필수 도메인 검증)**를 리뷰 에이전트(GPT Dots)와 개발자에게 제공한다.
> **예산(Compactness Budget)**: 최대 **180줄 / 8,000자 이하** 유지. 이 파일은 `RECURSIVE-REVIEW.md` 규약에 따라 재귀적으로 병합·압축·가지치기된다.

코드 함정은 `AGENTS.md`, `server/AGENTS.md`, `src/AGENTS.md`를 함께 읽는다. 여기에는 반복하지 않는다.

---

## 1. 리뷰 우선순위 (Review Order)

1. **의도 (Intent)**: PR 요약이 "무엇을 왜 지금 바꾸는지" 명확히 설명하는가?
2. **필요성 (Necessity)**: 문제 해결에 꼭 필요한 변경만 포함했는가? 불필요한 범위 확장은 없는가?
3. **설계 (Design)**: 기존 아키텍처와 인터페이스를 존중하는가? 임시방편("반창고 코드")으로 구조를 훼손하지 않는가?
4. **소비자 및 실패 조건 (Consumers & Failure Modes)**: 변경 대상의 호출처(consumers), 경계 조건, 롤백/복구 가능성을 확인했는가?
5. **검증 (Verification)**: 필수 검사가 이 `HEAD`에서 실제 실행·통과되었는가?

특히 먼저 볼 것: 사용자가 요청하지 않은 터미널 입력, 새 외부 연결, 구버전(폰 앱, 원격 PC, 열린 탭, 실행 중인 supervisor)과의 혼용.

---

## 2. 고위험 경계 및 Blast Radius 매핑

아래 영역을 건드리는 변경은 코드 줄 수와 무관하게 **최소 `MID`, 원칙적으로 `HIGH` 리스크**로 상향 검토한다.

| 영역 / 경로 패턴 | 위험 사유 | 기본 Risk 하한 | 필수 확인 사항 |
| :--- | :--- | :--- | :--- |
| `server/access.ts`, `server/devices.ts`, `server/account/**`, `server/relay/**`, `shared/web-policy.ts` | 터미널 입력 권한, 페어링, CSP | `HIGH` | 거부 경로 테스트, 손상 파일에서 닫힘 유지, 사용자 승인 |
| `server/pending-input.ts`, `server/core/**`, `server/input-guard.ts` | 떠난 화면의 메시지 입력, 중복·조기 Enter | `HIGH` | §4의 모델 검사, 통합 테스트 |
| `server/prompt.ts`, `server/dialogs/**`, `server/approvals/**` | 승인 화면 오독은 원치 않는 명령 승인 | `MID` | 실제 CLI 녹화 fixture, 모르는 화면에서 답하지 않음 |
| `install.sh`, `herdr-plugin.toml`, `scripts/plugin*.ts`, `scripts/server-manifest.ts` | 설치 불능, 설정 손실, 서명 신뢰 | `HIGH` | 신규 설치·업그레이드·중단 후 재실행 |
| `server/updater.ts`, `server/supervisor.ts`, `server/managed.ts`, `server/launch-plan.ts`, `crates/**` | 업데이트가 깨지면 새 업데이트로 복구하기 어렵다 | `HIGH` | 부팅 실패 롤백, 구·신 프로세스 IPC |
| `shared/protocol.ts`, `shared/machines.ts`, `server/relay/client-floor.ts` | 이미 설치된 폰 앱·원격 PC | `HIGH` | 추가형 변경인지, skew 회귀 |
| `src/lib/settings.ts`, `src/lib/preferencesSync.ts`, `shared/preferences.ts`, `server/devices.ts`의 저장 구조 | 구 탭·구 릴리스가 새 데이터를 지움 | `HIGH` | `docs/development.md` Stored-format 규칙 전부 |
| `relay/**`, `push-relay/**` | 외부 인프라, 비용, 모든 연결 절단 | `HIGH` | PC·클라이언트와의 배포 순서 |
| `src/lib/terminalInput/**`, `src/lib/useTerminalMount.ts` | IME·모바일 키보드 입력 중복·유실 | `MID` | 브라우저 회귀, 모바일 증적 |

---

## 3. 설계 불변식 (Architecture & Contract Invariants)

- **포크 독립**: 외부 relay·hosted app·account 서비스는 운영자가 `OVIS_RELAY_URL`, `OVIS_RELAY_APP_URL`, `OVIS_ACCOUNT_SERVICE_URL`로 지정한 때만 쓴다. 릴리스 자산은 Mineru98/ovis-releases에서 받는다.
- **계약 방향**: 구 클라이언트→신 서버(`server/AGENTS.md`)뿐 아니라 신 클라이언트→구 원격 PC 서버도 동작해야 한다.
- **서명 체인**: 설치기는 커밋된 공개키 하나만 믿는다. 매니페스트는 구 reader가 읽어야 하므로 추가 산출물은 별도 서명 문서에 둔다.
- **업데이트 혼용**: 업데이트 중에는 구 supervisor와 신 bridge가 만난다. IPC 메시지는 상대가 모르면 무해하게 무시되도록 더한다.
- **롤백은 코드만 되돌린다**: 두 릴리스가 같은 상태 디렉터리를 쓴다(`docs/development.md`).

---

## 4. 알려진 장애 패턴 및 암묵지 (Known Incident Patterns)

> **작성 규칙**: `[패턴/대상] → [원인/실패 조건] → [필수 규칙]` 형식으로 한 줄로 압축 기록한다. CI/린터로 이미 자동 차단되는 항목은 여기 남기지 않고 삭제한다.

- [CI 없음] → `ee334cd`에서 GitHub Actions와 PR 템플릿을 제거했고 `CONTRIBUTING.md`의 "CI job", 데모 자동 재배포 문구는 낡았다 → 체크 0건을 통과로 보지 말고 `HEAD` SHA와 로컬 실행 결과를 요구한다.
- [기본값·필수 설정 변경] → `check fast`는 contract·브라우저 테스트를 돌리지 않아 fixture 파손이 늦게 드러났다(#47, #80) → `scripts/*-regression.ts`와 `*.contract.test.ts` 소비자를 검색해 해당 검사를 실행한다.
- [입력 대기열 pin] → pin 테스트는 `--record`만 해도 통과해 모델 검증 누락을 못 잡는다 → `.claude/skills/verify-turn-gate/pins.json`, `.claude/skills/verify-pending-lease/pins.json`이 바뀌면 SKILL 문서의 모델 검사 결과와 모델 갱신 여부를 확인한다.
- [upstream 주소 잔존] → `shared/relay-regions.ts`에 upstream 상수가 남아 있고 relay 미지정 때도 `server/relay/service.ts`의 `relay` 값은 `GLOBAL_RELAY`다 → 새 연결 경로는 `named` 여부를 먼저 검사한다.
- [원격 PC의 구 번들] → 새 route 호출에 404 `not_found`가 와서 경고가 떴다(#15, `src/components/ComposerModel.tsx`) → 새 API는 미지원 응답을 조용한 기능 부재로 처리한다.
- [로컬 PC만 구현] → 커스텀 명령이 SSH·relay PC 대화상자에 없었다(#8) → pane·workspace 기능은 원격 PC 경로까지 확인한다.
- [설정 이관] → 사용자가 지운 설정이 다음 실행에서 되살아났고 이관 로직이 `install.sh`와 `scripts/plugin.ts`에 따로 있다(#81) → 두 구현을 함께 고치고 부분 삭제·중단·재실행을 검증한다. 동시 이관은 미직렬화다(#78).
- [`install.sh` 배포] → 사용자는 공개 릴리스 저장소의 사본을 받으며 게시는 별도 작업이다(`.issue/27/evidence/pr-body.md`) → 머지를 배포 완료로 보지 않는다.
- [원격 번들 버전] → 번들 입력(`server/`, `shared/` 등)이 바뀌어도 번호가 같으면 원격 PC는 구 서버를 쓴다. `scripts/release-guards.ts`는 자동 실행되지 않는다 → 릴리스에서 수동 실행하고, 새 `REMOTE_BUNDLE_VERSION` 자산을 앱 릴리스보다 먼저 게시한다(`docs/remote-pcs.md`).
- [Rust crate 변경] → `scripts/check.ts`는 cargo test를 돌리지 않고, 새 소스 트리의 바이너리는 수동 게시해야 설치된다 → cargo test와 `docs/development.md` 게시 절차를 확인한다.
- [launcher 변경] → `server/managed.ts`는 소스 checkout에서 올라온 채 유지된다(`docs/app-updates.md`) → 업데이트만으로 반영된다고 가정하지 않는다.

---

## 5. 필수 검증 및 도메인 테스트 매트릭스

모두 저장소 루트에서 실행한다. 실행하지 않은 검사는 미실행으로 적는다.

| 변경 영역 | 커맨드 / 조건 |
| :--- | :--- |
| 모든 코드 | `bun run check fast` |
| `server/**`, `shared/**` | `bun run check integration` (herdr 필요, 격리 세션) |
| `src/**`, `site/demo/**` | `bun scripts/browser-checks.ts --run`, `bun scripts/verify-ui.ts` (Chrome 필요), before/after 스크린샷 |
| 입력 대기열 | `bun test scripts/verify-turn-gate.test.ts scripts/verify-pending-lease.test.ts`, `.claude/skills/verify-turn-gate/SKILL.md`, `.claude/skills/verify-pending-lease/SKILL.md` |
| wire 계약 | `bun scripts/relay-client-skew-regression.ts` (태그와 저장소 읽기 권한 필요) |
| 원격 PC·SSH | `bun run test:ssh` (로컬 번들 선행) |
| relay | `bun test ./relay`, `bun test ./push-relay` |
| 설치·플러그인 | `sh -n install.sh`, `bun test scripts/plugin.test.ts scripts/install-binary.test.ts` |
| Rust | `cargo test --manifest-path crates/pty-sidecar/Cargo.toml` (바꾼 crate 경로로) |

**임의 실행 금지** (사용자 확인 필요): wrangler 배포, `push-relay/test-push.ts`, 태그 push와 gh release 게시, `.claude/skills/deploy-remote-pc/SKILL.md`, `SSH_TEST_PASSWORD=1`(시스템 계정 생성), 사용자의 실제 herdr 세션을 쓰는 검사.

---

## 6. 리뷰 노이즈 방지 (Do Not Block On)

- `check fast`가 잡는 스타일·import·i18n·생성 파일 최신성은 따로 지적하지 않는다.
- 기능·보안·회귀와 무관한 개인 취향성 리팩토링 제안은 `INFO`로만 남기고 `PASS`를 막지 않는다.
- PR에 포함된 `.issue/*/evidence/**`는 관례다. 비밀값·개인정보가 없으면 범위 이탈로 보지 않는다.
- Windows는 이 포크의 릴리스 자산에서 빠졌다. Windows 실기 QA 부재만으로 차단하지 않는다.
- 테스트 fixture의 upstream 도메인, 남아 있는 삭제된 워크플로·PowerShell 설치기를 언급하는 주석은 실제 동작에 영향이 없으면 `INFO`다.
- 릴리스 커밋의 버전·`CHANGELOG.md` 갱신은 일반 PR의 수정 금지 규칙과 구분한다.

---

<!-- review:meta
LAST_COMPACTED: 2026-12-09
CYCLE: 0
LINE_BUDGET: 180
-->
