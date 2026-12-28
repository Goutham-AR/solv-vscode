const os = require("os");
const path = require("path");
const vscode = require("vscode");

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

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand("solv.run", run));
}

module.exports = { activate };
