# OpenModel

Launch Codex, Claude Code and OpenCode against an OpenAI-compatible model endpoint. Choose from the endpoint’s own model list or enter an exact model ID. The local window is a launcher with connection controls and reversible app switches.

## Start

Install the agents you want to use. OpenModel detects their executables on your PATH. On Windows, npm-installed agents also need Node on PATH.

### Install with one command

The installer selects your processor architecture and verifies the downloaded package against a SHA-256 digest embedded in the script. No GitHub sign-in is needed.

**macOS or Linux**

```sh
curl -fsSL https://raw.githubusercontent.com/huntington-ip/openmodel/main/install.sh | bash
```

**Windows PowerShell**

```powershell
irm https://raw.githubusercontent.com/huntington-ip/openmodel/main/install.ps1 | iex
```

### Manual installation

Download the [desktop preview](https://github.com/huntington-ip/openmodel/releases/tag/v0.2.2) matching your processor (arm64 or x64). It includes the OpenModel CLI. The Mac app is ad-hoc signed and has no Apple notarization. Windows and Linux packages are unsigned.

- On macOS, open the DMG and drag OpenModel into Applications.
- On Windows, run the EXE installer.
- On Linux, make the AppImage executable with `chmod +x OpenModel-*.AppImage` and run it.

Open the app and select a working folder with Ctrl+O or Command+O. Minimize the window to keep switches active. Quitting prompts you to restore active overrides.

For the CLI from source, install Node.js 22 or newer, clone this repository, and run `npm link` from its root. Alternatively run `node openmodel.mjs` directly. There are no runtime package dependencies.

Run `openmodel` in the project folder to open the controls in your browser. Enter the API base URL and any required bearer key. Click **Refresh**, select a model and use **Test model** to send a short request. **Save & apply** remembers the choice and reroutes enabled switches. Launch buttons save first and start a terminal.

```sh
openmodel setup http://127.0.0.1:11434/v1
openmodel models
openmodel use MODEL_ID
openmodel test
openmodel launch codex
openmodel launch claude
openmodel launch opencode
```

Use `--endpoint URL` and `--model ID` for a single launch. To save a protected endpoint, pipe a key from a secret manager to `openmodel setup URL --key-stdin` or enter it in the launcher. CLI environment variables include OPENMODEL_ENDPOINT, OPENMODEL_MODEL and OPENMODEL_API_KEY. A supplied environment key takes precedence over a saved key. Keep it scoped to the intended endpoint.

```sh
openmodel launch codex --model MODEL_ID -- exec "Summarize this repository"
openmodel launch claude --chat-only -- -p "What does the build do?"
openmodel launch opencode -- run "Explain the tests"
openmodel launch claude --default
```

The launcher sets CLI overrides for the child process. `--default` uses the client’s current settings. Turn off app overrides first to get the original settings.

## App overrides

| Switch | What changes while enabled |
| --- | --- |
| ChatGPT · Codex | Sets the model, catalog and provider in the Codex config. This applies to Codex mode and other clients reading that config. Regular Chat and voice stay with ChatGPT. |
| Claude Desktop | Selects a third-party gateway profile. A compatibility alias identifies the selected upstream model to Claude. |
| Claude Code | Points the user settings and model tiers at the local gateway for new sessions. |

OpenModel asks before restarting a running desktop app. Save open work first. Leave OpenModel running, including after closing the browser tab. Switch off to restore the previous configuration. **Quit launcher** restores settings and stops the local bridges. Restart any remaining clients afterward. New requests through enabled bridges follow changes made with **Save & apply**. A running client may cache its display label or context settings until restarted. An already launched terminal keeps its selected model.

You can also quit the target app and run `openmodel launch chatgpt` or `openmodel launch claude-desktop`. The CLI watches the desktop app and restores settings on exit. If OpenModel exits unexpectedly, open it again to restore your settings, or close the affected app and run `openmodel restore`. Backups are private files in the OpenModel config directory. Keep them until restoration succeeds.

Desktop integration requires a compatible installed client. The launcher and terminal workflows target macOS, Windows and Linux. Desktop profiles have been exercised on macOS. Windows desktop detection is experimental. Linux has no official desktop integration here. OPENMODEL_CHATGPT_PATH and OPENMODEL_CLAUDE_PATH can specify executable locations.

## Endpoint requirements

The base usually ends in /v1. Bare host URLs default to /v1. Model discovery uses GET /models. Chat testing and OpenCode use POST /chat/completions. Codex uses /responses and Claude uses /messages. A loopback gateway maps calls to the selected model and attaches your upstream key. For servers without Responses or Messages, the gateway translates common text and function calls through Chat Completions on HTTP 404, 405 or 501. Enable **Use Chat Completions only** to force conversion. This mode buffers each answer, approximates input token counts and does not translate images or provider-specific tools.

Any advertised ID can be selected. Coding agents need an instruction-following language model with adequate context and tool support. Embedding, image and reranking models cannot replace a coding model. Model limits and capabilities depend on the endpoint.

## Local files and network

The control window binds to loopback. Your coding agent can send prompts, project information and tool results to the selected server. Use trusted endpoints and HTTPS outside a trusted local network. HTTPS uses the certificates your computer trusts. The Huntington office certificate is built in and applies only to huntingtonip.internal hosts. Your key is saved in a local JSON file in plaintext with user-only file permissions on Unix. Keep this directory private and out of source control.

- macOS and Linux use ~/.config/openmodel, or XDG_CONFIG_HOME/openmodel.
- Windows uses %APPDATA%\\openmodel.
- OPENMODEL_HOME overrides the location.

## Development

Run `node --test` to exercise the gateway, selection, fallback, browser origin checks and isolated app configuration changes. The tests use temporary directories and a local HTTP fixture.

For desktop development run `npm ci --ignore-scripts`, `node node_modules/electron/install.js` and `npm run desktop`. With Bun 1.5 on PATH, run `npm run bundle` to package the current platform. The Desktop packages workflow builds both architectures on each OS.

Build standalone browser launcher archives with Bun 1.5, Bash and zip. Use macOS to sign the Mac app locally.

```sh
./build.sh darwin-arm64 darwin-x64 linux-x64 linux-arm64 windows-x64 windows-arm64
```

The integrations follow the conventions in Ollama’s [launcher source](https://github.com/ollama/ollama/tree/main/cmd/launch), [ChatGPT Desktop guide](https://github.com/ollama/ollama/blob/main/docs/integrations/chatgpt.mdx) and [Claude Desktop guide](https://github.com/ollama/ollama/blob/main/docs/integrations/claude-desktop.mdx). OpenModel is independent of those projects.
