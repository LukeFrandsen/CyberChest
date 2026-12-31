# CyberChest 1.7.0 — Local assistant and evidence review

December 31, 2026 · Version tag `v1.7.0` (commit `8379bde`).

- All 63 selected local tests passed. The local run excluded the existing live Nmap loopback test. It included a real TShark read/write check with generated capture data and tests for privacy, short corrections, project history, draft review, source labels and rejected actions.
- The [desktop preview](https://github.com/LukeFrandsen/CyberChest/actions/runs/52914187304) ran with a disposable project. It checked the settings dialog and saved preferences, reference search, reviewed output, agent approvals, clipboard operations, journal images, dialog exits and responsive layout. The README screenshots are from an earlier 1.7 preview session using a simulated model.
- The [Apple Silicon build](https://github.com/LukeFrandsen/CyberChest/actions/runs/52914884212) passed 62 tests and skipped two live integrations because the hosted Mac lacked Nmap and TShark. It launched the packaged desktop with a simulated Ollama endpoint and a real macOS version diagnostic, checked the bundled setup script, verified the DMG and checked nested signatures on both the packaged and mounted copies.
- The downloaded [Apple Silicon DMG](https://github.com/LukeFrandsen/CyberChest/releases/download/v1.7.0/CyberChest-1.7.0-arm64.dmg) matched the published checksum file and the GitHub asset digest. SHA-256 `b75033f1a3852a362539fbdd2ffc0e3e3f5c0d0476e1d25803191a6c42952af8`.
- This is an ad-hoc signed preview. It lacks Developer ID signing and Apple notarization. Installation on a second end-user Mac remains unverified.

## Local model checks

Five synthetic 4K prompts were run per installed configuration during development on an 8 GB M2 Mac. The questions covered a channel misconception, a missing-evidence follow-up, an exact Journal label, interpreting hardware-port output and a plain-language lookup error. Both configurations use Qwen 3.5 4B. Earlier 8K testing caused memory pressure. New chats on machines with 8 GB or less default to 4K. Existing chats keep their choice.

| Configuration | Median time to reviewed reply | Ollama loaded size | Manual review of last live run |
| --- | ---: | ---: | --- |
| `cyber-assistant-4b:latest` | 4.0 s | 3.16 GB | Five usable answers |
| `huihui_ai/qwen3.5-abliterated:4B` | 10.6 s | 3.16 GB | Four usable answers and one contradiction |

The last live run used commit `f42073a`. The second configuration asked for a reachability total that had already been supplied. Its conclusion that the wireless client count was unknown did not make its explanation correct. The original scoring pattern missed that distinction. We updated the checks and the benchmark, then replayed the ten recorded replies through the release code. Nine were accepted and the known contradiction was withheld when repeated. These examples informed development and are too few to measure accuracy or predict speed. Timing varies with model loading, revisions and memory pressure. Responses can still contain errors.

# CyberChest 1.6.1 — local Apple Silicon build

- 50 tests passed, including five new tests for wireless client questions, follow-ups, scope, argument validation and streamed responses. The existing Nmap fixture used only the loopback address.
- The packaged Electron runtime loaded the app archive and successfully handled an opening question and an adapter follow-up with the installed local model selected. Both answers came from CyberChest's local guidance. The random-target parser check rejected the input before execution.
- After unpacking the local ZIP, deep and strict signature verification passed. The executable setup script and app version were checked. This build uses an ad-hoc signature and has no Apple notarization.
- The local environment lacked disk image services and the desktop harness could not connect to Electron's graphical window. The full GUI workflow and a fresh installation remain unverified.

# CyberChest 1.6.0 — Guided investigations

December 30, 2026 · Version tag `v1.6.0` (commit `0d9a077`).

- All 45 local tests passed on Apple Silicon. Coverage includes old chat migration, retained goals, project isolation, bounded excerpts, split UTF-8 streams, interrupted answers, agent approval, packet summaries and local diagnostic guidance.
- The [desktop preview](https://github.com/LukeFrandsen/CyberChest/actions/runs/52873315391) verified eight dialog close controls, empty form cancellation, Escape in search, native menu roles, real copy and paste in the composer, and terminal selection copy. The harness intercepts menu presentation and invokes clipboard operations on the window. It checks streaming, formatted tables, code highlighting, inert HTML, screenshot handling, journal persistence and layout bounds at three sizes.
- During development we tried synthetic questions on an 8 GB Apple Silicon machine with the installed Qwen 3.5 4B model. Both 4K and 8K context ran, but neither ensured factual answers. In one trial Ollama reported 3.9 GB for the 8K model. Use the 4K setting under Goal if memory is tight.
- We saw incorrect advice about wireless device counts and elevated Homebrew commands. Local checks now cover those particular inputs. In a separate Journal test after narrowing tool descriptions the local response used the correct Save note label. This small sample does not establish general accuracy. Review model suggestions before relying on them.
- The [Apple Silicon workflow](https://github.com/LukeFrandsen/CyberChest/actions/runs/52873650164) passed automated tests and the packaged desktop checks with disposable data, simulated Ollama responses and a real macOS version diagnostic. It checked the setup script and app version, verified the disk image, and verified nested signatures on the original app and its mounted copy.
- The public [DMG download](https://github.com/LukeFrandsen/CyberChest/releases/download/v1.6.0/CyberChest-1.6.0-arm64.dmg) matched both the checksum file and GitHub asset digest. SHA-256 `95028df85d2332efe2ec794fe22d6698c00dc4b95d10d24c9a36ffedcc781a84`.
- This preview is ad-hoc signed. It lacks Developer ID signing and Apple notarization. Installation on a separate end-user Mac remains unverified.

# CyberChest 1.5.0 — Graphite Workbench

December 30, 2026 · Version tag `v1.5.0` (commit `e0f8562`).

- All 36 local tests passed on Apple Silicon. These include checks for duplicate registry entries, generated tool loading, project changes, real TShark file handling and a local macOS diagnostic.
- The [desktop preview](https://github.com/LukeFrandsen/CyberChest/actions/runs/52813872545) exercised six views, file browsing, project evidence, tab navigation, resizing and the terminal and AI panels. We reviewed screenshots from a disposable test project. The layout checks included 1280 × 820, 1024 × 768 and 850 × 550.
- The [Apple Silicon build](https://github.com/LukeFrandsen/CyberChest/actions/runs/52814741193) passed its test suite and ran the desktop regression against the packaged application with a simulated Ollama endpoint and approval dialog. The workflow verified the setup script, disk image and nested signatures on the app and its mounted copy.
- The public DMG download matched both the checksum file and the GitHub asset digest (SHA-256 `07818b6e75e8383d350bcffb5cd92abd46678a08db8a35eab62236f5a579560e`).
- This [preview](https://github.com/LukeFrandsen/CyberChest/releases/tag/v1.5.0) uses ad-hoc signing. Apple notarization, a fresh installation on a separate Mac and live model performance in this build remain unverified.

# CyberChest 1.4.0 — agent and release verification

December 30, 2026 · Version tag `v1.4.0` (commit `7ab9019`).

- Local `npm test`: **34 passed, 0 failed, 0 skipped** on Apple Silicon,
  including real Nmap loopback scan, real TShark capture import/export and
  real macOS version diagnostic. Agent tests cover invalid modes, exact schema,
  single-use approval, project reset, approval/denial logging, traversal,
  symlink/hard-link and sensitive-name rejection, bounded NVD response and
  curated docs. NVD request tests mock the public response; live in-app internet
  behavior depends on user connectivity and API availability.
- The installed local Qwen 4B model produced valid diagnostic and CVE request
  JSON (ordinary JSON fence); parser support for that form was added and tested.
  A subsequent long model request timed out on the 8 GB development machine.
  Manual tool shortcuts provide a deterministic fallback without the model.
- Local GUI test could not connect to Electron inside the restricted execution
  environment; the alternate macOS hosted runner successfully executed the
  packaged AI GUI regression (isolated disposable profile, mocked local model
  and approval dialog, real macOS diagnostic), including screenshot/journal
  persistence, agent modes, approval, result review and activity log.
- [GitHub Actions run 52804965752](https://github.com/LukeFrandsen/CyberChest/actions/runs/52804965752)
  passed dependency install, automated tests, Apple Silicon build, packaged
  desktop smoke, `codesign --verify --deep --strict` against app and mounted DMG,
  `hdiutil verify`, executable bundled setup check, and release publication.
- [Published preview](https://github.com/LukeFrandsen/CyberChest/releases/tag/v1.4.0)
  is not a draft; DMG size 130,358,517 bytes. Published SHA-256 matches the
  separate checksum asset:
  `7fb5671d36ae2971f6c62142595a85aafbd7654f1a40d1e5570cc7e03a46b574`.
- Build is ad-hoc signed and not Apple-notarized. Gatekeeper may require
  per-app approval, as in 1.3.1. Independent installation on an end-user Mac
  and actual live web API response within the packaged app are not yet verified.
  No redesign was applied to the product beyond necessary agent controls.

The reports below are historical evidence.

---

# CyberChest 1.2.0 — project report and deletion verification

Verified December 9, 2026 on macOS Apple Silicon.

- `npm test`: 23 tests passed, none skipped (includes 7 project IPC subtests).
  Covers complete/empty report generation, Markdown/Unicode preservation, stable
  ordering and TOC, unreadable/symlink note rejection, typed-name checks,
  destination safety, cancellation/errors, rename races, failed Trash operations,
  unrelated-project preservation, and stale reads/saves after deletion.
- Desktop workflows cover dirty-note/details protection, modal confirmation and
  Cancel/Escape, cancelled export-before-delete, standalone export, combined
  export/delete, cleared UI, and absence after restart. Existing terminal, note
  persistence, Nmap and live loopback capture regressions remain covered.
- The report picker is adapted to deterministic paths/cancellation through the
  test process inspector; export writes real Markdown files. Combined export/delete
  uses a disposable trash directory in tests. A separate disposable project tests
  the real Electron `shell.trashItem` integration. No real user project is deleted.
- `npm run dist -- --mac --arm64` built the 1.2.0 DMG. The full desktop suite
  also passed against the packaged CyberChest.app. The installer remains unsigned
  and unnotarized.
- Native save-picker interaction and manual recovery from Trash are not automated.
  Linux, Intel macOS, and Windows are untested; Windows remains unsupported.

The 1.1.2 and 1.1.1 reports below are historical evidence.

---

# CyberChest 1.1.2 — regression verification

Verified December 7, 2026 on macOS Apple Silicon using Node and Electron.

- `npm test`: 10 passed, none skipped, including real Nmap loopback scanning and
  real TShark file import/PCAPNG export.
- `npm run test:desktop`: isolated disposable projects; active cwd stays collapsed
  over multiple polls, Tab completes `/bin/ech` to `/bin/echo` through xterm and PTY,
  Restart clears old scrollback and executes commands in a fresh session, note
  search highlights content and clears cleanly, invalid capture recovers, and live
  lo0 packets appear before Stop and remain available afterward.
- `npm run dist -- --mac --arm64` built the 1.1.2 DMG successfully. The same
  desktop suite passed against `dist/mac-arm64/CyberChest.app`, including live
  packets before Stop and retention afterward. Capture startup checks wait for
  readiness and fail rather than silently skipping unavailable capture.
- Existing project/note persistence, duplicate/dirty edit protection, scan errors,
  cancellation, history reuse and full application restart continue to pass.
- Capture uses existing line-buffered TShark fields (`-l -T fields`) and checks
  recording readiness; the demo must select lo0 for loopback. A restricted process
  initially received BPF permission denial; the authorized desktop suite captured
  real loopback packets successfully.

Linux, Intel macOS, Shift+Tab shell-specific bindings, and capture on physical
interfaces are untested. The installer remains unsigned and unnotarized.
The original 1.1.1 verification follows as historical evidence.

---

# CyberChest 1.1.1 — verification report

Verified December 4, 2026 on an Apple Silicon Mac. This report records observed
results and known limits; it does not claim that every input or platform is bug-free.

## Automated regression tests

`npm test`: **10 passed, 0 failed, 0 skipped**. The suite was rerun before publishing.

Coverage includes trusted IPC, note creation/read/edit, duplicate prevention,
external-edit conflicts, path traversal, concurrent JSON mutations, export content
and cancellation, folder-open errors, malformed-project recovery, command parsing,
XML host/port/service parsing, incomplete XML, simulated missing Nmap, a real
loopback scan, and real TShark PCAP import/PCAPNG export. Tool integration tests
explicitly skip if their external executable is unavailable; both tools were
available for this verification.

`git diff --check`: passed.

## Desktop acceptance tests

`npm run test:desktop`: **38 checks passed** in the source app and in the packaged
application launched directly from a read-only mounted DMG. Testing used disposable
project folders, separate from normal user projects. The suite terminates and
relaunches the application to verify persistence.

Checks covered all five navigation views, real terminal commands and shell restart,
directory expansion/collapse and full paths, project/note creation forms, editing,
search, duplicate protection, dirty-project-switch cancellation, cross-project
editor clearing, structured and raw Nmap results, saved command/scan history,
scan-to-journal saving, invalid input, creation-dialog cancellation, failed scans,
scan cancellation, invalid capture filters, and live nonpromiscuous loopback capture
with packet display and a saveable stopped recording. All scan/capture targets
were authorized local loopback targets, including TCP ports 22 and 80.

Reproduce with `npm run test:desktop` in a logged-in graphical session with Nmap,
TShark, and capture permissions. Set `CYBERCHEST_TEST_APP` to the packaged app's
executable to test the distributable. Generated reports/screenshots go into ignored
`test-results/`; they are not required to build or run the app.

## Manual acceptance tests

After installing 1.1.1, the project author confirmed the following worked as
expected. These are user-reported manual results, separate from automated results.

| Manual workflow | Result |
| --- | --- |
| Export a Markdown note and verify the saved contents | Passed |
| Save a packet capture and reopen it | Passed |
| Keep editing when closing an unsaved note | Passed |
| Discard changes when closing an unsaved note | Passed |
| Open the selected project folder in Finder | Passed |

The installed app was updated from 1.1.0 to 1.1.1 so the corrected dialog controls
and Export Markdown button were available during these checks.

## Requirements coverage

The existing project specification lists ten core requirements and four stretch
requirements. Their visible behaviors are covered by the evidence above.

| ID | Behavior | Evidence |
| --- | --- | --- |
| M01 | Desktop workspace | Source and packaged launch |
| M02 | Visible navigation | All tool/workspace views |
| M03 | Local terminal commands | Real PTY commands and restart |
| M04 | Expand/collapse local folders | Root and nested directories |
| M05 | Full selected path | Known folder selection |
| M06 | Nmap scan/output | Loopback TCP 22/80, raw and structured results |
| M07 | Create/save journal | Creation form and Save note button |
| M08 | Journal persistence | Full app exit/relaunch |
| M09 | Edit existing entry | Reopened saved revision |
| M10 | Readable scan errors | Invalid target and controlled missing-executable test |
| S01 | Standalone macOS app | Packaged launch without npm |
| S02 | Journal search | Saved note-content search |
| S03 | Markdown export | Automated content/cancel tests and manual export/file inspection |
| S04 | Scan results in journal | Saved scan text reopened after restart |

Journal entries use the existing portable Markdown format under the user's
Documents/CyberChest/projects folder. Project metadata and saved commands use JSON.
The earlier specification's planned journal JSON/application-data description differs
from this implementation; the tested create/edit/reopen behaviors remain available.

## Build and installer

`npm run dist -- --mac --arm64`: passed with Electron 44.12.1,
electron-builder 26.18.1, and rebuilt node-pty. The DMG mounted with valid checksums,
and its app passed the same 38 desktop checks, including native terminal startup,
loopback scan/capture, and note persistence after restart.

Release artifacts:

- `CyberChest-1.1.1-arm64.dmg`
- `CyberChest-1.1.1-arm64.dmg.blockmap`
- `SHA256SUMS.txt`

DMG SHA-256: `881c68f41de184a7a4e28e5163042a0b6b7aec45e851ba267a789aebfc47c927`.

The package is **unsigned and unnotarized**. macOS Apple Silicon is the verified
release platform. Separate clean-Mac installation/Gatekeeper acceptance, Intel Macs,
and Linux/AppImage were not tested. Windows is unsupported. Nmap and TShark are
external dependencies and are not bundled.

## Dependency audit

Audit snapshot: December 4, 2026.

- `npm audit --omit=dev`: **0 findings** in npm production packages.
- Full `npm audit`: **11 affected development-tool packages** (10 moderate,
  1 high, 0 critical). The high finding is tar; the remaining moderate chain is
  legacy glob through the packaging toolchain.

Electron is declared as a development dependency but its patched 44.12.1 runtime
is bundled. Compatible updates removed the earlier Electron, cross-spawn, fast-uri,
undici, and minimatch findings. The production audit result does not mean the entire
development environment is security-clean.

A tar 8 major override broke the native rebuild API and was removed. The compatible
tar 7 dependency remains; no incompatible override or forced packaging-tool downgrade
is retained. Use trusted source/build inputs. Upstream build-tool compatibility and
advisory remediation remain work for a hardened public distribution.

## Remaining limitations and demonstration

File-picker overwrite/cancellation prompts were not all explicitly confirmed by the
manual tester. Permission-denied capture and forced-kill escalation were not
reproduced live. Signing/notarization and independent clean-Mac testing remain open.

The project author's stated final submission plan is a **15-minute demonstration
video and the GitHub repository link**. The existing requirement IDs provide the
checklist for that demonstration. No additional requirements-document submission is
assumed by this report.

## CyberChest 1.3.0 preview verification

- 28/28 Node automated tests passed on the development Mac, including local
  Nmap loopback and TShark capture fixture tests, project-scoped AI history,
  image attachment validation, storage and export.
- The installed local Qwen 3.5 4B model answered a CyberChest-specific text
  question correctly and identified both colors in a synthetic image.
- The local Electron packaging stage produced an app with version 1.3.0 and
  executable setup script. The disk-image stage was blocked by the environment
  (hdiutil: Device not configured). A GitHub macOS runner builds and verifies the
  preview DMG instead.
- The dedicated graphical AI smoke test could not start Electron in the
  restricted environment. Fresh installation, screenshot paste/preview in the
  actual desktop window and the full setup script on a fresh Mac remain pending.
- The GitHub workflow creates a prerelease after successful builds and DMG checks;
  it does not replace the stable release automatically.


## CyberChest 1.3.1 packaging correction

Both independently downloaded 1.3.0 DMGs matched the published SHA-256 checksum;
however, `codesign --verify --deep --strict` failed on the installed app and on
the mounted DMG (stale signature). Disk image verification alone did not test
the app signature. The 1.3.1 macOS workflow requires both signatures to verify
before publishing. Ad-hoc signing checks integrity, not developer identity or
Apple notarization. Actual installation and GUI verification remain pending.
