# Adding a CyberChest tool

Start with a source checkout and installed development dependencies. Run the following from the repository root.

```sh
npm run add-tool -- log-viewer "Log viewer"
npm test
npm start
```

The generator creates `src/tools/log-viewer.js` and adds one entry to `src/tools.js`. The sidebar, open tabs, command search, Help, AI capability list and approved tab navigation read the same catalog. There is no need to edit the workbench HTML or add another switch statement. Restart the application after changing the catalog.

## Implement the view

- Edit the generated module. It receives `root` (the tool's section), `guide` (its help panel), `open(id)`, `project()` (a copy of selected project metadata, possibly undefined), and `reportError(message)`.
- Mount DOM nodes and subscribe once. Put output in textContent. Scope selectors to root and prefix IDs. Use the shared card, primary, secondary, inline-status and packet-table classes where appropriate.
- Optionally return `activate()`, `deactivate()` and `projectChanged(project)`. Views remain mounted when a tab is hidden. Discard stale asynchronous results if the project changes. Avoid overwriting unsaved edits.
- Set the catalog label, icon (24 by 24 path data) and accurate capability description. Use the Tools group for integrations and Workspace for project-level views. Keep the lowercase ID stable.
- Test with no project, a project change, the dock and the AI inspector open, and a narrow window. Add automated tests for the integration. Run `npm run test:desktop:ai` in a graphical macOS environment for shared workflows.

## Native integration

Only trusted source modules ship with the application. The registry supplies navigation and presentation. It grants no new command, file, network or agent privileges. Review bundled code like any other application code.

If native functionality is needed, implement a narrow service in the main process, validate the sender and arguments, and expose only specific methods through preload.js. Add timeouts, resource limits, cancellation and cleanup. Keep AI approval separate from ordinary UI navigation. Add external dependency detection, setup documentation and relevant tests where appropriate. Do not load remote scripts, install arbitrary plugins at runtime or pass model-generated text to a shell.
