Related issue: [#2 사이드바 Agents 목록을 숨기는 on/off 설정 추가](https://github.com/Mineru98/ovis/issues/2) (closed after the integration check)

## What changed

- Settings > Appearance > Sidebar has a new **Show the Agents list** switch: the device setting `sidebarAgents`, on by default, kept in its own storage key like the neighbouring sidebar switches.
- Off: the sidebar draws neither the Agents list nor the divider above it. The PCs list takes the whole sidebar and the footer stays at the bottom (`is-agents-hidden`). This holds with Agents order set to By state too.
- `SidebarSplit` now clears the divider position it left on the shared `.sidebar-shell` (`has-split`, `--split-*`) when it unmounts. Without it, a user with a saved divider position who turned the switch off kept the PCs list at the old height until a reload.
- Korean, Japanese and Chinese entries for the new label and description, and a changelog fragment.

| Before | After (switch off) |
| --- | --- |
| ![Sidebar before](https://github.com/user-attachments/assets/4b9538a5-7641-40ff-bf5b-b71f9031a2fc) | ![Sidebar after](https://github.com/user-attachments/assets/c8b82b65-0ea9-49d7-94cf-8d7f9aa5155c) |

The red box marks where the Agents list was. 1280x800, light theme, demo session.

## Design reference

None looked up. The switch follows the existing device-scope sidebar switches in this repository (`sidebarFilter`, `sidebarAgentTree`). `src/AGENTS.md` asks for the widely used coding-agent app a UI change follows; that comparison was not done for this change.

## How it was checked

- `bun run typecheck` passes.
- `bun test` on the settings, conventions, i18n, sidebar and divider tests: 422 of 423 pass. The one failure is the existing i18n test that reads the removed `app/web` folder, and it fails the same on `origin/main`.
- New tests: the default and the per-device storage round trip, no `.agents-sidebar` or `.sidebar-split` while off (also with By state), and no divider position left on the sidebar when the switch is turned off while one is set. The last one fails without the `SidebarSplit` change and passes with it.
- A throwaway browser probe on the demo (1280x800 and 390x844 phone, light): on by default; off removes both elements on desktop and phone, with By state too; the footer stays at the bottom; toggling in Settings applies at once and the stored `false` survives a reload.
- Code review by a separate agent, three rounds. The first two rounds' medium findings (no tests; divider height kept after turning the switch off) are fixed. The last round on the final code found no critical, high or medium issue and three low ones.

## Not done

- Browser evidence is one desktop light pair; phone and dark were checked only by the probe, not by a separate UI verification session (`verify-ui`).
- Low review findings left: a dragged divider that unmounts mid-drag can leave `will-fold` on the PCs list; the Agents order row stays visible while the list is hidden, and the "Agents under workspaces" description still says the Agents list stays as it is; the first-start hint anchored on the Agents list is skipped while it is hidden; no DESIGN.md entry for the switch.
