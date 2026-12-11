# Installation / 安装说明

## English

### 1. Prepare Obsidian and Pi

- Install Obsidian desktop and enable **Excalidraw** from **Settings → Community plugins → Browse**.
- Install and configure your own local [Pi coding agent](https://github.com/earendil-works/pi/tree/main/packages/coding-agent). The tested distribution is `@earendil-works/pi-coding-agent` **1.5.2**. Follow [Pi's setup instructions](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/README.md); its runtime requirements depend on the installation method.
- Run `pi --version`, then start `pi` in a terminal and confirm it can answer a message using your chosen provider. Complete authentication in Pi before connecting this plugin.

Pi, its model access, tools, extensions, and Skills remain yours to configure. The plugin does not install or manage them. Existing Pi setups can be used directly if they support this integration's RPC protocol.

### 2. Install the Beta ZIP

Download **[excalidraw-pi-assistant-0.5.2-beta.zip](https://github.com/YannLex/obsidian-excalidraw-pi/releases/download/0.5.2/excalidraw-pi-assistant-0.5.2-beta.zip)**.

Extract the ZIP. Copy its `excalidraw-pi-assistant` folder to the `plugins` folder inside your Vault's configuration directory. For the default configuration directory, the result must be:

```text
<Vault>/.obsidian/plugins/excalidraw-pi-assistant/
├── main.js
├── manifest.json
└── styles.css
```

Show hidden files in your file manager if `.obsidian` is hidden. If you use a custom Obsidian configuration directory, replace `.obsidian` with that directory. Create `plugins` if it does not exist.

Restart Obsidian, turn on Community Plugins if needed, and enable **Excalidraw Pi Assistant** under Installed plugins. Open an Excalidraw drawing to display the panel.

The Release also contains the three individual files for manual installation. GitHub's **Source code (zip)** and **Source code (tar.gz)** assets are source archives, not ready-to-install plugin packages.

### 3. Connect Pi

Open **Settings → Excalidraw Pi Assistant**:

- **Pi**: enable the local agent.
- **Pi 可执行文件**: set the executable path if `pi` cannot be found. On macOS/Linux, `command -v pi` shows its path. Enter only the executable path, without additional arguments.
- **System prompt**: optional context appended to Pi's existing system prompt. `{{canvasPath}}` is the canvas path relative to the Vault; `{{vaultPath}}` is the Vault root. Leave it empty to disable it, or choose **恢复默认** to reset it.
- **背景透明度**: adjust panel background transparency.
- **重新连接**: reconnect after changing the executable or prompt. Wait for active work to finish before reconnecting.

The plugin first checks `~/bin/pi` and otherwise uses `pi` from the process PATH. GUI applications may have a different PATH or environment from your terminal. If authentication works only through terminal environment variables, follow Pi's own persistent authentication/configuration instructions; this plugin does not copy shell configuration or credentials.

### 4. First drawing

1. Open a copy of an Excalidraw drawing for your first test.
2. Confirm the panel's current-file label, model, and thinking level.
3. Ask: “Draw a three-step flowchart on the current Excalidraw canvas: Input → Process → Output.”
4. Expand **工作过程** to inspect actual Pi tool calls. If Pi creates a separate drawing file, ask it to include that file's path in its reply.
5. Wait for the canvas-update/import receipt, and inspect the drawing.

A text-only answer is still a normal Pi reply. Drawing quality and whether tools are used depend on your local Pi configuration and model; this Beta does not force a drawing Skill or output schema.

### Updates and removal

For an update, finish active work, disable the plugin, and replace **only** `main.js`, `manifest.json`, and `styles.css` with the new Release files. Preserve `data.json` and any session files. Restart and re-enable the plugin.

To stop using it, disable the plugin. To uninstall, back up any chat history you need, then remove the plugin folder. Pi itself and its native session storage are managed separately.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| Plugin absent from the installed list | Verify the folder is not nested twice and all three runtime files are present. Restart Obsidian. |
| No floating panel | Enable Excalidraw and open a drawing in Excalidraw view, rather than Markdown/source view. Use the plugin's toggle-chat command if the panel is collapsed. |
| Pi cannot connect | Test the same executable in a terminal. Check its path, runtime and authentication. The verified Pi distribution is 1.5.2; other forks/versions may use different RPC events. |
| Tools finish but the request never completes | Check Pi compatibility, particularly the `agent_settled` event. |
| No thinking text | Some models/providers do not emit it. Tool activity can still appear. |
| Drawing file is not imported | Ask Pi for the generated `.excalidraw` or `.excalidraw.md` path. Check that it was produced during this request and uses supported scene elements. |
| Context ring shows no value | Pi may not report usage before the first reply, or your version/provider may not expose it. |

Tested: macOS, Obsidian 1.14.5, Excalidraw 2.29.4, Pi 1.5.2. Windows/Linux and older Obsidian versions are unverified; mobile is unsupported. Report reproducible issues at [GitHub Issues](https://github.com/YannLex/obsidian-excalidraw-pi/issues).

## 中文

### 安装前准备

1. 使用 Obsidian 桌面版，在社区插件里安装并启用 **Excalidraw**。
2. 按 [Pi 官方说明](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/README.md)安装本地 Pi，并配置好模型及认证。本 Beta 验证的是 `@earendil-works/pi-coding-agent` **1.5.2**，其他分支或版本暂未验证。
3. 在终端执行 `pi --version`，再启动 `pi`，确认能正常对话。插件直接使用你的本地 Pi，不安装或管理它的 Skills、扩展、模型或账号。

### 安装插件包

1. 下载 Release 中的 **[excalidraw-pi-assistant-0.5.2-beta.zip](https://github.com/YannLex/obsidian-excalidraw-pi/releases/download/0.5.2/excalidraw-pi-assistant-0.5.2-beta.zip)**，不要下载 GitHub 自动生成的 Source code 压缩包。
2. 解压后，把 `excalidraw-pi-assistant` 文件夹复制到 `<Vault>/.obsidian/plugins/`。文件夹内应直接包含 `main.js`、`manifest.json`、`styles.css`，不要多套一层目录。使用自定义配置目录时，相应替换 `.obsidian`。
3. 重启 Obsidian，在“设置 → 社区插件 → 已安装插件”中启用 **Excalidraw Pi Assistant**。
4. 打开 Excalidraw 画布，聊天窗口会显示在画布内。
5. 若无法连接，在插件设置的“Pi 可执行文件”中填写本地 Pi 路径，然后点击“重新连接”。macOS/Linux 可用 `command -v pi` 查询路径；路径字段不填写额外参数。

### 使用与更新

- 先复制一张画布，再尝试发送：“在当前 Excalidraw 画布画一个三步流程图：输入 → 处理 → 输出。”
- 查看“工作过程”里的实际工具调用，并等待画布更新或导入回执。若 Pi 生成了独立绘图文件却未导入，请让它在回复中给出文件路径。
- 顶部 **+** 创建新会话，历史按钮查看和切换当前画布之前的会话。拖动标题栏移动窗口，拖动右下角调整大小。
- 背景透明度、Pi 路径和 System prompt 都在设置里。修改路径或提示词后，待当前任务完成再重新连接。提示词支持 `{{canvasPath}}` 和 `{{vaultPath}}`，留空禁用，或点击“恢复默认”。
- 更新时先停用插件，只替换三个运行文件，保留 `data.json` 和会话文件，再重启并启用。

### Beta 范围与数据

目前只完成 macOS + Obsidian 1.14.5 + Excalidraw 2.29.4 + Pi 1.5.2 的实际验证，Windows/Linux、旧版 Obsidian 尚未验证，手机和平板不支持。

当前画布信息是文件路径上下文，不会自动把整张画布截图交给模型。工具、Skills 和绘图风格由本地 Pi 及模型决定；模型未提供思考文本时，插件不会虚构思考过程。图形导入支持范围和大小限制见 [README](README.md#beta-limits)。

聊天、工具输出、设置和会话引用保存在 Vault 内的插件 `data.json` 中，Pi 另有自己的原生会话文件；Vault 同步可能同步这些数据。Pi 能按自身配置调用工具、修改文件，模型请求也会按 Pi 配置发送给相应服务商。本地运行 Pi 不代表模型离线运行。分享插件时，只分享 Release 安装包，不要分享自己的 `data.json`、会话或认证文件。

遇到问题请到 [GitHub Issues](https://github.com/YannLex/obsidian-excalidraw-pi/issues)反馈版本信息和复现步骤，并移除私人内容及凭据。
