## 작업 요약

설정 > 외관 > 사이드바에 "Show the Agents list" 스위치(기기별 설정 `sidebarAgents`, 기본 켜짐)를 추가했습니다.
끄면 사이드바에서 Agents 목록과 그 위 분할선을 그리지 않고, PC 목록이 사이드바 전체를 쓰며 푸터는 아래에 붙은 채로 있습니다. 켜 두면 이전과 같습니다.

## 변경 전후

| 전 (스위치 없음) | 후 (스위치 끔) |
| --- | --- |
| ![데스크톱 사이드바 - 전](https://github.com/user-attachments/assets/4b9538a5-7641-40ff-bf5b-b71f9031a2fc) | ![데스크톱 사이드바 - 후](https://github.com/user-attachments/assets/c8b82b65-0ea9-49d7-94cf-8d7f9aa5155c) |

빨간 박스가 변경 구간입니다. 전에는 Agents 목록(Agents 헤더, 에이전트 행, "+4 resting")이 있던 자리가 후에는 사라졌고, 설정·인박스 푸터는 맨 아래에 그대로 있습니다. 1280x800 라이트 테마, 데모 세션 화면입니다.

## 설정 화면

설정 > 외관 > 사이드바의 "Show the Agents list" 스위치입니다. 빨간 박스가 스위치 행이고, 뒤쪽 사이드바에서 Agents 영역이 보이는지가 갈립니다.

| 켬 (기본값) | 끔 |
| --- | --- |
| ![설정 화면 - 스위치 켬](https://github.com/user-attachments/assets/1de71ce2-e5c2-40e5-bf45-f4e77aece54f) | ![설정 화면 - 스위치 끔](https://github.com/user-attachments/assets/122e180b-d90f-4607-8b61-a43f26dd1c48) |

켠 상태에서는 사이드바 아래쪽에 Agents 목록(Agents 헤더, 에이전트 행, "+4 resting")이 보이고, 스위치를 끄면 그 영역이 사라지고 설정·인박스 푸터만 아래에 남습니다. 1280x800 라이트 테마, 데모 세션이며 스위치를 실제로 눌러 찍었습니다.

## 변경 파일

- `src/lib/settings.ts` — `sidebarAgents` 설정(기본 true, 기기별 저장, `sanitizeSettings` 타입 검사)
- `src/components/MachineSidebar.tsx` — 끄면 Agents 목록과 분할선을 그리지 않음, `is-agents-hidden` 클래스
- `src/components/SidebarSplit.tsx` — 분할선이 사라질 때 공유 사이드바 요소에 남긴 분할 상태(`has-split`, `--split-*`)를 정리
- `src/components/SettingsAppearancePage.tsx` — 스위치 행
- `src/components/Sidebar.css` — 숨김 상태에서 푸터를 아래로 유지
- `src/lib/i18n/settings-access.{ko,ja,zh}.ts` — 번역
- `src/lib/settings.legacy-fixture.ts` — 타입 Omit 목록
- `src/lib/settings.test.ts`, `src/components/MachineSidebar.agentsSwitch.test.tsx` — 테스트
- `changelog.d/sidebar-agents-list-switch.md`

## 검증

- `bun run typecheck` 통과
- `bun test` 설정·conventions·i18n·사이드바·분할 관련 423개 중 422개 통과. 실패 1건은 `app/web` 폴더가 없어서 나는 기존 i18n 테스트이고 이 변경과 무관합니다(`origin/main`에서도 같음).
- 새 테스트: 기본값 켜짐과 기기별 저장·복원, 끈 상태에서 `.agents-sidebar`와 `.sidebar-split`이 없음(Agents 정렬 By state 포함), 분할 위치가 저장된 채 스위치를 끄면 사이드바에 분할 상태가 남지 않음. 마지막 테스트는 `SidebarSplit.tsx`의 정리 코드를 빼면 실패하고 넣으면 통과하는 것을 확인했습니다.
- 데모 세션 프로브(1280x800, 390x844 폰, 라이트): 기본값에서는 `.agents-sidebar` 1개와 `.sidebar-split` 1개가 있습니다. 끈 상태에서는 데스크톱, 폰, Agents 정렬 By state 모두 두 요소가 없고 푸터는 아래에 붙어 있습니다(`footerGap` 0). 설정 화면에서 스위치를 누르면 즉시 반영되고 저장값 `false`가 새로고침 후에도 유지됩니다. 페이지 오류는 없었습니다. 이 프로브는 분할 위치가 저장된 경우를 다루지 않았고, 그 경우는 위 새 테스트가 다룹니다.
- `verify-ui.ts` 전(before) 4셀 PASS (desktop/phone x dark/light)
- 코드 리뷰(`issue-review`, 별도 서브에이전트, 3회): 첫 리뷰의 medium 1건(테스트 없음)과 두 번째 리뷰의 medium 1건(스위치를 끌 때 분할 높이가 남음)을 고쳤습니다. 현재 코드(`aad10f243`)의 마지막 리뷰는 critical 0 / high 0 / medium 0 / low 3입니다.

## 남은 이슈

- (low) 분할선을 드래그한 채 스위치가 꺼지는 드문 경우 PC 목록이 흐려진 채(`will-fold`)로 남을 수 있습니다. 정리 코드에서 `will-fold`도 지우면 막을 수 있습니다.
- (low) Agents 목록을 꺼도 설정에 "Agents order" 행이 그대로 보이고, "Agents under workspaces" 설명의 "The Agents list stays as it is."가 이제 사실과 어긋납니다.
- (low) 첫 실행 안내(`FirstStartHints.tsx`)의 Agents 목록 앵커가 숨김 상태에서는 없어 "Waiting agents first" 단계가 조용히 건너뛰어집니다(깨지지는 않음).
- (low) 이 설정 행에 대한 DESIGN.md 설명이 없습니다(이웃한 `sidebarAgentTree`에는 있음).
- (low) `.gitignore`의 `.issue` 무시 규칙은 이슈 스크립트가 넣은 것으로 이 이슈의 범위 밖입니다.
- 증거 이미지는 데스크톱 라이트 한 장씩입니다. 폰·다크 화면은 프로브 수치로만 확인했고, UI 확인을 구현 세션과 분리한 검증 세션(`verify-ui`)에는 아직 맡기지 않았습니다.
