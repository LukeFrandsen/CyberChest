# CyberChest

A local cybersecurity workspace with a persistent terminal, read-only file browser,
Nmap scanner, packet capture viewer, projects, Markdown journal and a local AI assistant with approved agent tools.

## Download CyberChest 1.7.0 (Apple Silicon preview)

[Download the verified macOS Apple Silicon installer (DMG)](https://github.com/LukeFrandsen/CyberChest/releases/download/v1.7.0/CyberChest-1.7.0-arm64.dmg)

[Release notes and SHA-256 checksum](https://github.com/LukeFrandsen/CyberChest/releases/tag/v1.7.0) · [Build and desktop verification](https://github.com/LukeFrandsen/CyberChest/actions/workflows/macos-release.yml)

Save your notes and fully quit CyberChest with Cmd+Q before updating. Open the DMG,
drag CyberChest into Applications, choose Replace if prompted, then open the app
from Applications. Projects, notes, chats and separately downloaded Ollama model
weights are retained. New users can run the bundled one-command setup below.

The preview workflow verifies the ad-hoc code signature and runs a packaged desktop test before publishing. This preview lacks Developer ID signing and Apple notarization. Gatekeeper
may ask you to approve this specific trusted, verified application in Privacy &
Security. Do not disable Gatekeeper or override a damaged-app warning.

Previous stable release: [1.2.0](https://github.com/LukeFrandsen/CyberChest/releases/tag/v1.2.0).
Do not use the superseded 1.3.0 preview, which had an invalid app signature.
See [changes](CHANGELOG.md) and the [verification report](VERIFICATION.md).

## Graphite Workbench

- Select a project in the top bar. In the sidebar, **Files** browses the computer and tracks the live shell. **Project** opens saved notes, scan previews and the project folder. Browsing the tree does not grant the AI access to anything.
- Use **Cmd+K** to find tools and actions or **Cmd+B** to hide the sidebar. Click the plus button in the tab strip for the same launcher. Closing a tab hides the view and preserves its state. Use each tool's stop control to end an active task.
- Use **Control + backtick** or the top terminal icon to dock the same persistent shell below another tool. Open Terminal in the sidebar to restore it to full size.
- Open **AI** in the top bar for a side inspector, or **AI Assistant** in the sidebar for a full tab. Use **Tools & setup** inside AI for diagnostics, permissions guidance, tool shortcuts, the activity log and setup. The question mark opens the current tool guide.
- Drag the divider between panes, focus it and use the arrow keys, or double-click to reset its size. Widths, dock height and explorer preferences stay local. Narrow windows temporarily collapse the sidebar while the AI inspector is open.
- To build a new tool from source, run `npm run add-tool -- log-viewer "Log viewer"`. See [Adding tools](ADDING-TOOLS.md) for module hooks, UI guidance, and native integration boundaries.

## Supported release

macOS is the primary supported platform (Apple Silicon verified in the development
machine). Linux source support and an AppImage target are provided but are not
release-verified. Windows is not supported; no Windows installer is advertised.
The terminal executes commands with your own account's permissions. Only scan or
capture traffic you are authorized to inspect.

## Install and run

For development, install Node.js 22 or newer, npm, Xcode Command Line Tools on
macOS (or a C++ build toolchain on Linux), then:

```sh
npm ci
npm start
```

The install step rebuilds node-pty for Electron. If terminal initialization fails,
run `npm run rebuild`. Nmap and TShark are external tools and are not bundled.
On macOS install Nmap with `brew install nmap`; install Wireshark from
https://www.wireshark.org/download.html and install its ChmodBPF component for
capture permissions. CyberChest detects common application/Homebrew locations,
including when launched from Finder without your shell's PATH. On Linux install
Nmap and Wireshark/TShark with your distribution's package manager and configure
capture permissions using its instructions. Do not run the entire app as root.

A locally built macOS DMG contains CyberChest.app: drag it to Applications and open
it. Local builds are unsigned and unnotarized; public distribution still needs
Apple signing/notarization and independent installation testing.

## Use

- **Terminal:** run `pwd` and `echo CYBERCHEST_TEST`; Restart shell terminates the
  old shell and clears the screen and scrollback. Tab uses native shell completion. Current folder follows the shell. Select folders or files to display
  their full paths; expanding folders does not execute or modify them.
- **Projects:** create a project, edit its scope and status, open its folder, reuse
  saved Nmap commands, and view saved scan text. Refresh saved history after saves.
- **Nmap:** choose a preset or edit a single Nmap command. Run, cancel, inspect the
  host/port/service table and raw output, and save successful results to a project.
  Nmap may aggregate closed ports; those remain visible in raw output. Output-file
  flags are managed by the app. `sudo nmap` commands are placed in the terminal
  for explicit execution; their output is not tracked by the scan panel.
- **Journal:** select a project, create/open/edit a note, and save with the button
  or Cmd/Ctrl+S. Search titles and saved text, export Markdown, or use “Save to open
  journal entry” after a successful scan. Changing a note's filename creates a copy
  and preserves the original. Duplicate names are rejected. Switching projects,
  replacing a dirty note, and closing a dirty editor ask before discarding edits.
  An external change to an open note blocks overwriting it; copy your edits before
  reopening that note.
- **Wireshark:** select an interface, optionally set a BPF filter, start and stop,
  then save PCAPNG. Open existing captures or search displayed packet text. The
  table retains 10,000 rows; export includes the whole recording. Live capture
  stops at 100 MB or one hour. Save before replacing a capture or closing the app.

## Storage and recovery

Projects are normal folders under `~/Documents/CyberChest/projects` (Electron's
Documents directory), containing `project.json`, `commands.json`, `notes/*.md`,
`scans/*.txt`, and `files/`. Back up that folder. Notes are not auto-saved. Existing
note updates and JSON writes use temporary files and atomic replacement; duplicate
note creation is exclusive. Note saves and project mutations are serialized.
Temporary packet recordings and scan XML are removed during cleanup. The scan
panel preserves human-readable output, while structured XML is used to build its
table. Saved project scans are text files, not replayable scan sessions.

## Tests and packaging

```sh
npm test
npm run test:desktop
npm run dist -- --mac --arm64
# Linux, on Linux (not verified here): npm run dist -- --linux
```

Tests include command parsing, XML parsing, traversal/duplicate/stale-write
protection, concurrent persistence, a loopback Nmap scan, and TShark PCAP-to-PCAPNG
conversion. Tool integration tests explicitly skip when tools are absent. Packaging
includes production dependencies and rebuilds native modules. Build artifacts go
in `dist/`, which is ignored by Git. See the [repository verification report](https://github.com/LukeFrandsen/CyberChest/blob/main/VERIFICATION.md) for actual checks,
limitations, requirements traceability, and release tasks.

The desktop suite launches a real Electron window with disposable projects, runs
loopback scans/capture, checks journal workflows, and relaunches to check persistence.
It needs a logged-in graphical session, Nmap, and TShark capture permissions.
Set `CYBERCHEST_TEST_APP` to a packaged app executable to run the same checks on
the distributable. Reports/screenshots are written to ignored `test-results/`.

## Loopback capture demonstration (1.2.0)

1. Open Wireshark, refresh interfaces, and explicitly select `lo0` (Loopback) on
   macOS (`lo` on Linux). Do not use Wi-Fi for traffic addressed to 127.0.0.1.
2. Set capture filter to `tcp port 22 or tcp port 80`, then Start. Wait for
   **Capturing on lo0** before switching tools. Permission errors require the
   Wireshark ChmodBPF component; starting CyberChest as root is unnecessary.
3. In Nmap, paste this exact command from the original demonstration guide:

   ```sh
   nmap -sT -Pn -p 22,80 127.0.0.1
   ```

4. Run once. Return to Wireshark: packet rows should appear while capture runs.
   Stop; rows remain visible and Save PCAPNG becomes available. Closed ports also
   generate traffic, so no local server is required.

While searching Notes / Journal, open a matching note to see all body matches
highlighted above the editable Markdown. Clear the search to hide this view.
The file tree follows actual directory changes; **Current folder** explicitly
reveals the path after you manually collapse it.

## Final demonstration: report export and project cleanup

1. Select your demonstration project in **Projects**. Save its name, target,
   description, and status (use **Complete** when finished).
2. Add and save at least two notes in **Notes / Journal**.
3. Return to **Projects** and choose **Export project report**. Save the Markdown
   file to Desktop or Documents, outside CyberChest's projects folder. Open it in
   a Markdown viewer or text editor to show the details, table of contents, and
   complete note sections in alphabetical filename order. Export works for any
   project status, including projects with no notes.
4. Demonstrate deletion with a separate disposable project. Choose **Delete
   project**, show the folder path, and type the saved project name exactly.
   **Cancel** or Escape leaves the project and unsaved edits alone.
5. Choose **Export, then delete** to save the report first. Cancelling the save
   dialog or failing to write the report keeps the project. **Delete project**
   skips export and moves the whole project folder to the system Trash.

Reports contain saved project details and all saved Markdown notes. They preserve
note text but do not bundle linked images, attachments, scan files, commands.json,
or packet captures. Keep the project folder separately if you need those files.
Save draft notes and project details before exporting; the app asks you to save
rather than silently leaving out your latest edits.

Deletion moves notes, scans, commands, and files together to Trash. It does not
permanently erase them or free their disk space until you empty Trash. To recover,
move the project folder from Trash back to the projects location shown in the
app, then restart CyberChest.

## CyberChest 1.7.0 preview

### One-command macOS setup

After installing the updated DMG to Applications, open Terminal and run:

```sh
bash /Applications/CyberChest.app/Contents/Resources/setup-macos.sh
```

For a source checkout, run `npm run setup:macos` instead. The script checks for
Homebrew, Nmap, TShark, the macOS capture permission helper, and Ollama; installs
missing components and downloads the 3.3 GB Qwen 3.5 4B community-modified local
model. Internet, sufficient disk space, and possibly macOS administrator approval
are required. If prompted, restart after installing packet capture permissions.
This script is for macOS; Linux setup remains manual. It does not change saved
projects or remove existing models. Source development additionally requires
Node.js 22+, `npm ci` and `npm start`.

### AI Assistant

![AI Assistant showing the investigation goal, a formatted table and numbered steps in a disposable project](docs/assistant-1.7.png)

*Desktop test using a simulated local model response.*

Select a project (optional), open AI Assistant, click Refresh, and choose a local
model. The selected project has a separate saved chat; without a project a private
app-local chat file is used. Chat and screenshots are saved on disk in cleartext;
use New chat to clear that history. By default, chat sends the current app capabilities,
detected Nmap/TShark availability, selected project metadata, and a bounded recent
message window to the local Ollama server at 127.0.0.1:11434. The model receives
no files, screen access, terminal control, or internet access automatically.
Review responses before using commands; a small community-modified model can be
wrong. Only test authorized targets.

- Paste an image into the composer, drag it into the composer, or Add image.
- PNG, JPEG and WebP, up to 6 MB; one image per request for limited memory.
- Select terminal output and click Analyze selection, or use Analyze with AI after
  a completed Nmap scan or Analyze visible packets for a limited displayed packet
  excerpt. These populate a draft; review it and explicitly send.
- Copy code, stop a response, and save a reply (and its preceding screenshot) to an
  open journal note in the same project. Save the note after reviewing.
- **Goal** opens the investigation panel. Edit the objective, environment, confirmed findings, constraints, previous attempts, missing evidence and status. Short first-person comments such as “I already tried Settings” can update attempts or constraints. Check those entries for mistakes. The automatic topic summary shows up to four recent questions. Only you edit confirmed findings.
- **Guided** is the default for plain-language findings and one next step. Use **Quick** for a short answer or **Technical** for depth. Click a Technical details or Glossary section to expand it when provided. The model can still deviate from these instructions.
- **Settings** controls the local model, experience level, length, terminology, context size, project memory, reference lookup, source display and performance details. A project without a saved chat starts at 4K on Macs with at most 8 GB of RAM and 8K otherwise. Existing chats retain their saved choice. Use **Settings → Context window → 4K** to reduce memory use. Short answers have a 384-token cap, Quick up to 512 and other answers up to 1,024 at 4K or 2,048 at 8K.
- Turn off **Use project memory** to exclude prior messages, investigation fields and project metadata from the next model prompt. The chat still saves to disk. Local safety checks can still inspect recent messages. New chat clears the stored conversation and investigation while preserving preferences.
- A progress indicator shows drafting and revision. The complete draft is checked before display. HTML and links inside model output stay inert. A revised, rejected or incomplete reply cannot propose an agent action.
- Chat retains up to 30 messages subject to an attachment size budget. Long inputs use the beginning and end with an omission marker. Only a screenshot attached to the current request is sent. An interrupted answer is labeled and excluded from model history and agent proposals.
- A short opening question can become the editable goal. Back up important projects before upgrading if you plan to reopen them in an older version.
- **Journal → Review selection** and **Project sidebar → Scans → Review in AI** stage text for review. A completed report can include counts from its structured data. Saved reports use a recognized footer if available. Packet summaries count only displayed rows. Terminal selections include only highlighted text. Verify the draft and remove sensitive details before sending.
- Right-click selected text to copy it. Editable areas offer the system editing menu. Review clipboard contents before pasting in Terminal, where a newline may run a command. Use **×** or **Escape** to close an app dialog before submitting.

### Reviewing an answer in 1.7

![Project chat settings and searchable references in the desktop test](docs/ai-settings-1.7.png)

- **AI interpretation** identifies an answer from the selected local model. **CyberChest · System notice** identifies an app message. Older chat entries may have no recorded source.
- In **Settings → Browse local references**, search the bundled notes. When enabled, keyword matching selects up to three notes for a prompt. **Local references supplied** shows which ones the model received. Source URLs are available to copy. The app does no live web search for this feature. A supplied reference does not verify the answer.
- If the reply repeats prior advice, ignores a known constraint or makes a recognized unsupported claim, the app can request one revision. Some unsafe instructions are withheld immediately. A notice explains when a draft was withheld. These checks can miss errors and can also reject a useful response.
- For example, a radio channel describes a frequency. It cannot identify the devices currently connected to Wi-Fi. A hardware-port listing identifies an adapter. A lease or reachability total alone cannot establish wireless membership. If access is unavailable, record it in **Goal → Constraints**.
- **Show performance** adds optional local timing, token counts, generation speed and loaded model size when available. First token measures generation before review. Total includes any revision. Loaded model size comes from Ollama and excludes other memory use.
- Developers can run `npm run benchmark:ai` with Ollama running. It tests the first two installed models sequentially, or supply installed names after `--`. Each run uses five synthetic 4K questions and prints JSON. The score gives 30 points for a factual question, 20 for a constraint, 15 each for following a format and interpreting evidence, 10 for clarity and up to 10 for performance. Withheld replies receive no content points. Use `--show` to inspect the actual answers. Pattern checks are approximate and the questions are too few to estimate general accuracy.

The Nmap tab rejects random targets. Chat hides previously generated suggestions with the random-target option. Review any material copied out of the app separately. These checks do not control commands you type or paste directly into Terminal.

### Optional AI agent (introduced in 1.4.0)

The AI tab defaults to **Assistant** (chat and screenshots only). Switch to
**Read-only agent** to request a limited filename search, read a text preview
inside a specific folder you select, inspect saved notes/scans and currently
visible completed Nmap or packet output, search the NIST NVD public CVE database,
or find official documentation links. **Interactive agent** adds fixed
read-only macOS/tool diagnostics, navigation and Nmap preparation for the exact
single host in the selected project's target field. Nmap basic/quick/service
presets are supported. The agent does not start scans or captures, execute
arbitrary commands, use sudo, or write arbitrary files. You still click Run scan
or operate the terminal manually.

1. Select a project if applicable, open AI Assistant and choose an agent mode.
2. For computer files, click **Choose folder** and select a specific lab/source
   directory, not a system directory, home or broad Documents directory.
3. Ask the model, e.g. "Use a diagnostic to report my macOS version", "List
   project notes", "Research CVE-2024-3094", or "Prepare a quick scan of
   the exact project target." Alternatively open **Tool shortcuts** under
   **Tools & setup** and prepare the action directly, even if Ollama is offline or the
   small model cannot emit a valid proposal.
4. Inspect the action card, click **Review & approve**, then approve the exact
   action in the native dialog. No action runs from model text alone. A proposal
   expires after five minutes and cannot be reused.
5. Review the bounded output. **Add result to prompt** puts it in an editable
   draft; send it to the model only after checking it for private information.
   Ask for an assessment report draft, then use the existing **Save to journal**
   and **Projects > Export** workflow.

The fixed diagnostic list includes macOS version, architecture, memory, disk
space, interface names, and Nmap/TShark/Ollama version checks. Folder reads
reject hidden/sensitive filenames, traversal, symlinks, multi-link files and
binary files; previews are bounded. These guards are defense-in-depth, not an
OS sandbox or content-level secret detector: choose non-sensitive folders and
review all text. The file search is bounded to 3,000 entries, six levels and 60
matches; read previews are limited to text files up to 1 MB. Folder permission
and agent mode reset on project change/restart. A local activity log records
action types, timestamps and status (200 entries total, latest 50 per project);
it does not store tool results or query contents. Chat history stores anything
you explicitly send, in cleartext.

**Web privacy:** live public NVD CVE/keyword results require internet access.
Only the exact approved public query is sent to NVD; results may be incomplete
or rate limited. Documentation discovery uses a curated official link catalog,
not a general-purpose browser or live page reader. Verify original advisories
for affected versions and remediation. No credentials or API key is required.
The local model is still installed separately via the same one-command setup.

### Journal evidence

Open a project note; paste screenshots directly into the Markdown editor, drag
images into the editor, or use Add image. Up to four files can be added at once.
Images are stored as UUID-named PNG/JPEG/WebP files in `notes/assets/`, with
relative Markdown references inserted at your cursor. Edit the alt text in the
Markdown to change captions. Previews appear below the editor; enlarge or send
one to AI. Save the note normally. Unsaved/removed references do not delete the
asset file (avoids data loss for other notes); back up the entire project.

Individual Markdown exports copy referenced images into an adjacent `assets/`
folder without overwriting conflicting files. Project report export is still a
text-only aggregate, not a bundled evidence archive; retain the project folder.

### Release status

The Apple Silicon 1.7.0 preview DMG is built by GitHub Actions when the version
tag is pushed. When that build passes, the DMG and SHA-256 checksum are attached
to the [1.7.0 preview release](https://github.com/LukeFrandsen/CyberChest/releases/tag/v1.7.0).
The workflow tests the packaged desktop with a simulated Ollama endpoint. Installation on a separate end-user Mac remains unverified. Model weights are separate from the DMG. The setup script downloads them for Ollama on the user’s machine.

To verify the new desktop workflow using an isolated Electron profile and mocked
Ollama response, run `npm run test:desktop:ai` in a graphical session. The unit
suite exercises local API inputs, project history isolation, image storage and
export; this desktop test checks paste, preview, send-to-AI and journal saving.

### 1.3.1 macOS packaging correction

The 1.3.0 preview DMG contained an invalid stale app signature. Do not install
that preview. In 1.3.1, electron-builder explicitly ad-hoc signs the app and nested
code and the release workflow verifies the signature in the built app and again
inside the mounted DMG before publication. The preview is still not Developer ID
signed or Apple-notarized, so Gatekeeper may require an explicit per-app
Privacy & Security approval for a trusted, verified download. Never disable
Gatekeeper globally. If macOS still says the app is damaged, stop and report it
rather than overriding that warning. Fully trusted distribution requires the
developer's Apple signing certificate and notarization credentials.

For local development, run `npm start` from the source repository or
`npm run dist -- --mac --arm64 --publish never` to build an ad-hoc signed DMG on
your own Mac.
