const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, Menu } = require("electron");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const { pathToFileURL } = require("node:url");

const { parseCommand } = require("./nmap-command");
const { safeSegment, atomicWrite, serialized, saveNote } = require("./storage");
const { buildProjectReport } = require("./project-report");
const { parseResults } = require("./nmap-results");
const { detectNmap } = require("./dependencies");
const localAI = require("./local-ai");
const agentTools = require("./agent-tools");
const agent = new agentTools.AgentSession();
const { saveImage, readImage, exportImages } = require("./image-assets");
const runFile = promisify(execFile);
const page = pathToFileURL(
  path.join(__dirname, "src/index.html")
).href;

let window;
let session;
let timer;
let polling = false;
let currentDirectory = os.homedir();
let nmapScan;
let nmapStarting = false;
const { Capture } = require('./wireshark');
const capture = new Capture(send);
for (const action of ['detect', 'start', 'stop', 'load', 'save']) {
  ipcMain.handle('wireshark:' + action, async (event, request) => {
    trusted(event);
    try {
      if (action === 'detect') return { ok: true, ...await capture.interfaces() };
      if (action === 'start') await capture.start(request);
      if (action === 'stop') await capture.stop();
      if (action === 'load' || action === 'save') {
        if (capture.active || capture.busy) throw new Error('Stop the capture first.');
        const result = action === 'load'
          ? await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'Packet captures', extensions: ['pcapng', 'pcap', 'cap'] }] })
          : await dialog.showSaveDialog(window, { defaultPath: 'capture.pcapng', filters: [{ name: 'PCAPNG capture', extensions: ['pcapng'] }] });
        if (result.canceled) return { ok: true, cancelled: true };
        if (action === 'load') await capture.load(result.filePaths[0]);
        else await capture.save(result.filePath);
      }
      return { ok: true };
    } catch (error) { return { ok: false, error: error.message }; }
  });
}

function projectsRoot() {
  return process.env.CYBERCHEST_PROJECTS_ROOT || path.join(app.getPath("documents"), "CyberChest", "projects");
}

function projectPath(projectId) {
  return path.join(projectsRoot(), safeSegment(projectId, "Project"));
}

function noteFilename(value) {
  const name = safeSegment(value, "Note name");
  return name.toLowerCase().endsWith(".md") ? name : name + ".md";
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJson(file, value) {
  await atomicWrite(file, JSON.stringify(value, null, 2) + "\n");
}

async function ensureProjectFolders(folder) {
  await Promise.all([
    fs.mkdir(path.join(folder, "notes"), { recursive: true }),
    fs.mkdir(path.join(folder, "scans"), { recursive: true }),
    fs.mkdir(path.join(folder, "files"), { recursive: true })
  ]);
}

async function loadProject(projectId) {
  const folder = projectPath(projectId);
  const stat = await fs.lstat(folder);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Project must be a regular folder.");
  const metadata = await readJson(path.join(folder, "project.json"), null);
  if (!metadata) throw new Error("Project not found.");
  return { folder, metadata };
}

const nmapPresets = Object.freeze({
  basic: [],
  quick: ["-T4", "-F"],
  service: ["-sV"],
  ports: ["-p-"],
  "operating-system": ["-O"]
});

function nmapArguments(request) {
  if (!request || typeof request !== "object") {
    throw new Error("Invalid scan request.");
  }

  const target = typeof request.target === "string"
    ? request.target.trim()
    : "";

  if (
    !target ||
    target.length > 253 ||
    target.startsWith("-") ||
    !/^[A-Za-z0-9._:/%-]+$/.test(target)
  ) {
    throw new Error(
      "Enter one hostname, IP address, or CIDR range without spaces."
    );
  }

  const preset = nmapPresets[request.preset];

  if (!preset) {
    throw new Error("Unknown scan preset.");
  }

  const options = request.options || {};
  const args = [...preset];

  if (options.skipDiscovery === true) args.push("-Pn");
  if (options.traceroute === true) args.push("--traceroute");
  if (options.verbose === true) args.push("-v");

  // The target cannot begin with a dash, so it cannot become an option.
  args.push(target);
  return args;
}

function displayCommand(args) {
  return ["nmap", ...args]
    .map((part) => /^[A-Za-z0-9._:/%-]+$/.test(part)
      ? part
      : JSON.stringify(part))
    .join(" ");
}

// Only accept requests from our own app window.
function trusted(event) {
  if (
    !window ||
    event.sender !== window.webContents ||
    event.senderFrame !== window.webContents.mainFrame ||
    event.senderFrame.url !== page
  ) {
    throw new Error("Untrusted request");
  }
}

function send(channel, data) {
  if (
    window &&
    !window.isDestroyed() &&
    !window.webContents.isDestroyed()
  ) {
    window.webContents.send(channel, data);
  }
}

function stopShell() {
  clearInterval(timer);

  const old = session;
  session = null;

  if (old) {
    try {
      old.kill();
    } catch {}
  }
}

function stopNmap() {
  const scan = nmapScan;
  nmapScan = null;

  if (scan && !scan.child.killed) {
    scan.cancelled = true;
    scan.child.kill("SIGTERM");
    const killer = setTimeout(() => { if (scan.child.exitCode === null) scan.child.kill("SIGKILL"); }, 2500);
    killer.unref();
  }
}

// Read the local shell's current working directory.
async function updateDirectory() {
  if (!session || polling) return;

  polling = true;
  const active = session;

  try {
    let directory;

    if (process.platform === "darwin") {
      const { stdout } = await runFile(
        "/usr/sbin/lsof",
        ["-a", "-p", String(active.pid), "-d", "cwd", "-F0n"],
        {
          timeout: 1500,
          maxBuffer: 65536
        }
      );

      const field = stdout
        .split("\0")
        .map((value) => value.replace(/^\n/, ""))
        .find((value) => value.startsWith("n"));

      directory = field && field.slice(1);
    } else {
      directory = await fs.readlink(
        "/proc/" + active.pid + "/cwd"
      );
    }

    if (!directory || !path.isAbsolute(directory)) {
      throw new Error("Current directory unavailable");
    }

    if (session === active) {
      const changed = directory !== currentDirectory;
      currentDirectory = directory;

      send("shell:cwd", { directory, changed });
    }
  } catch {
    if (session === active) {
      send(
        "shell:cwd-error",
        "Could not track the shell folder. File browsing still works."
      );
    }
  } finally {
    polling = false;
  }
}

// Start one persistent shell for the app window.
ipcMain.handle("shell:start", async (event, restart = false) => {
  trusted(event);

  if (restart) stopShell();
  if (session) {
    return {
      ok: true,
      directory: currentDirectory
    };
  }

  if (!["darwin", "linux"].includes(process.platform)) {
    return {
      ok: false,
      error: "This version targets macOS and Linux."
    };
  }

  try {
    // Load here so installation errors appear in the interface.
    const pty = require("node-pty");

    const shell =
      process.env.SHELL ||
      (process.platform === "darwin" ? "/bin/zsh" : "/bin/bash");

    currentDirectory = os.homedir();

    const active = pty.spawn(shell, ["-l"], {
      name: "xterm-256color",
      cols: 80,
      rows: 24,
      cwd: currentDirectory,
      env: {
        ...process.env,
        TERM: "xterm-256color"
      }
    });

    session = active;

    active.onData((data) => {
      if (session === active) {
        send("shell:data", data);
      }
    });

    active.onExit(({ exitCode }) => {
      if (session !== active) return;

      session = null;
      clearInterval(timer);
      send("shell:exit", exitCode);
    });

    timer = setInterval(updateDirectory, 1000);

    return {
      ok: true,
      directory: currentDirectory
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error.message +
        "\nTry npm run rebuild in your project terminal."
    };
  }
});

// Forward typing, Enter, Tab, arrow keys, and Ctrl+C.
ipcMain.on("shell:input", (event, input) => {
  try {
    trusted(event);

    if (
      session &&
      typeof input === "string" &&
      input.length <= 65536
    ) {
      session.write(input);
    }
  } catch {
    // Ignore invalid or already-closed sessions.
  }
});

ipcMain.on("shell:resize", (event, size) => {
  try {
    trusted(event);

    if (
      session &&
      size &&
      Number.isInteger(size.cols) &&
      Number.isInteger(size.rows) &&
      size.cols >= 2 &&
      size.cols <= 1000 &&
      size.rows >= 1 &&
      size.rows <= 500
    ) {
      session.resize(size.cols, size.rows);
    }
  } catch {}
});

// List a real directory anywhere the user's account can access.
ipcMain.handle("files:list", async (event, directory) => {
  trusted(event);

  try {
    if (
      typeof directory !== "string" ||
      directory.includes("\0") ||
      !path.isAbsolute(directory)
    ) {
      throw new Error("An absolute folder path is required.");
    }

    const entries = await fs.readdir(directory, {
      withFileTypes: true
    });

    const result = [];

    // Process links in small batches.
    for (let i = 0; i < entries.length; i += 32) {
      const batch = await Promise.all(
        entries.slice(i, i + 32).map(async (entry) => {
          const fullPath = path.join(directory, entry.name);
          let isDirectory = entry.isDirectory();

          if (entry.isSymbolicLink()) {
            try {
              isDirectory = (
                await fs.stat(fullPath)
              ).isDirectory();
            } catch {}
          }

          return {
            name: entry.name,
            path: fullPath,
            isDirectory,
            isLink: entry.isSymbolicLink()
          };
        })
      );

      result.push(...batch);
    }

    // Folders first, then alphabetical order.
    result.sort(
      (a, b) =>
        Number(b.isDirectory) - Number(a.isDirectory) ||
        a.name.localeCompare(b.name, undefined, {
          numeric: true
        })
    );

    return {
      ok: true,
      entries: result
    };
  } catch (error) {
    return {
      ok: false,
      error: ["EACCES", "EPERM"].includes(error.code)
        ? "Permission denied for this folder."
        : error.message
    };
  }
});

ipcMain.handle("dependencies:detect", async (event) => {
  trusted(event);
  try { return { ok: true, ...await detectNmap() }; } catch (error) { return { ok: false, error: error.message }; }
});

ipcMain.handle("nmap:preview", (event, request) => {
  trusted(event);

  try {
    const args = nmapArguments(request);
    return { ok: true, command: displayCommand(args) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle("nmap:start", async (event, request) => {
  trusted(event);

  if (nmapScan || nmapStarting) {
    return { ok: false, error: "A scan is already running." };
  }

  nmapStarting = true;
  try {
    const parsed = request?.command !== undefined ? parseCommand(request.command) : { args: nmapArguments(request), sudo: false };
    if (parsed.sudo) return { ok: true, terminal: true, command: parsed.terminalCommand };
    if (parsed.args.some(arg => /^-o[NXSGA]/.test(arg) || arg === '--resume' || arg === '--append-output')) throw new Error('Output file options are managed by CyberChest. Remove -o options, --resume and --append-output.');
    const { binary } = await detectNmap();
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'cyberchest-nmap-'));
    const xmlFile = path.join(temp, 'results.xml');
    const args = [...parsed.args, '-oX', xmlFile];
    const child = spawn(binary, args, {
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const scan = { child, cancelled: false };
    nmapScan = scan;
    let launched = false;
    let resolveLaunch;
    const launchResult = new Promise((resolve) => {
      resolveLaunch = resolve;
    });

    child.stdout.on("data", (data) => {
      if (nmapScan === scan) send("nmap:output", {
        stream: "stdout",
        text: data.toString()
      });
    });

    child.stderr.on("data", (data) => {
      if (nmapScan === scan) send("nmap:output", {
        stream: "stderr",
        text: data.toString()
      });
    });

    child.on("error", (error) => {
      if (nmapScan !== scan) return;

      if (!launched) {
        nmapScan = null;
        fs.rm(temp, { recursive: true, force: true }).catch(console.error);
        resolveLaunch(error);
        return;
      }

      nmapScan = null;
      send("nmap:complete", {
        ok: false,
        error: error.code === "ENOENT"
          ? "Nmap is not installed or is not available in PATH."
          : error.message
      });
    });

    child.once("spawn", () => {
      launched = true;
      resolveLaunch(null);
    });

    child.on("close", async (code, signal) => {
      clearTimeout(scan.killTimer);
      let hosts = [], xml = '', parseError = '';
      try { xml = await fs.readFile(xmlFile, 'utf8'); hosts = parseResults(xml); } catch (error) { parseError = error.message; }
      finally { await fs.rm(temp, { recursive: true, force: true }); }
      if (nmapScan !== scan) return;
      nmapScan = null;
      send("nmap:complete", {
        ok: code === 0 && !scan.cancelled,
        hosts, xml, parseError,
        code,
        signal,
        cancelled: scan.cancelled
      });
    });

    const launchError = await launchResult;

    if (launchError) {
      return {
        ok: false,
        error: launchError.code === "ENOENT"
          ? "Nmap is not installed or is not available in PATH."
          : launchError.message
      };
    }

    return {
      ok: true,
      command: displayCommand(parsed.args)
    };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally { nmapStarting = false; }
});

ipcMain.handle("nmap:cancel", (event) => {
  trusted(event);

  if (!nmapScan) return { ok: false, error: "No scan is running." };

  nmapScan.cancelled = true;
  nmapScan.child.kill("SIGTERM");
  const scan = nmapScan;
  scan.killTimer = setTimeout(() => { if (scan.child.exitCode === null) scan.child.kill("SIGKILL"); }, 2500);
  return { ok: true };
});

ipcMain.handle("projects:list", async (event) => {
  trusted(event);
  try {
    const root = projectsRoot();
    await fs.mkdir(root, { recursive: true });
    const entries = await fs.readdir(root, { withFileTypes: true });
    const projects = [];
    const warnings = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try { const metadata = await readJson(path.join(root, entry.name, "project.json"), null);
      if (metadata) projects.push({ ...metadata, id: entry.name }); } catch { warnings.push("Could not read project: " + entry.name); }
    }
    projects.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
    return { ok: true, root, projects, warnings };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle("projects:create", async (event, input) => {
  trusted(event);
  try {
    const name = safeSegment(input?.name, "Project name");
    const now = new Date().toISOString();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
    const id = (slug || "project") + "-" + randomUUID().slice(0, 8);
    const folder = projectPath(id);
    await ensureProjectFolders(folder);
    const metadata = {
      id,
      name,
      description: String(input?.description || "").trim().slice(0, 1000),
      target: String(input?.target || "").trim().slice(0, 253),
      status: String(input?.status || "Active").trim().slice(0, 40),
      createdAt: now,
      updatedAt: now
    };
    await writeJson(path.join(folder, "project.json"), metadata);
    await writeJson(path.join(folder, "commands.json"), []);
    return { ok: true, project: metadata };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle("projects:update", async (event, input) => serialized(async () => {
  trusted(event);
  try {
    const { folder, metadata } = await loadProject(input?.id);
    const updated = {
      ...metadata,
      name: safeSegment(input?.name, "Project name"),
      description: String(input?.description || "").trim().slice(0, 1000),
      target: String(input?.target || "").trim().slice(0, 253),
      status: String(input?.status || "Active").trim().slice(0, 40),
      updatedAt: new Date().toISOString()
    };
    await writeJson(path.join(folder, "project.json"), updated);
    return { ok: true, project: updated };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}));

// Native save dialogs remain outside the mutation queue; snapshot/export/delete
// run together afterward so a save cannot race removal or produce a partial report.
async function chooseProjectReport(projectId) {
  const { metadata } = await loadProject(projectId);
  return dialog.showSaveDialog(window, {
    title: "Export project report",
    defaultPath: safeSegment(metadata.name, "Project name") + " - Project Report.md",
    filters: [{ name: "Markdown report", extensions: ["md"] }]
  });
}

async function writeProjectReport(folder, metadata, destination) {
  const root = await fs.realpath(projectsRoot());
  const parent = await fs.realpath(path.dirname(destination));
  const relative = path.relative(root, parent);
  if (relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))) {
    throw new Error("Save the report outside CyberChest's projects folder so it is kept when a project is deleted.");
  }
  const report = await buildProjectReport(folder, metadata);
  await atomicWrite(destination, report);
}

ipcMain.handle("projects:export", async (event, projectId) => {
  trusted(event);
  try {
    const result = await chooseProjectReport(projectId);
    if (result.canceled) return { ok: true, cancelled: true };
    return await serialized(async () => {
      const { folder, metadata } = await loadProject(projectId);
      await writeProjectReport(folder, metadata, result.filePath);
      return { ok: true };
    });
  } catch (error) { return { ok: false, error: error.message }; }
});

ipcMain.handle("projects:delete", async (event, input) => {
  trusted(event);
  let exported = false;
  try {
    const initial = await loadProject(input?.id);
    if (input?.confirmationName !== initial.metadata.name) throw new Error("Type the project name exactly to confirm deletion.");
    const result = input.exportFirst === true ? await chooseProjectReport(input.id) : null;
    if (result?.canceled) return { ok: true, cancelled: true };
    return await serialized(async () => {
      const { folder, metadata } = await loadProject(input.id);
      if (input.confirmationName !== metadata.name) throw new Error("The project name changed. Reopen the delete dialog to confirm it.");
      if (result) { await writeProjectReport(folder, metadata, result.filePath); exported = true; }
      // No permanent-delete fallback: failed trash operations leave the project intact.
      await shell.trashItem(folder);
      return { ok: true, exported };
    });
  } catch (error) {
    return { ok: false, error: (exported ? "Report saved, but the project could not be moved to Trash: " : "") + error.message };
  }
});

ipcMain.handle("projects:details", async (event, projectId) => serialized(async () => {
  trusted(event);
  try {
    const { folder, metadata } = await loadProject(projectId);
    await ensureProjectFolders(folder);
    const noteEntries = await fs.readdir(path.join(folder, "notes"), { withFileTypes: true });
    const scanEntries = await fs.readdir(path.join(folder, "scans"), { withFileTypes: true });
    const commands = await readJson(path.join(folder, "commands.json"), []);
    return {
      ok: true,
      project: metadata,
      folder,
      notes: noteEntries.filter((entry) => entry.isFile() && entry.name.endsWith(".md")).map((entry) => entry.name).sort(),
      scans: scanEntries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort().reverse(),
      commands
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}));

ipcMain.handle("projects:open-folder", async (event, projectId) => {
  trusted(event);
  try {
    const { folder } = await loadProject(projectId);
    const error = await shell.openPath(folder);
    return error ? { ok: false, error } : { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

// Local chat, project-scoped attachments, and explicitly approved agent actions.
// Agent tools have their own fixed schemas and cannot invoke arbitrary IPC or shell commands.
let aiController = null;
async function historyFile(projectId) {
  if (projectId) return path.join((await loadProject(projectId)).folder, "ai-chat.json");
  const folder = app.getPath("userData");
  await fs.mkdir(folder, { recursive: true });
  return path.join(folder, "ai-chat.json");
}
ipcMain.handle("terminal:menu", (event, selected) => {
  trusted(event);
  Menu.buildFromTemplate([
    {role:'copy', enabled:selected === true}, {role:'paste'},
    {type:'separator'}, {label:'Select All', click:()=>event.sender.send('terminal:select-all')}
  ]).popup({window});
});
ipcMain.handle("clipboard:copy-text", (event, text) => {
  trusted(event); if (typeof text !== 'string' || text.length > 500000) throw Error('Invalid clipboard text.');
  clipboard.writeText(text);
});
ipcMain.handle("ai:status", async event => {
  trusted(event);
  const setupPath = app.isPackaged ? path.join(process.resourcesPath, "setup-macos.sh") : path.join(__dirname, "scripts", "setup-macos.sh");
  const setupCommand = "bash " + "'" + setupPath.replace(/'/g, "'\"'\"'") + "'";
  const [nmap, tshark] = await Promise.all([detectNmap().then(() => true, () => false), capture.detect().then(() => true, () => false)]);
  const dependencies = { Nmap: nmap, TShark: tshark };
  try { return { ok: true, models: await localAI.installedModels(), defaultModel: localAI.DEFAULT_MODEL, setupCommand, dependencies }; }
  catch (error) { return { ok: false, error: error.message, setupCommand, dependencies }; }
});
ipcMain.handle("ai:history-read", async (event, projectId) => {
  trusted(event);
  try {
    const file = await historyFile(projectId);
    let stat; try { stat = await fs.lstat(file); } catch (error) { if (error.code === "ENOENT") return { ok: true, messages: [], memory: localAI.preferences({contextSize: os.totalmem()<=8*1024**3?4096:8192}) }; throw error; }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 32 * 1024 * 1024) throw Error("Invalid saved chat file.");
    return { ok: true, ...localAI.conversation(await readJson(file, [])) };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle("ai:history-save", async (event, input) => serialized(async () => {
  trusted(event);
  try {
    const file = await historyFile(input?.projectId);
    await writeJson(file, localAI.conversation(input));
    return { ok: true };
  } catch (error) { return { ok: false, error: error.message }; }
}));
// Log action metadata only (not tool output or model messages), separated by project in the UI.
async function agentLogFile() {
  const folder = app.getPath("userData");
  await fs.mkdir(folder, { recursive: true });
  return path.join(folder, "agent-activity.json");
}
async function readAgentLog() {
  const file = await agentLogFile();
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) throw Error("Invalid activity log.");
    const entries = await readJson(file, []);
    if (!Array.isArray(entries)) throw Error("Invalid activity log.");
    return entries;
  } catch (error) { if (error.code === "ENOENT") return []; throw error; }
}
function recordAgent(entry, status) {
  return serialized(async () => {
    const entries = await readAgentLog();
    entries.push({ at: new Date().toISOString(), projectId: entry.projectId, action: entry.action.action, status });
    await writeJson(await agentLogFile(), entries.slice(-200));
  });
}
let agentConfigRequest = 0;
function agentGuard() { if (agent.controller) throw Error("An agent action is already in progress."); }
ipcMain.handle("ai:agent-configure", async (event, input) => {
  trusted(event);
  try {
    const request = ++agentConfigRequest;
    const id = input?.projectId || "";
    if (id !== agent.projectId) agent.reset();
    if (id) await loadProject(id);
    if (request !== agentConfigRequest) throw Error("Agent configuration superseded.");
    return { ok: true, ...agent.configure(id, input?.mode) };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle("ai:agent-folder", async (event, input) => {
  trusted(event);
  try {
    agentGuard();
    if (agent.mode === "assistant" || (input?.projectId || "") !== agent.projectId) throw Error("Enable an agent mode in this project first.");
    const revision = agent.revision;
    if (input.clear === true) { agent.setFolder(""); return { ok: true, ...agent.snapshot() }; }
    const result = await dialog.showOpenDialog(window, { title: "Choose a specific lab/source folder for read-only access", properties: ["openDirectory"] });
    if (result.canceled) return { ok: true, cancelled: true, ...agent.snapshot() };
    const folder = await agentTools.approvedRoot(result.filePaths[0]);
    if (revision !== agent.revision) throw Error("Agent session changed. Choose the folder again.");
    agent.setFolder(folder);
    return { ok: true, ...agent.snapshot() };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle("ai:agent-log", async (event, projectId) => {
  trusted(event);
  try {
    const id = projectId || "";
    if (id) await loadProject(id);
    return { ok: true, entries: (await readAgentLog()).filter(entry => entry.projectId === id).slice(-50).reverse() };
  } catch (error) { return { ok: false, error: error.message }; }
});
// Manual shortcuts use the same proposal/approval path as model output.
ipcMain.handle("ai:agent-prepare", async (event, input) => {
  trusted(event);
  try {
    agentGuard();
    if (aiController || (input?.projectId || "") !== agent.projectId) throw Error("Wait until the current agent session is ready.");
    const state = agent.snapshot();
    const project = state.projectId ? await loadProject(state.projectId) : null;
    const exact = agentTools.validateAction(input?.action,state,project?.metadata?.target || "");
    if (state.revision !== agent.revision) throw Error("Agent session changed.");
    const proposal = agent.propose(JSON.stringify(exact),project?.metadata?.target || "",state.revision);
    return { ok: true, proposal };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle("ai:agent-decline", async (event, token) => {
  trusted(event);
  try {
    const entry = agent.take(token);
    await recordAgent({ ...entry, projectId: agent.projectId }, "declined");
    return { ok: true };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle("ai:agent-approve", async (event, token) => {
  trusted(event);
  let controller, entry;
  try {
    agentGuard();
    if (aiController) throw Error("Wait for the AI response to finish.");
    entry = { ...agent.take(token), projectId: agent.projectId };
    controller = new AbortController();
    agent.controller = controller;
    const state = agent.snapshot();
    const project = state.projectId ? await loadProject(state.projectId) : null;
    const action = agentTools.validateAction(entry.action, state, project?.metadata?.target || "");
    const check = () => {
      if (controller.signal.aborted || state.revision !== agent.revision) throw Error("Agent action stopped or scope changed.");
    };
    check();
    const info = action.action === "diagnostic"
      ? "Runs a fixed read-only diagnostic (no shell): " + action.command
      : action.action === "web_search"
        ? "This exact public search query will be sent to NIST NVD over HTTPS. Do not approve private information."
        : action.action === "configure_nmap"
          ? "Prepares an Nmap scan of the exact selected project host. Confirm you have permission; you must still click Run in Nmap."
          : ["visible_scan","visible_packets"].includes(action.action)
            ? "Reads only the completed scan or packet rows currently visible in CyberChest, which may be from a different project. Review before sharing with the AI."
            : ["find_files","read_file"].includes(action.action)
              ? "Read-only access inside: " + state.folder
              : "This action uses only the selected project or CyberChest interface.";
    const answer = await dialog.showMessageBox(window, { type: "question", title: "Approve CyberChest agent action", message: "Allow this action once?", detail: info + "\n\n" + JSON.stringify(action, null, 2), buttons: ["Cancel", "Allow once"], defaultId: 0, cancelId: 0, noLink: true });
    if (answer.response !== 1) { await recordAgent(entry, "declined"); return { ok: true, cancelled: true }; }
    check();
    await recordAgent(entry, "approved");
    check();
    let content;
    if (action.action === "diagnostic") content = await agentTools.diagnostic(action.command,controller.signal);
    else if (action.action === "find_files") content = await agentTools.findFiles(state.folder,action.query);
    else if (action.action === "read_file") content = await agentTools.readScoped(state.folder,action.path);
    else if (action.action === "web_search") content = await agentTools.webSearch(action.query,fetch,controller.signal);
    else if (action.action === "docs") content = agentTools.docsSearch(action.query);
    else if (action.action === "project_files" || action.action === "project_read") {
      const root = await fs.realpath(project.folder);
      const category = await agentTools.scopedPath(root,action.category);
      content = action.action === "project_files" ? await agentTools.findFiles(category,"") : await agentTools.readScoped(category,action.name);
    } else if (agentTools.VIEW_ACTIONS.has(action.action)) {
      check();
      await recordAgent(entry, "approved for interface");
      check();
      return { ok: true, view: action, projectId: state.projectId };
    } else throw Error("Unsupported action.");
    check();
    await recordAgent(entry, "completed");
    check();
    return { ok: true, content: String(content).slice(0,5800) };
  } catch (error) {
    if (entry) await recordAgent(entry, "failed or stopped").catch(console.error);
    return { ok: false, error: error.message };
  } finally { if (controller && agent.controller === controller) agent.controller = null; }
});
ipcMain.handle("ai:chat", async (event, input) => {
  trusted(event);
  if (aiController || agent.controller) return { ok: false, error: "A local AI request or agent action is already running." };
  agent.pending = null;
  const state = agent.snapshot();
  const controller = new AbortController(); aiController = controller;
  const timeout = setTimeout(() => controller.abort(), 180000);
  try {
    const project = input?.projectId ? (await loadProject(input.projectId)).metadata : null;
    const [nmap, tshark] = await Promise.all([detectNmap().then(() => true, () => false), capture.detect().then(() => true, () => false)]);
    let incomplete = false, checked = false, filtered = false, meta;
    const requestId = input?.requestId;
    const content = await localAI.chat({
      onProgress: progress => {
        if (!controller.signal.aborted && typeof requestId === 'string' && requestId.length <= 64 && !event.sender.isDestroyed()) {
          event.sender.send('ai:progress', { requestId, ...progress });
        }
      },
      onFinish: result => { meta=result.meta; incomplete = result.incomplete; checked = !!result.checked; filtered = !!result.filtered; },
      model: input?.model, messages: input?.messages, signal: controller.signal,
      context: { memory: localAI.preferences(input?.memory), version: app.getVersion(), platform: process.platform, project, activeTab: input?.activeTab, nmap, tshark, agent: state.projectId === (input?.projectId || "") ? state : null }
    });
    let proposal = null, proposalError = "";
    controller.signal.throwIfAborted();
    if (!incomplete && !checked && !filtered && state.mode !== "assistant" && state.projectId === (input?.projectId || "")) {
      try { proposal = agent.propose(content, project?.target || "", state.revision); }
      catch (error) { proposalError = error.message; }
    }
    return { ok: true, content, incomplete, checked, meta, proposal, proposalError };
  } catch (error) { return { ok: false, error: controller.signal.aborted ? "AI request stopped or timed out." : error.message }; }
  finally { clearTimeout(timeout); if (aiController === controller) aiController = null; }
});
ipcMain.handle("ai:cancel", event => { trusted(event); aiController?.abort(); agent.controller?.abort(); agent.pending = null; return { ok: true }; });
ipcMain.handle("notes:image-save", async (event, input) => serialized(async () => {
  trusted(event);
  try { const { folder } = await loadProject(input?.projectId); return { ok: true, relative: await saveImage(folder, input?.data) }; }
  catch (error) { return { ok: false, error: error.message }; }
}));
ipcMain.handle("notes:image-read", async (event, input) => {
  trusted(event);
  try { const { folder } = await loadProject(input?.projectId); return { ok: true, data: await readImage(folder, input?.relative) }; }
  catch (error) { return { ok: false, error: error.message }; }
});

ipcMain.handle("notes:read", async (event, input) => {
  trusted(event);
  try {
    const { folder } = await loadProject(input?.projectId);
    const name = noteFilename(input?.name);
    const content = await fs.readFile(path.join(folder, "notes", name), "utf8");
    return { ok: true, name, content };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle("notes:save", async (event, input) => serialized(async () => {
  trusted(event);
  try {
    const { folder, metadata } = await loadProject(input?.projectId);
    const name = await saveNote(folder, input);
    metadata.updatedAt = new Date().toISOString();
    await writeJson(path.join(folder, "project.json"), metadata);
    return { ok: true, name };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}));

ipcMain.handle("projects:save-command", async (event, input) => serialized(async () => {
  trusted(event);
  try {
    const { folder } = await loadProject(input?.projectId);
    const command = String(input?.command || "").trim();
    if (!command || command.length > 4000) throw new Error("Command is invalid.");
    const file = path.join(folder, "commands.json");
    const commands = await readJson(file, []);
    commands.unshift({ id: randomUUID(), command, description: String(input?.description || "").trim().slice(0, 500), createdAt: new Date().toISOString() });
    await writeJson(file, commands.slice(0, 500));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}));

ipcMain.handle("projects:save-scan", async (event, input) => serialized(async () => {
  trusted(event);
  try {
    const { folder } = await loadProject(input?.projectId);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = String(input?.target || "scan").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 50) || "scan";
    const name = timestamp + "-" + target + "-" + randomUUID().slice(0, 8) + ".txt";
    const body = ["CyberChest Nmap Scan", "Saved: " + new Date().toISOString(), "Command: " + String(input?.command || ""), "", String(input?.output || "")].join("\n");
    if (body.length > 20_000_000) throw new Error("Scan output is too large.");
    await fs.writeFile(path.join(folder, "scans", name), body, "utf8");
    return { ok: true, name };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}));

ipcMain.handle('projects:read-scan', async (event, input) => {
  trusted(event);
  try { const { folder } = await loadProject(input.projectId); return { ok: true, content: await fs.readFile(path.join(folder, 'scans', safeSegment(input.name)), 'utf8') }; }
  catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle('notes:export', async (event, input) => {
  trusted(event);
  try {
    const result = await dialog.showSaveDialog(window, { defaultPath: noteFilename(input.name), filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (result.canceled) return { ok: true, cancelled: true };
    if (input.projectId) {
      const { folder } = await loadProject(input.projectId);
      await exportImages(folder, String(input.content), result.filePath);
    }
    await atomicWrite(result.filePath, String(input.content)); return { ok: true };
  } catch (error) { return { ok: false, error: error.message }; }
});

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 850,
    minHeight: 550,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Native edit commands preserve selection and use the normal paste event for
  // image attachments and xterm. No general clipboard read access in preload.
  window.webContents.on('context-menu', (_event, { isEditable, selectionText, editFlags = {} }) => {
    if (!isEditable && !selectionText) return;
    const items = isEditable ? [
      {role:'undo', enabled:editFlags.canUndo}, {role:'redo', enabled:editFlags.canRedo},
      {type:'separator'}, {role:'cut', enabled:editFlags.canCut},
      {role:'copy', enabled:!!selectionText || editFlags.canCopy},
      {role:'paste', enabled:editFlags.canPaste || clipboard.availableFormats().some(f => f.startsWith('image/'))},
      {type:'separator'}, {role:'selectAll'}
    ] : [{role:'copy'}, {role:'selectAll'}];
    Menu.buildFromTemplate(items).popup({window});
  });

  window.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(window, { type: 'warning', buttons: ['Keep editing', 'Discard changes'], defaultId: 0, cancelId: 0, message: 'Discard unsaved journal changes?' });
    if (choice === 1) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(() => ({
    action: "deny"
  }));

  window.webContents.on("will-navigate", (event) => {
    event.preventDefault();
  });

  window.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => {
      callback(false);
    }
  );

  window.webContents.on("did-start-loading", () => { aiController?.abort(); agentConfigRequest++; agent.reset(); });
  window.webContents.on("did-start-loading", stopShell);
  window.webContents.on("did-start-loading", stopNmap);
  window.webContents.on("did-start-loading", () => capture.cleanup().catch(console.error));
  window.webContents.on("render-process-gone", () => { aiController?.abort(); agentConfigRequest++; agent.reset(); });
  window.webContents.on("render-process-gone", stopShell);
  window.webContents.on("render-process-gone", stopNmap);
  window.webContents.on("render-process-gone", () => capture.cleanup().catch(console.error));

  window.on("closed", () => {
    aiController?.abort(); agentConfigRequest++; agent.reset();
    stopShell();
    stopNmap();
    capture.cleanup().catch(console.error);
    window = null;
  });

  window.loadURL(page);
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (!window) createWindow();
  });
});

let captureQuit = false;
app.on("will-quit", (event) => {
  if (!captureQuit) {
    event.preventDefault();
    capture.cleanup().catch(console.error).finally(() => { captureQuit = true; app.quit(); });
  }
  stopShell();
  stopNmap();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
