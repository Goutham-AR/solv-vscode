const fs = require("fs");
const os = require("os");
const path = require("path");
const vscode = require("vscode");
const { LanguageClient } = require("vscode-languageclient/node");

let client; // the language client, while `solv lsp` runs
let output; // its output channel, kept across restarts

function solvPath(uri) {
  const setting = vscode.workspace.getConfiguration("solv", uri).get("path").trim() || "solv";
  return setting.startsWith("~/") ? path.join(os.homedir(), setting.slice(2)) : setting;
}

/** Strong quoting wraps the value in quotes, but leaves a quote inside it alone. */
function quote(value) {
  const escaped = value.replaceAll("'", process.platform === "win32" ? "''" : "'\\''");
  return { value: escaped, quoting: vscode.ShellQuoting.Strong };
}

/** Saves the current file and runs it in a terminal panel, which later runs reuse. */
async function run() {
  const document = vscode.window.activeTextEditor?.document;
  if (document?.languageId !== "solv") return;
  if (document.isUntitled || document.uri.scheme !== "file") {
    vscode.window.showErrorMessage("Save this file to disk before running it.");
    return;
  }
  if (document.isDirty && !(await document.save())) return;

  const file = document.uri.fsPath;
  const task = new vscode.Task(
    { type: "solv" },
    vscode.TaskScope.Workspace,
    path.basename(file),
    "solv",
    // Not a ProcessExecution, and no options such as `cwd`: with no folder open,
    // VS Code drops the first such task of a window without an error.
    new vscode.ShellExecution(quote(solvPath(document.uri)), [quote(file)])
  );
  task.presentationOptions = { clear: true, panel: vscode.TaskPanelKind.Dedicated, showReuseMessage: false };
  return vscode.tasks.executeTask(task);
}

/** The full path of the solv binary in the settings, or undefined if there is none. */
function findSolv(setting) {
  const isFile = (file) => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  };
  if (setting.includes("/") || setting.includes("\\")) return isFile(setting) ? setting : undefined;
  const names = process.platform === "win32" ? [setting, `${setting}.exe`] : [setting];
  for (const folder of (process.env.PATH ?? "").split(path.delimiter)) {
    for (const name of names) {
      if (folder && isFile(path.join(folder, name))) return path.join(folder, name);
    }
  }
  return undefined;
}

/** Starts `solv lsp`, or says that solv isn't found and how to set it. */
async function startServer() {
  const setting = solvPath();
  const solv = findSolv(setting);
  if (!solv) {
    // Not awaited: activation would wait until the message is closed.
    vscode.window
      .showErrorMessage(
        `Solv: can't start the language server, because ${setting} isn't found. Set "solv.path" to your solv binary.`,
        "Open Settings"
      )
      .then((choice) => {
        if (choice) vscode.commands.executeCommand("workbench.action.openSettings", "solv.path");
      });
    return;
  }
  output ??= vscode.window.createOutputChannel("Solv Language Server", { log: true });
  client = new LanguageClient(
    "solv",
    "Solv Language Server",
    { command: solv, args: ["lsp"] },
    {
      documentSelector: [
        { scheme: "file", language: "solv" },
        { scheme: "untitled", language: "solv" },
      ],
      outputChannel: output,
    }
  );
  try {
    await client.start();
  } catch (error) {
    vscode.window.showErrorMessage(`Solv: the language server didn't start: ${error.message ?? error}`);
  }
}

async function stopServer() {
  const old = client;
  client = undefined;
  if (old) {
    try {
      await old.stop();
    } catch {
      // It has stopped already.
    }
  }
}

async function restartServer() {
  await stopServer();
  await startServer();
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand("solv.run", run),
    vscode.commands.registerCommand("solv.restartServer", restartServer),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("solv.path")) restartServer();
    })
  );
  return startServer();
}

function deactivate() {
  return stopServer();
}

module.exports = { activate, deactivate };
