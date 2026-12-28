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

// The language server: solv from $SOLV or beside this folder, on a copy of its examples
const solvBinary = process.env.SOLV ?? path.resolve(__dirname, "../../solv/bin/solv");
const examples = path.join(dir, "examples");
fs.cpSync(process.env.SOLV_EXAMPLES ?? path.resolve(__dirname, "../../solv/examples"), examples, { recursive: true });

/** Asks until the server answers, which it can do only once it has started. */
async function ask(command, ...args) {
  for (let i = 0; i < 100; i++) {
    const answer = await vscode.commands.executeCommand(command, ...args);
    if (answer && (answer.length ?? answer.items?.length) > 0) return answer;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}

async function until(check) {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  return check();
}

const hoverText = (hovers) => hovers?.map((h) => h.contents.map((c) => c.value ?? c).join("\n")).join("\n");
const target = (location) => location && { file: fs.realpathSync((location.targetUri ?? location.uri).fsPath), line: (location.targetRange ?? location.range).start.line };

const tests = {
  async "solv path"() {
    // Written with ~ when it can be, as in the README
    const home = os.homedir() + path.sep;
    const setting = solvBinary.startsWith(home) ? `~/${solvBinary.slice(home.length)}` : solvBinary;
    await vscode.workspace.getConfiguration("solv").update("path", setting, vscode.ConfigurationTarget.Global);
    return `(${setting})`;
  },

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
      ['def a = "\\"; def b = 1;"; nil', "nil", "constant.language.solv"], // \" doesn't end it
      ['"a\\\\"; nil', "nil", "constant.language.solv"],
      ['"one\\ntwo"', "\\n", "constant.character.escape.solv"],
      ['"a\\tb\\rc"', "\\r", "constant.character.escape.solv"],
      ['"a\\\\b"', "\\\\", "constant.character.escape.solv"],
      ['"say \\"hi\\""', '\\"', "constant.character.escape.solv"],
      ['"smile \\u{1F600}"', "\\u{1F600}", "constant.character.escape.solv"],
      ['"bad \\q"', "\\q", "invalid.illegal.escape.solv"],
      ["1e21", "1e21", "constant.numeric.solv"],
      ["x = 2.5e-7;", "2.5e-7", "constant.numeric.solv"],
      ["x = 3E+2;", "3E+2", "constant.numeric.solv"],
      ["x = 1e;", "1", "constant.numeric.solv"], // 1 and then the name e
      ["x = 7 % 3;", "%", "keyword.operator.solv"],
      // Every keyword
      ["enum Shape { Empty }", "enum", "storage.type.solv"],
      ["enum Shape { Empty }", "Shape", "entity.name.type.solv"],
      ["while true { break; }", "break", "keyword.control.solv"],
      ["while true { continue; }", "continue", "keyword.control.solv"],
      ["return 1;", "return", "keyword.control.solv"],
      ["use shapes;", "use", "keyword.control.import.solv"],
      ["pub def f() = 1;", "pub", "storage.modifier.solv"],
      ["use games.board as b;", "as", "keyword.control.import.solv"],
      ["def Dog.speak(self) = self;", "self", "variable.language.self.solv"],
      ["myself = 1;", "myself", "variable.other.solv"],
      ["def map<T>(list: [T]) = list;", "map", "entity.name.function.solv"],
      // Types
      ["def price: number = 2.5;", "number", "support.type.primitive.solv"],
      ["def ok: bool = true;", "bool", "support.type.primitive.solv"],
      ["def describe(x: any) = 1;", "any", "support.type.primitive.solv"],
      ["def names: [string] = [];", "string", "support.type.primitive.solv"],
      ["def nickname: string? = nil;", "?", "keyword.operator.solv"],
      ["def area(s: Shape) -> Size { }", "Shape", "entity.name.type.solv"],
      ["def area(s: Shape) -> Size { }", "->", "keyword.operator.solv"],
      ["def area(s: Shape) -> Size { }", "Size", "entity.name.type.solv"],
      ["def c: shapes.Circle = x;", "Circle", "entity.name.type.solv"],
      ["def c: shapes.Circle = x;", "shapes", "variable.other.solv"],
      ["def l: [Dog] = [];", "Dog", "entity.name.type.solv"],
      ["def m: {string: Dog} = {};", "Dog", "entity.name.type.solv"],
      ["def s: Stack<Dog> = x;", "Stack", "entity.name.type.solv"],
      ["def s: Stack<Dog> = x;", "Dog", "entity.name.type.solv"],
      ["def f: def(Dog) -> Cat = g;", "Cat", "entity.name.type.solv"],
      ["n: number => 1,", "number", "support.type.primitive.solv"],
      ["d: Dog => d.name,", "Dog", "entity.name.type.solv"],
      ['def ages = {"Bo": count};', "count", "variable.other.solv"],
      ["Dog { name: rex }", "rex", "variable.other.solv"],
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

  async "lsp hover"() {
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(path.join(examples, "modules/main.slv")));
    const line = editor.document.getText().split("\n").findIndex((l) => l.startsWith("def c = shapes.Circle"));
    const hover = hoverText(await ask("vscode.executeHoverProvider", editor.document.uri, new vscode.Position(line, 17)));
    assert.match(hover ?? "no hover", /struct shapes\.Circle \{ r: number \}/);
  },

  async "lsp definition"() {
    const document = await vscode.workspace.openTextDocument(path.join(examples, "modules/main.slv"));
    const line = document.getText().split("\n").findIndex((l) => l.startsWith("def c = shapes.Circle"));
    const found = await ask("vscode.executeDefinitionProvider", document.uri, new vscode.Position(line, 17));
    assert.deepStrictEqual(target(found?.[0]), { file: fs.realpathSync(path.join(examples, "modules/shapes.slv")), line: 3 });
  },

  async "lsp std"() {
    const document = await vscode.workspace.openTextDocument(path.join(examples, "library/main.slv"));
    const line = document.getText().split("\n").findIndex((l) => l.includes("{ split,"));
    const column = document.lineAt(line).text.indexOf("split") + 1;
    const hover = hoverText(await ask("vscode.executeHoverProvider", document.uri, new vscode.Position(line, column)));
    assert.match(hover ?? "no hover", /def\(string, string\) -> \[string\]/);
    assert.match(hover, /the parts between the separators/);
    const found = target((await ask("vscode.executeDefinitionProvider", document.uri, new vscode.Position(line, column)))?.[0]);
    assert.match(found?.file ?? "nothing", /\/std\/strings\.slv$/);
    return `(${found.file})`;
  },

  async "lsp completion"() {
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(path.join(examples, "modules/main.slv")));
    const end = editor.document.lineAt(editor.document.lineCount - 1).range.end;
    await editor.edit((edit) => edit.insert(end, "\nprint(shapes."));
    const position = editor.document.lineAt(editor.document.lineCount - 1).range.end;
    const list = await ask("vscode.executeCompletionItemProvider", editor.document.uri, position);
    const labels = (list?.items ?? []).map((item) => item.label.label ?? item.label);
    assert.ok(labels.includes("Circle") && labels.includes("unit"), `got ${labels.join(", ")}`);
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  },

  async "lsp errors"() {
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(path.join(examples, "types.slv")));
    const uri = editor.document.uri;
    assert.ok(await until(() => vscode.languages.getDiagnostics(uri).length === 0), "types.slv has no errors");
    const end = editor.document.lineAt(editor.document.lineCount - 1).range.end;
    await editor.edit((edit) => edit.insert(end, '\ndef zz: number = "no";'));
    const has = () => vscode.languages.getDiagnostics(uri).some((d) => d.message === "zz must be a number, but this is a string");
    assert.ok(await until(has), JSON.stringify(vscode.languages.getDiagnostics(uri)));
    assert.strictEqual(vscode.languages.getDiagnostics(uri)[0].range.start.line, editor.document.lineCount - 1);
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    assert.ok(await until(() => vscode.languages.getDiagnostics(uri).length === 0), "the error goes away");
  },

  async "highlighting the examples"() {
    const files = fs.readdirSync(examples, { recursive: true }).filter((f) => f.endsWith(".slv"));
    for (const file of files) {
      const all = await tokens(path.join(examples, file));
      const bad = all.filter((t) => t.t.includes("invalid"));
      assert.deepStrictEqual(bad, [], file);
      assert.ok(all.length > 0, file);
    }
    return `(${files.length} files)`;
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
