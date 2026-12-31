# Changelog

## 1.7.0 — Local assistant and evidence review

- Ordinary Wi-Fi questions now reach the selected local model. Remove the fixed answers from the local 1.6.1 build. Label model interpretations, older replies and system notices separately.
- Edit environment, confirmed findings, constraints and attempts in Goal. Recognize short corrections and keep individual project settings separate. Disable prior context without deleting saved chats.
- Search 11 bundled reference notes, see which notes went to the model and inspect optional timing, usage and memory details. New chats on Macs with 8 GB or less start at 4K.
- Check full drafts for repeated advice, unsupported claims, unsafe instructions and unavailable steps. Show progress while the app checks an answer and allow at most one revision. Preserve explicit approvals for agent actions.
- Add a local benchmark with five synthetic questions, desktop coverage for settings and sources, and regression tests for context, evidence, privacy and safety. Model responses can still be wrong.

## 1.6.1 — Wi-Fi guidance and command safety

- Answer common wireless client questions from the first message. Explain where to find the online wireless client list in a router or mesh app.
- Distinguish the Mac's Wi-Fi adapter from other connected devices. Resolve short follow-ups using the latest question, previous reply and pinned goal.
- Suppress random-target suggestions before displaying a generated command. Replace affected replies in older chat views with a warning and exclude them from model history. Existing journal entries and chat files are left intact.
- Reject random target arguments in the Nmap tab before starting a process or passing text to Terminal. The independent terminal remains a user-controlled shell.

## 1.6.0 — Guided investigations

- Keep an editable goal, confirmed findings, next step and status with each local chat. Show recent topic excerpts and keep both ends of long evidence.
- Offer Quick, Guided and Technical replies, 8K and 4K context options, streamed text and labeled partial answers.
- Format Markdown tables, lists, headings, collapsible details and highlighted code locally. Keep HTML, embedded remote images and links inert.
- Summarize displayed packet rows and completed report counts, review selected journal text or saved evidence, and distinguish permission failures from missing commands.
- Add native context menus and explicit close controls. Dismiss empty forms without validating or submitting them.
- Read prior chat files and upgrade their format on save. Keep existing agent approval rules.

## 1.5.0 — Graphite Workbench

- Introduce graphite surfaces, amber accents, unified project selection, open tool tabs and keyboard search.
- Keep the live whole-system tree and add a project evidence browser for journal entries and saved scans.
- Dock the current terminal or open a resizable AI inspector beside the active tool. Keep existing shell, capture, journal and AI state across view changes.
- Centralize trusted tools in a shared catalog and add a generator, lifecycle hooks, developer documentation and workbench regressions.
- Preserve existing project storage, model settings and agent approval boundaries.

## 1.4.0 — 2026-12-30

- Add Assistant, Read-only agent, and Interactive agent permission modes with per-action native approval, expiring one-use proposals, cancellation, scope resets, and project-filtered activity history.
- Execute fixed read-only macOS and installed-tool diagnostics without a shell; review results before sharing them with Ollama.
- Search filenames and preview text in an explicitly selected specific folder; browse saved project notes/scans with bounded, symlink-aware access.
- Research public CVEs/keywords via NIST NVD and discover official documentation links, without external transmission of chat history or screenshots.
- Navigate CyberChest, prepare an exact project-host Nmap scan (manual execution), and inspect visible scan/packet results; draft reports in chat and save them to the journal.
- Include manual tool shortcuts when the small model does not emit a valid proposal; retain screenshot support, setup, and existing data.
- Preserve the 1.3.1 ad-hoc signature verification and add targeted agent regressions.

## 1.2.0 — 2026-12-09

- Export saved project details and every Markdown note as one report with a table of contents.
- Delete projects with exact-name confirmation and recoverable system Trash handling.
- Offer Export, then delete; cancelled/failed exports never delete the project.
- Protect unsaved edits, keep reports outside managed project storage, and clear deleted project state.
- Serialize deletion, saves, report snapshots, and project detail loads to prevent deleted folders reappearing.
- Add report/storage and full desktop regressions, plus final demonstration steps.

## 1.1.2 — 2026-12-07

- Keep the active shell folder manually collapsed across unchanged directory polls.
- Forward Tab and Shift+Tab directly to the native PTY shell completion system.
- Reset the terminal screen and scrollback when restarting the shell.
- Highlight every active search match in a read-only note view above the editor.
- Wait for live capture readiness, preserve trailing output, stop TShark gracefully,
  and identify the selected interface in capture status. Preserve interface choice
  on refresh and default to en0 rather than the ap1 access-point interface on macOS.
- Add desktop regressions for all five reported issues and an explicit loopback demo.


## 1.1.1 — 2026-12-04

### Journal and projects

- Protect unsaved journal edits when switching projects, replacing notes, or closing.
- Keep open notes bound to their owning project; ignore stale project responses.
- Reject duplicate note creation and copies that would overwrite an existing note.
- Detect external note edits, atomically replace saved updates, and serialize project mutations.
- Add title/content search, Markdown export, and saving scan output into the open journal entry.
- Show saved project command/scan history with reuse/view controls.
- Display project-load and folder-open errors.

### Tools and interface

- Make Restart shell terminate the prior shell and start a new one.
- Display structured Nmap hosts, ports, states, services, and versions alongside raw output.
- Detect Nmap in PATH and common install locations; show version or installation guidance.
- Keep failed/cancelled scans from being saved as successful results and terminate cancelled scans.
- Synchronize capture controls with recording availability; confirm capture replacement.
- Allow empty creation dialogs to close through Cancel or the close button.
- Display the full selected filesystem path.

### Tests and distribution

- Add npm regression and isolated desktop acceptance suites.
- Verify the Apple Silicon macOS installer and full-restart journal persistence.
- Add installation, usage, storage, recovery, and verification documentation.
- Update Electron to 44.12.1 and compatible dependencies; remove the unsupported Windows installer target.

### Known limits

- The macOS installer is unsigned/unnotarized; Nmap and TShark are installed separately.
- Intel macOS and Linux packaging are unverified; Windows is unsupported.
- Eleven development-tool audit findings remain (10 moderate, 1 high); the npm production audit has zero findings. See [verification](VERIFICATION.md).

## 1.3.0 (preview)

- Added a local CyberChest-aware Ollama chat tab with project-scoped history,
  screenshot paste/drop/upload and explicit tool-output sharing.
- Added project-local Markdown image attachments, inline evidence previews,
  image-aware journal export, and AI-to-journal workflow.
- Added one-command macOS dependency/model setup and in-app manual setup guide.


## 1.3.1 (preview)

- Fixed invalid stale macOS app signatures by explicitly ad-hoc signing the
  packaged application and adding nested signature checks before release.
- Verify the distributed app again from the mounted DMG; no app data or AI
  features changed. The preview remains unnotarized.
