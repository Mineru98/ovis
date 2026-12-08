# RECURSIVE-REVIEW.md — Self-Improving & Anti-Bloat Protocol for `REVIEW.md`

> **목적**: 머지된 PR, 리뷰 결함, 롤백 및 운영 장애에서 얻은 교훈을 `REVIEW.md`에 **재귀적으로 반영**하되, 문서가 무한정 비대해지지 않도록 **엄격한 용량 예산과 압축·가지치기 규칙**을 강제한다.
> **저장소 성격**: Ovis는 herdr 터미널의 브라우저·폰 클라이언트(`src/`, `server/`, `shared/`)를 포크해 CI 없이 로컬 검증과 수동 게시로 운영한다.

---

## 1. 재귀 업데이트 트리거 (When to Run)

모든 PR마다 `REVIEW.md`를 수정하지 않는다. 아래 조건 중 **하나 이상**에 해당할 때만 갱신을 검토한다.

1. **반복·암묵지 결함 발견**: 리뷰 중 `CHANGES_REQUIRED` 또는 `BLOCK`이 발생했고, 그 원인이 코드만 봐서는 알 수 없는 도메인 암묵지·소비자 의존성·숨은 실패 조건이었던 경우
2. **`HIGH` 리스크 상향 또는 사용자 개입**: 위험 등급 분류가 빗나갔거나, 사용자가 `HIGH` PR 승인 과정에서 새로운 정책/경계 기준을 제시한 경우
3. **머지 후 장애 / 롤백 / Forward-Fix**: `STATE: merged` 이후 회귀, 롤백, 또는 긴급 수정 PR이 발생한 경우
4. **기존 규칙의 진부화(Stale)**: `REVIEW.md`에 적힌 경로, 테스트 커맨드, 제약이 실제 코드베이스와 어긋나거나 CI 도구로 대체된 경우

이 저장소 고유의 갱신 신호:

- GitHub Actions 또는 PR 템플릿이 다시 도입되거나 `scripts/check.ts`, `scripts/ci-tests.ts`의 검사 범위가 바뀐 경우
- upstream 코드를 가져오거나 외부 서비스 기본값·릴리스 저장소가 바뀐 경우
- `server/relay/client-floor.ts`, `shared/machines.ts`의 `REMOTE_BUNDLE_VERSION` 절차, 설치기 서명키가 바뀐 경우
- `.claude/skills/verify-*/**`의 검증 대상이나 실행 방법이 바뀐 경우
- 머지 뒤 `test(...)` 후속 PR로 fixture를 고치거나, 릴리스·설치·업데이트를 `fix(...)`로 다시 고친 경우
- `.issue/*/evidence/**`의 알려진 위험이 실제 장애가 되었거나 해소된 경우

**갱신 금지 대상**: 단순 오탈자, 일회성 실수, 이미 Linter/Typecheck/CI가 자동으로 차단하는 규칙은 `REVIEW.md`에 추가하지 않는다.

---

## 2. 무한 증식 방지 및 압축 규약 (Anti-Bloat Rules)

`REVIEW.md`는 매 리뷰마다 컨텍스트 윈도우에 로드되므로 **작고 날카로워야 한다**.

| 규약 | 강제 기준 |
| :--- | :--- |
| **1. 하드 용량 상한 (Hard Cap)** | `REVIEW.md`는 **최대 180줄 / 8,000자**를 초과할 수 없다. 추가 후 85%(약 153줄)를 넘기면 반드시 압축(Compaction)을 먼저 수행한다. |
| **2. 로그식 나열 금지 (Merge & Generalize)** | PR 번호나 날짜별 일기를 계속 덧붙이지 않는다. 동일한 근본 원인을 가진 2개 이상의 사례는 **1개의 일반화된 불변식(Invariant)**으로 병합한다. |
| **3. 도구 이관 및 삭제 (Promote to CI & Prune)** | `REVIEW.md`의 규칙이 Linter, 타입 시스템, 단위/통합 테스트, GitHub Actions 등 **결정론적 코드로 강제되기 시작했다면 즉시 `REVIEW.md`에서 삭제**한다. 현재 게이트는 아래 목록이다. |
| **4. 경로·커맨드 실존 검증 (Decay Check)** | 저장소에서 삭제되거나 이름이 바뀐 파일 경로·테스트 커맨드·모듈을 가리키는 규칙은 정리하거나 최신 경로로 치환한다. |
| **5. 한 줄 압축 포맷** | 새 암묵지 항목은 `[대상/패턴] → [실패 조건/근거] → [필수 규칙]` 형태의 **단일 불릿**으로 작성한다. |

이 저장소의 게이트(GitHub Actions는 없다. 사람이 실행해야 작동한다):

- `bun run check fast`: 생성 타입·테마 최신성, `scripts/typecheck.ts`, 빌드, 단위 테스트
- 단위 테스트에 포함: `*conventions.test.ts`, `scripts/verify-turn-gate.test.ts`, `scripts/verify-pending-lease.test.ts`, `scripts/server-manifest.test.ts`, `server/relay/client-floor.test.ts`
- `bun run check integration`, `bun run check browser`: 별도로 실행해야 한다.
- `.coderabbit.yaml`의 지시는 권고이며 결정론적 게이트가 아니다.
- `AGENTS.md`, `server/AGENTS.md`, `src/AGENTS.md`에 있는 규칙은 `REVIEW.md`에 복제하지 않는다.

---

## 3. 재귀 개선 실행 절차 (Execution Loop)

Orchestrator 또는 리뷰 에이전트는 트리거 조건 충족 시 다음 순서로 `REVIEW.md`를 갱신한다.

1. **신호 수집 (Collect)**:
   - 최근 머지된 PR의 diff, `<!-- dots:review -->` 지적 사항, `<!-- orchestrator:state -->` 메모, 머지 후 Incident/Fix PR을 확인한다.
   - `git log -50 --format='%h %s' --grep='^fix' --grep='^revert' --grep='^test'`
   - `.issue/*/evidence/**`의 PR 본문(Known risks, Remaining issues), 리뷰 JSON, 정정 기록
   - `changelog.d/`, `CHANGELOG.md`, `docs/development.md`, `docs/app-updates.md`, `docs/reviews/`, `.claude/skills/`
2. **암묵지 필터링 (Filter)**:
   - *"이 교훈은 코드만 읽어서는 알 수 없고, 현재 CI가 자동으로 잡지 못하는가?"* → **아니오**면 즉시 중단한다.
3. **병합 및 재구성 (Synthesize & Compact)**:
   - 기존 `REVIEW.md` 섹션(고위험 경계 표, 설계 불변식, 알려진 장애 패턴, 검증 매트릭스) 중 가장 적절한 위치에 병합한다.
   - 중복 표현 제거, 유사 규칙 통합, CI로 이관된 항목 삭제를 통해 **총 줄 수 ≤ 180줄**을 맞춘다.
4. **무결성 검증 (Verify)**:
   - `REVIEW.md` 내 언급된 모든 파일 경로와 테스트 커맨드가 현재 저장소에 실제로 존재하는지 확인한다. 저장소 루트에서 실행한다.
   - 용량: `python3 -I -c 't=open("REVIEW.md",encoding="utf-8").read(); print(len(t.splitlines()), len(t))'`
   - 경로: ``grep -o '`[^` ]*`' REVIEW.md | tr -d '`' | grep / | while read -r p; do [ -n "$(git ls-files -- "$p")" ] || echo "CHECK $p"; done`` (`CHECK` 출력은 외부 이름·API 경로인지 직접 판별한다.)
   - 커맨드: `package.json`의 `scripts`, `scripts/check.ts`의 mode, 인용한 스크립트와 Cargo manifest를 대조한다. 외부 서비스에 닿는 커맨드는 실행해 확인하지 않는다.
   - 하단 `<!-- review:meta -->`의 `LAST_COMPACTED`와 `CYCLE`을 갱신한다.
5. **안전한 반영 (Commit / PR)**:
   - 변경사항이 단순 규칙/문서 보완이면 `LOW`, 고위험 경계(`HIGH` 판정 기준)를 변경하는 경우에는 `MID` 이상 PR로 올려 [dots-review-ops PROMPT.md](https://github.com/Mineru98/dots-review-ops/blob/main/PROMPT.md)의 Review Receipt 규약을 거쳐 병합한다.
   - 커밋과 PR 언어는 `AGENTS.md`를 따른다.

---

## 4. 압축 자가 점검 체크리스트

`REVIEW.md`를 수정하는 PR/커밋은 아래 6가지를 모두 통과해야 한다.

- [ ] 총 줄 수가 **180줄 이하**, 글자 수가 **8,000자 이하**인가?
- [ ] "깨끗한 코드를 작성하라" 같은 모호한 일반론이 아니라 **구체적 실패 조건과 검증 방법**이 적혀 있는가?
- [ ] CI/Linter가 이미 잡는 항목이 중복 기재되어 있지 않은가?
- [ ] 참조하는 경로·스크립트·테스트 커맨드가 현재 HEAD에서 유효한가?
- [ ] `AGENTS.md` 계열과 겹치지 않고 리뷰 관점의 판단 기준만 담았는가?
- [ ] 비밀값, 호스트 이름, 개인정보, 미해결 보안 취약점의 악용 방법이 없는가?
