// Runs inside VS Code, see the README.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vscode = require("vscode");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "solv test "));

async function open(name, text) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, text);
  return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
}

/** VS Code's own grammar test command: [{ c: text, t: scopes }] for the whole file. */
const tokens = (file) => vscode.commands.executeCommand("_workbench.captureSyntaxTokens", vscode.Uri.file(file));

let count = 0;
async function scope(line, text) {
  const editor = await open(`scope${count++}.slv`, line);
  const all = await tokens(editor.document.uri.fsPath);
  const token = all.find((t) => t.c.trim() === text);
  return token ? token.t.split(" ").pop() : `no token "${text}" in ${JSON.stringify(all.map((t) => t.c))}`;
}

const tests = {
  async "language and comments"() {
    const editor = await open("a.slv", "print(1);");
    assert.strictEqual(editor.document.languageId, "solv");
    await vscode.commands.executeCommand("editor.action.commentLine");
    assert.strictEqual(editor.document.getText(), "// print(1);");
  },

  async highlighting() {
    for (const [line, text, want] of [
      ["def x = 1;", "def", "storage.type.solv"],
      ["def f(n) needs n > 0 = n;", "f", "entity.name.function.solv"],
      ["def f(n) needs n > 0 = n;", "needs", "keyword.control.solv"],
      ["def x = def (n) = n;", "x", "variable.other.solv"],
      ["match a { _ => 1 }", "_", "variable.language.wildcard.solv"],
      ["match a { _ => 1 }", "=>", "keyword.operator.solv"],
      ["80..90 => 1", "80", "constant.numeric.solv"],
      ["80..90 => 1", "..", "keyword.operator.solv"],
      ["1.5..=2.5 => 1", "2.5", "constant.numeric.solv"],
      ["1.5..=2.5 => 1", "..=", "keyword.operator.solv"],
      ["matcher = nil;", "matcher", "variable.other.solv"],
      ["matcher = nil;", "nil", "constant.language.solv"],
      ["print(f(1));", "print", "support.function.builtin.solv"],
      ["push(xs, len(xs));", "push", "support.function.builtin.solv"],
      ["push(xs, len(xs));", "len", "support.function.builtin.solv"],
      ["has(m, 1);", "has", "support.function.builtin.solv"],
      ["for x in xs { }", "in", "keyword.control.solv"],
      ["for x in (xs) { }", "in", "keyword.control.solv"],
      ["inner = 1;", "inner", "variable.other.solv"],
      ["a[0] = 1;", "0", "constant.numeric.solv"],
      ["print(f(1));", "f", "entity.name.function.call.solv"],
      ["struct Dog { name, age = 0 }", "struct", "storage.type.solv"],
      ["struct Dog { name, age = 0 }", "Dog", "entity.name.type.solv"],
      ["struct Dog { name, age = 0 }", "name", "variable.other.solv"],
      ["structs = 1;", "structs", "variable.other.solv"],
      ["def Dog.speak(self) = 1;", "Dog", "entity.name.type.solv"],
      ["def Dog.speak(self) = 1;", "speak", "entity.name.function.solv"],
      ["def Stack.push(self, x) = 1;", "push", "entity.name.function.solv"],
      ["stack.push(1);", "push", "entity.name.function.call.solv"],
      ["1..len(x) => 1", "len", "support.function.builtin.solv"],
      ["class = this;", "class", "variable.other.solv"],
      ["class = this;", "this", "variable.other.solv"],
      ["a / b // c", "/", "keyword.operator.solv"],
      ["a / b // c", "// c", "comment.line.double-slash.solv"],
      ['def a = "\\"; nil', "nil", "constant.language.solv"], // no escapes in Solv
      ['"one\ntwo"; nil', 'two"', "string.quoted.double.solv"],
    ]) {
      assert.strictEqual(await scope(line, text), want, `${text} in ${line}`);
    }
  },

  async typing() {
    const editor = await open("typing.slv", "");
    for (const text of "def f() {\nif a {\n1") {
      await vscode.commands.executeCommand("type", { text });
      await new Promise((resolve) => setTimeout(resolve, 50)); // auto-closing waits for the highlighting
    }
    assert.strictEqual(editor.document.getText(), "def f() {\n  if a {\n    1\n  }\n}");
  },

  async "typing a list"() {
    const editor = await open("typing_list.slv", "");
    for (const text of 'def l = [\n{\n"a": [1') {
      await vscode.commands.executeCommand("type", { text });
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.strictEqual(editor.document.getText(), 'def l = [\n  {\n    "a": [1]\n  }\n]');
  },

  async run() {
    const solv = path.join(dir, "fake solv");
    const log = path.join(dir, "log");
    fs.writeFileSync(solv, `#!/bin/sh\ncat "$1" >> "${log}"\nexit 3\n`, { mode: 0o755 });
    await vscode.workspace.getConfiguration("solv").update("path", solv, vscode.ConfigurationTarget.Global);
    const editor = await open("it's a file.slv", "old");
    await editor.edit((edit) => edit.replace(new vscode.Range(0, 0, 0, 3), "new"));
    const ended = new Promise((resolve) => vscode.tasks.onDidEndTaskProcess((e) => resolve(e.exitCode)));
    await vscode.commands.executeCommand("solv.run");
    assert.strictEqual(await ended, 3);
    assert.strictEqual(fs.readFileSync(log, "utf8"), "new");
  },
};

exports.run = async () => {
  const failures = [];
  const report = [];
  if (process.env.SOLV_EXTRA) Object.assign(tests, require(process.env.SOLV_EXTRA)({ assert, tokens, vscode }));
  for (const [name, test] of Object.entries(tests)) {
    try {
      report.push(`ok   ${name} ${(await test()) ?? ""}`);
    } catch (error) {
      failures.push(name);
      report.push(`FAIL ${name}: ${error.message}`);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${report.join("\n")}`);
  if (failures.length > 0) throw new Error(`${failures.length} failed: ${failures.join(", ")}`);
};
