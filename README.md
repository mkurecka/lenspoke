# Lenspoke

Ask a local model to follow links in Chrome, describe an image or summarize a video. Lenspoke sends page text, sampled frames and optional transcripts to a loopback HTTP endpoint. It has no hosted inference fallback.

## Quick start

Use Node.js 22 or newer and npm on macOS or Linux. Install Google Chrome for web tasks and FFmpeg (including ffprobe) for media. Start a local model server first. Lenspoke does not install models.

From a checkout of this repository:

```sh
npm ci
npm test
npm link
lenspoke --help
```

If your global npm directory is read-only, skip linking and use `node bin/lenspoke.js` in the checkout. For agent integrations put the executable on PATH. Keep the checkout in place while using the links.

For example, start a local llama.cpp server in another terminal with a GGUF file you already downloaded:

```sh
llama-server -m /path/to/model.gguf --host 127.0.0.1 --port 8091 -c 32768
```

For vision, load the matching projector if required by the model. The default API base is `http://127.0.0.1:8091/v1`. If GET /models lists exactly one model, Lenspoke selects it automatically.

```sh
lenspoke web https://books.toscrape.com/ 'Open Travel and find the price of the first book.'
lenspoke web 'Kolik stojí Raspberry Pi 5 8GB na alza.cz?'   # no URL: starts with a web search
lenspoke image ./photo.jpg 'Describe the composition.'
lenspoke video ./clip.mp4 'What changes between the opening and closing shots?'
```

## Filling in forms and orders

`fill` reads the form on a page, lets the local model decide which saved detail belongs to which field, and inserts the values with ordinary code. It never submits, pays, ticks consents or types passwords and card numbers. You check the page and press the button.

In your own Chrome, with your cart and logins (macOS):

1. Run `lenspoke setup extension`, then load the printed `extension` folder in `chrome://extensions` (Developer mode, Load unpacked).
2. Open the extension, choose **Moje údaje** and save your details. They stay in `~/.lenspoke/profile.json` on this computer, readable only by your account.
3. On any form click the extension or press Alt+Shift+F, optionally write what you want ("objednávka na firmu, doprava PPL, platba převodem") and click **Vyplnit**. Repeat on the next checkout step.

Without touching your own Chrome: `lenspoke setup app` puts a Lenspoke icon on the desktop. It opens a separate Chrome window with the button already loaded (also `lenspoke open`). Carts and logins made there stay there.

From a terminal, in a separate lasting Chrome window that waits for you:

```sh
lenspoke fill https://example.org/form 'objednávka na firmu'
lenspoke fill https://example.org/form --shot form.png --close   # fill, take a picture, close
lenspoke profile                                                  # which details are saved, without values
```

Details written in the instruction (another person, address, phone) replace the saved ones for that run. Filled fields get a green frame. The report names fields, never values. If the model server has another address or should start on demand, put it in `~/.lenspoke/config.json`:

```json
{ "base_url": "http://127.0.0.1:8081/v1", "start": ["/path/to/start-model", "start"] }
```

Limits: only standard form fields are read, so custom widgets (Google Forms choices, calendar pickers, pickup-point maps) and payment frames are left to you. A page can read a value as soon as it is filled in, even before you submit, so use it on sites you trust. Tested 2026-12-29 with Gemma 4 12B Q4 on a 16 GB Mac mini: both steps of a Shoptet demo checkout, about 15 to 35 seconds per step.

## Choosing a model

Use a local server that accepts OpenAI-compatible POST /chat/completions requests. Set these variables in the shell that launches your CLI or agent to change servers or skip model discovery:

```sh
export LENSPOKE_BASE_URL=http://127.0.0.1:1234/v1
export LENSPOKE_MODEL='replace-with-the-loaded-model-id'
```

| Task | Required capability | Examples to try |
| --- | --- | --- |
| Web | Text chat with JSON Schema response format | Qwen3, Gemma 3, Inkling 2 Mini |
| Image | Vision with JPEG data URLs in image_url messages | Qwen2.5-VL, Gemma 3 4B, Inkling 2 Mini with projector |
| Video | Multiple images per message and enough context for the transcript | A vision model above with multi-image support |

Tested locally with Inkling 2 Mini and Qwen4-35B-A3B (UD-Q3_K_XL) on llama.cpp; Qwen finished multi-step shop searches more reliably. Other models are candidates. Compatibility depends on the server, quantization and chat template. Use a local model with cloud routing disabled. A loopback address alone cannot prevent a server from forwarding requests.

## Claude Code, Codex and other agents

After linking the CLI, install the shared skill once:

```sh
lenspoke setup
```

This links [SKILL.md](skills/lenspoke/SKILL.md) into both user skill directories. Use `lenspoke setup claude` or `lenspoke setup codex` for one client. Existing unrelated directories are preserved. Start a fresh session and try:

- Claude Code — `/lenspoke Open https://books.toscrape.com/ and find the first Travel book.`
- Codex — `$lenspoke Describe the image at ./photo.jpg`
- Other shell-capable agents — ask the agent to run `lenspoke video ./clip.mp4 'Summarize the opening'`. For agents supporting custom instruction files, import [AGENTS.md](AGENTS.md) together with the linked skill or copy the skill body into the agent instructions.

The integration uses shell commands. A hosted assistant can still bill for its own conversation and see prompts and command output. Run Lenspoke directly from a terminal to keep the assistant out of the workflow.

To uninstall, remove only the symlinks created by setup at `~/.agents/skills/lenspoke` and `~/.claude/skills/lenspoke`, then run `npm unlink -g lenspoke`.

## Limits and privacy

- Web opens a temporary Chrome profile for up to 20 steps. It can follow links, type into text and search fields (Enter submits; POST navigations stay blocked), run a web search, expand details, scroll, go back and take notes. Web search opens DuckDuckGo HTML results in the same browser; set `LENSPOKE_SEARCH_URL` to another public template with `{q}`. Sites with hard bot protection (for example DataDome on allegro.cz) block the browser outright and Lenspoke stops with a message. It filters requests to GET and HEAD and blocks common private addresses. Use public sites only. These filters cannot guarantee isolation or prevent all side effects. Sites receive browser traffic.
- Video uses up to eight sampled frames. Brief events can be missed. For offline speech install faster-whisper in a Python environment, cache its base model beforehand and set `LENSPOKE_PYTHON` to that interpreter. The default is python3. Only the first 12,000 transcript characters are included. Missing transcription produces a warning.
- Use trusted local files. Answers go to stdout, progress and warnings to stderr. Some diagnostics are in Czech. Set `LENSPOKE_DEBUG=1` to print page snapshots, which may contain sensitive text.
- A generation limit can produce a partial answer. Check important claims against the source.
