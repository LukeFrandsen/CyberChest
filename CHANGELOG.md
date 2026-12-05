# Changelog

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
