## 작업 요약

원격 PC 헬퍼 번들(`remote-v57`)과 포크 소스로 빌드한 Rust PTY 호스트·ACP keeper·launcher 를 upstream 이 아닌 이 프로젝트의 릴리스로 발행했습니다.
`Mineru98/ovis` 는 비공개라 로그인 없는 다운로드가 404 입니다. 그래서 사용자 결정에 따라 바이너리만 담는 공개 저장소 [Mineru98/ovis-releases](https://github.com/Mineru98/ovis-releases) 에 올렸습니다. 코드의 다운로드 주소 전환은 후행 이슈 #23 에서 합니다.

## 변경 전후

화면 변경이 없어 캡처 대신 측정 원본을 남깁니다(`.issue/22/evidence/`).

| 항목 | 전 | 후 |
| --- | --- | --- |
| 이 프로젝트의 릴리스 | 0개 | `Mineru98/ovis-releases` 에 `remote-v57`, `pty-sidecar-78ab134…-f3bb22e…-5fa5c66…`(프리릴리스) |
| remote-v57 manifest | upstream 주소만 있음 | 자산 5개 모두 `Mineru98/ovis-releases` 주소. 로그인 없이 받아 sha256 5/5 일치 |
| PTY 호스트 설치(포크 crate `78ab134`) | upstream 에 이 소스로 빌드한 것이 없어 실패 | 공개 프리릴리스에서 PTY 호스트·ACP keeper·launcher 설치 성공, PTY 자가 점검 exit 0 |
| linux-x64 장비(Ubuntu-i9)에서 번들 | — | manifest 로 받은 번들 sha256 OK, `ovis-server remote --help` OK, herdr 0.9.3, PTY 자가 점검 OK |

원본: `before/releases.txt`, `after/release-verify.txt`, `after/linux-x64-bundle-check.txt`, `after/releases.txt`.

## 변경 파일

- `docs/development.md` — "Publishing remote bundles and Rust binaries" 절. 두 종류 릴리스(`remote-v<N>`, `pty-sidecar-<trees>`)의 빌드·발행·검증 명령과 공개 릴리스 저장소를 적었습니다.

발행한 릴리스(저장소 밖 작업):

- `remote-v57`: upstream 의 `remote-v57` 번들 5개를 sha256 확인 후 바이트 그대로 다시 올렸습니다(사용자 결정). manifest 주소만 바꿨습니다.
- `pty-sidecar-78ab134…`: 포크 main `e49b450` 의 crate 로 직접 빌드했습니다.
  - linux-arm64: 이 PC
  - darwin-universal: MacMini(lipo·codesign)
  - linux-x64: zig 교차 빌드. Ubuntu-i9 에서 실행해 확인했습니다.

## 검증

- 로그인 없이 받은 manifest 와 자산 5개의 sha256 대조: 5/5 OK
- `scripts/pty-sidecar.ts install({ releases: <공개 저장소> })`: PTY 호스트·ACP keeper·launcher 모두 ok, PTY 자가 점검 exit 0
- x86_64 Ubuntu 에서 번들 자가 점검 통과
- `bun test scripts/conventions.test.ts src/conventions.test.ts`: 80 pass / 0 fail
- 코드 리뷰: skipped. 리뷰 대상 파일 0개입니다(ocr 이 `docs/development.md` 를 문서로 제외).

## 남은 이슈

- Windows launcher(`ovis-launcher-windows-x64.exe`)는 Windows PC 에 닿지 않아 빌드하지 못했습니다. 그래서 PTY 프리릴리스의 manifest 는 스크립트(`pty-sidecar.ts manifest`, Windows 자산까지 요구)가 아니라 같은 형식으로 직접 썼고, Windows 항목만 빠져 있습니다. Windows PC 는 플러그인의 Bun launcher 를 그대로 씁니다.
- 비공개 `Mineru98/ovis` 에도 같은 두 릴리스를 먼저 올렸습니다. 로그인 없이 받을 수 없어 쓰지 않습니다. 지울지는 정해 주세요.
- 코드는 아직 upstream 에서 받습니다. 주소 전환은 #23 의 몫입니다.
