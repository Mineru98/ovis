## 작업 요약

설정 > 외관 > 사이드바에 "Show the Agents list" 스위치(기기별 설정 `sidebarAgents`, 기본 켜짐)를 추가했습니다.
끄면 사이드바에서 Agents 목록과 그 위 분할선을 그리지 않고, PC 목록이 사이드바 전체를 쓰며 푸터는 아래에 붙은 채로 있습니다. 켜 두면 이전과 같습니다.

## 변경 전후

| 전 (스위치 없음) | 후 (스위치 끔) |
| --- | --- |
| ![데스크톱 사이드바 - 전](https://github.com/user-attachments/assets/4b9538a5-7641-40ff-bf5b-b71f9031a2fc) | ![데스크톱 사이드바 - 후](https://github.com/user-attachments/assets/c8b82b65-0ea9-49d7-94cf-8d7f9aa5155c) |

빨간 박스가 변경 구간입니다. 전에는 Agents 목록(Agents 헤더, 에이전트 행, "+4 resting")이 있던 자리가 후에는 사라졌고, 설정·인박스 푸터는 맨 아래에 그대로 있습니다. 1280x800 라이트 테마, 데모 세션 화면입니다.

## 변경 파일

- `src/lib/settings.ts` — `sidebarAgents` 설정(기본 true, 기기별 저장, `sanitizeSettings` 타입 검사)
- `src/components/MachineSidebar.tsx` — 끄면 Agents 목록과 분할선을 그리지 않음, `is-agents-hidden` 클래스
- `src/components/SettingsAppearancePage.tsx` — 스위치 행
- `src/components/Sidebar.css` — 숨김 상태에서 푸터를 아래로 유지
- `src/lib/i18n/settings-access.{ko,ja,zh}.ts` — 번역
- `src/lib/settings.legacy-fixture.ts` — 타입 Omit 목록
- `changelog.d/sidebar-agents-list-switch.md`

## 검증

- `bun run typecheck` 통과
- `bun test` 설정·conventions·i18n·사이드바(appLayout, agentTree) 276개 중 275개 통과. 실패 1건은 `app/web` 폴더가 없어서 나는 기존 i18n 테스트이고 이 변경과 무관합니다(`origin/main`에서도 같음).
- 데모 세션 프로브(1280x800, 390x844 폰, 라이트): 기본값에서는 `.agents-sidebar` 1개와 `.sidebar-split` 1개가 있습니다. 끈 상태에서는 데스크톱, 폰, Agents 정렬 By state 모두 두 요소가 없고 푸터는 아래에 붙어 있습니다(`footerGap` 0). By state를 켠 채 스위치를 켜 둔 경우는 이전과 같습니다. 설정 화면에서 스위치를 누르면 즉시 반영되고 저장값 `false`가 새로고침 후에도 유지됩니다. 페이지 오류는 없었습니다.
- `verify-ui.ts` 전(before) 4셀 PASS (desktop/phone x dark/light)
- 코드 리뷰(`issue-review`, 별도 서브에이전트): critical 0 / high 0 / medium 1 / low 2

## 남은 이슈

- (medium) 끈 상태와 저장·복원을 확인하는 자동 테스트가 이 변경에는 없습니다. 위 프로브는 일회성 확인입니다.
- (low) Agents 목록을 꺼도 설정에 "Agents order" 행이 그대로 보이고, "Agents under workspaces" 설명의 "The Agents list stays as it is."가 이제 사실과 어긋납니다.
- (low) 첫 실행 안내(`FirstStartHints.tsx`)의 Agents 목록 앵커가 숨김 상태에서는 없어 "Waiting agents first" 단계가 조용히 건너뛰어집니다(깨지지는 않음).
- 증거 이미지는 데스크톱 라이트 한 장씩입니다. 폰·다크 화면은 프로브 수치로만 확인했고, UI 확인을 구현 세션과 분리한 검증 세션(`verify-ui`)에는 아직 맡기지 않았습니다.
