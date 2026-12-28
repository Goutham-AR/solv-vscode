# Solv for VS Code

[Solv](https://github.com/Goutham-AR/solv) support for VS Code: `.slv` detection, highlighting, brackets, indentation, comment toggling, and a run button.

**Solv: Run File**, in the Command Palette or the ▷ button above the editor, saves the file and runs it in the terminal.

## Install

1. Build Solv, which creates `bin/solv`:

   ```sh
   cd ~/Documents/dev/projects/solv
   cmake -S . -B build && cmake --build build
   ```

2. Package the extension and install it:

   ```sh
   cd ~/Documents/dev/projects/solv-vscode
   pnpm dlx @vscode/vsce package --no-dependencies --allow-missing-repository --skip-license
   code --install-extension solv-vscode-0.1.0.vsix
   ```

3. Tell it where Solv is, in your `settings.json`. Without this it runs `solv` from your PATH.

   ```json
   "solv.path": "~/Documents/dev/projects/solv/bin/solv"
   ```

After changing the extension, repeat step 2 and run **Developer: Reload Window**.

For a key to run the current file, add this to `keybindings.json`:

```json
{ "key": "ctrl+alt+r", "command": "solv.run", "when": "editorLangId == solv" }
```

## Test

This opens a separate VS Code window with its own temporary settings, and prints the results:

```sh
"/Applications/Visual Studio Code.app/Contents/MacOS/Code" --user-data-dir "$(mktemp -d)" --extensions-dir "$(mktemp -d)" \
  --disable-workspace-trust --extensionDevelopmentPath="$PWD" --extensionTestsPath="$PWD/test"
```
