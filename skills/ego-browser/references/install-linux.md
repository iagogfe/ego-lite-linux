# Install on Linux / WSL

On Linux and WSL, this repository ships an unofficial ego-shaped Linux host (`package/ego-linux-host`) backed by stock Chrome/Chromium over CDP. **Do not** run `scripts/install.sh` (macOS DMG) or `scripts/install.ps1` (Windows) on Linux.

## Requirements

- Linux kernel (`uname -s` → `Linux`), including WSL2
- Node.js ≥ 22 and npm
- Chrome or Chromium on the Linux side (not Windows `chrome.exe`)
- Headed mode: a display (`DISPLAY` set, e.g., WSLg or native desktop); headless: `EGO_HEADLESS=1`

## Run the installer

From the repository root:

```bash
bash skills/ego-browser/scripts/install-linux.sh
```

What it does:

1. Checks Linux + Node ≥ 22
2. Runs `CI=true npm ci && npm run build` for `package/ego-browser` and `package/ego-linux-host`
3. Creates data/config dirs (`~/.local/share/ego-lite`, `~/.config/ego-lite`)
4. Symlinks `~/.local/bin/ego-browser` → `package/ego-linux-host/bin/ego-browser.mjs`
5. Detects Chrome/Chromium (warns with install hints if missing)
6. Checks that `~/.local/bin` is on `PATH`
7. Runs `ego-browser --doctor` (skip with `--no-doctor`)

## After installing: confirm `ego-browser` is available

```bash
command -v ego-browser
ego-browser --doctor
ego-browser skill
```

For a non-standard browser binary, set `EGO_CHROME_PATH=/path/to/chrome`. For headless environments (CI / WSL without WSLg), set `EGO_HEADLESS=1`.

If `command -v ego-browser` fails, add `~/.local/bin` to `PATH`:

```bash
export PATH="$HOME/.local/bin:$PATH"
```

## Troubleshooting

- **Chrome missing on Linux**: install Chromium/Chrome for Linux, or set `EGO_CHROME_PATH`.
- **No display (WSL without WSLg)**: use `EGO_HEADLESS=1`, or enable WSLg / a display server.
- **This is not the Citro app on Linux**: the Linux host approximates the ego model using stock Chrome/Chromium + CDP + Task Spaces.
- **Command still unavailable**: confirm `~/.local/bin` is on `PATH`, or re-run `bash skills/ego-browser/scripts/install-linux.sh`.
