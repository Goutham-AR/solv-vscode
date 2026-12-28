# Solv for VS Code

[Solv](https://github.com/Goutham-AR/solv) support for VS Code: `.slv` detection, highlighting, brackets, indentation, comment toggling, a run button, and Solv's language server.

- **Highlighting** of every keyword, `self`, the types `number`, `string`, `bool` and `any`, type names after `:` and `->`, escapes such as `\n` and `\u{1F600}` in strings (a wrong one is marked as an error), numbers like `2.5e-7`, and comments.
- **Language server**: for `.slv` files it starts `solv lsp`, which gives
  - the errors of `solv check` while you type, also for the modules a file uses,
  - completion of names, fields, methods, enum cases and the names of a module,
  - the type of a name when you hover over it, with its comment,
  - **Go to Definition** (F12), also into Solv's standard library.

  Its log is in the **Output** panel, under **Solv Language Server**. **Solv: Restart Language Server** starts it again, which it also does when `solv.path` changes.
- **Solv: Run File**, in the Command Palette or the ▷ button above the editor, saves the file and runs it in the terminal.

## Install

1. Build Solv, which creates `bin/solv`:

   ```sh
   cd ~/Documents/dev/projects/solv
   cmake -S . -B build && cmake --build build
   ```

   Its `solv lsp` is the language server, so there is nothing else to install.

2. Package the extension and install it. This needs Node.js and pnpm:

   ```sh
   cd ~/Documents/dev/projects/solv-vscode
   pnpm install
   pnpm run package
   code --install-extension solv-vscode-0.2.0.vsix
   ```

   `pnpm run package` bundles the extension and its one dependency, `vscode-languageclient`, into `dist/extension.js` with esbuild, and packages that with vsce.

3. Tell it where Solv is, in your `settings.json`. Without this it uses `solv` from your PATH, and if there is none, it says so.

   ```json
   "solv.path": "~/Documents/dev/projects/solv/bin/solv"
   ```

After changing the extension, repeat step 2 and run **Developer: Reload Window**.

For a key to run the current file, add this to `keybindings.json`:

```json
{ "key": "ctrl+alt+r", "command": "solv.run", "when": "editorLangId == solv" }
```

## Test

This opens a separate VS Code window with its own temporary settings, and prints the results. It needs `pnpm run build` first. The tests of the language server use `../solv/bin/solv` and a copy of `../solv/examples`, or `$SOLV` and `$SOLV_EXAMPLES`.

```sh
"/Applications/Visual Studio Code.app/Contents/MacOS/Code" --user-data-dir "$(mktemp -d)" --extensions-dir "$(mktemp -d)" \
  --disable-workspace-trust --extensionDevelopmentPath="$PWD" --extensionTestsPath="$PWD/test"
```
