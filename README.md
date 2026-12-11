# Excalidraw Pi Assistant

A floating local-Pi chat panel inside an Obsidian Excalidraw canvas. Keep the canvas large while asking Pi to create or change editable diagrams.

**Beta 0.5.2 · Desktop only · MIT**

[Download the Beta](https://github.com/YannLex/obsidian-excalidraw-pi/releases/tag/0.5.2) · [Installation / 安装说明](INSTALL.md) · [Report an issue](https://github.com/YannLex/obsidian-excalidraw-pi/issues)

This Beta is distributed through GitHub Releases. It is not listed in Obsidian's Community Plugins directory yet.

## Features

- Drag and resize the floating panel; set its background transparency in plugin settings.
- Chat with your own local Pi, using its existing models, authentication, tools, extensions, and Skills.
- Select a model and thinking level. New sessions remember your latest manual choices.
- Start sessions with **+**, and view or resume previous sessions for the current canvas.
- Inspect thinking text when Pi supplies it, tool calls, arguments, and results above the final reply.
- Read Markdown replies, including tables and code blocks; select text and copy the original Markdown.
- See context usage and capacity reported by Pi.
- Customize the appended system prompt, with current-canvas and Vault-path placeholders.
- Import supported Excalidraw files generated during the current request into the open canvas.

## Requirements

- Obsidian desktop, with the [Excalidraw plugin](https://github.com/zsviczian/obsidian-excalidraw-plugin) installed and enabled.
- A working local [Pi coding agent](https://github.com/earendil-works/pi/tree/main/packages/coding-agent), with a model already configured. Pi is installed separately and is not included in this plugin.
- A Pi version supporting the RPC commands and `agent_settled` event used by this integration. The tested distribution is **`@earendil-works/pi-coding-agent` 1.5.2**; other versions and forks are not yet verified.

Tested on macOS with Obsidian **1.14.5**, Excalidraw **2.29.4**, and Pi **1.5.2**. The manifest declares Obsidian 1.8.7 as its minimum; older Obsidian releases have not been verified in this Beta. Windows and Linux have not been tested. Mobile is unsupported. The interface is currently primarily Chinese.

## Quick installation

1. Download **`excalidraw-pi-assistant-0.5.2-beta.zip`** from the [Release](https://github.com/YannLex/obsidian-excalidraw-pi/releases/tag/0.5.2). Do not use GitHub's automatically generated “Source code” archive for installation.
2. Extract it and copy the `excalidraw-pi-assistant` folder into `<Vault>/.obsidian/plugins/`.
3. Restart Obsidian. In **Settings → Community plugins**, enable **Excalidraw Pi Assistant**.
4. Open an Excalidraw drawing. If Pi cannot connect, set its executable path in this plugin's settings and choose **重新连接** (Reconnect).

See [INSTALL.md](INSTALL.md) for Pi setup, updates, troubleshooting, and Chinese instructions.

## How drawing works

The plugin launches your local Pi in RPC mode with the Vault root as its working directory. User messages are forwarded as entered. The default appended system prompt identifies Obsidian Excalidraw and the current canvas path; you can edit or disable it.

The plugin does not choose or install Skills, force a drawing style, or require a special reply schema. Drawing behavior depends on your Pi setup and selected model. When Pi produces a supported `.excalidraw` or `.excalidraw.md` file, the plugin can connect that output to the current canvas. Ask Pi to include the generated file path in its reply if the output is not detected.

## Beta limits

- Canvas identification supplies file context, not an automatic screenshot or visual understanding of the whole drawing.
- Scene imports support rectangles, ellipses, diamonds, text, lines, arrows, freedraw, and frames. Image elements and imports above 800 elements are unsupported; JSON scene files above 2 MB are rejected.
- Thinking is visible only when supplied by the model/Pi. Context capacity comes from Pi's metadata, not an independent measurement of your provider's limits.
- A request currently times out after four minutes. Reconnecting or unloading the plugin stops its local Pi process.
- Test drawing edits on a copy of a canvas first. Beta behavior can vary across Pi and Excalidraw versions.

## Data and execution

Chat messages, tool output, settings, and session references are stored locally in the plugin's `data.json` inside the Vault. Pi also stores its own native sessions. Vault synchronization may copy this data to your other devices or sync provider.

Pi runs with your user's permissions and can execute tools and change files according to its own configuration. Model requests follow Pi's configured provider; running Pi locally does not mean inference is offline. This plugin does not bundle a model, credentials, or a hosted AI service, and does not add its own analytics.

## Development

```sh
npm ci
npm test
npm run build
```

Build output is in `dist/`. Install the three output files into a test Vault as described in [INSTALL.md](INSTALL.md). Build-time dependencies are not required to install the Release package.

`install.mjs` and `verify.mjs` are maintainer helpers that use the Obsidian CLI against a running Vault; they are not required for end-user installation. The latter checks an existing drawing acceptance fixture rather than a clean Vault.

## Feedback and license

When [reporting an issue](https://github.com/YannLex/obsidian-excalidraw-pi/issues), include OS, Obsidian, Excalidraw and Pi versions, reproduction steps, and the error shown. Remove private prompts, tool output, paths, and credentials before sharing logs.

[MIT License](LICENSE). Independently developed; not an official Obsidian, Excalidraw, or Pi project.
