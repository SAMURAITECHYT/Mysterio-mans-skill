# Capture and edit recipe

## Browser frames

Work in a new project-specific directory with a private `captures/` subfolder. Use the host's documented browser controls. In Codex with Computer Use, bind the intended tab first and read the available screenshot instructions. Keep each helper bound to that same tab. Navigation can leave a previous tab or dialog locator pointing at stale content. Check URL, visible heading and field before typing. For native apps use equivalent window screenshots.

The following is a REPL example for a host that exposes tab screenshots, Playwright locators and local file writes. Pass the absolute path of the private captures directory as data. Save a test frame and inspect it before recording the rest. Match the extension to the returned image format. Use a new take prefix on retries.

```js
const fs = await import('node:fs/promises')
function recorder(tab, directory, clip, ext = 'jpg') {
  const frame = async name => {
    const image = await tab.screenshot(clip ? {clip} : {})
    await fs.writeFile(directory + '/' + name + '.' + ext, image, {flag: 'wx'})
  }
  async function type(field, copy, prefix, step = 1) {
    if (!Number.isInteger(step) || step < 1 || /[\r\n]/.test(copy)) throw Error('Use one line per take')
    const chars = Array.from(copy)
    for (let i = 0; i < chars.length; i += step) {
      await field.pressSequentially(chars.slice(i, i + step).join(''))
      await frame(prefix + '-' + String(i).padStart(4, '0'))
    }
  }
  return {frame, type}
}
// Bind these to the intended tab, directory, and measured clip. Omit the clip for a full viewport.
const shot = recorder(targetTab, capturesDirectory, measuredClip)
```

- Use a unique locator grounded in the current UI. Check the field is empty or contains only your draft. Capture `await shot.frame('empty')`, then `await shot.type(field, line, 'typing')`, then inspect the rendered value and take `await shot.frame('filled')`. Use 1–3 characters per frame. Check how the app handles line breaks before using Shift+Enter. A bare Enter can submit. For IME or composed characters, enter complete grapheme groups via the host's supported text input.
- Before a click, measure the visible button with `await button.evaluate(e => { const r = e.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2] })`. Save a frame, click the actual control, and capture the transition and settled result. Wait on the new visible state. Inspect for loading skeletons, focus jumps, partial text or duplicate frames.
- Browser clip coordinates use x, y, width, height. Edit boxes use left, top, right, bottom in **saved image pixels**. Browser zoom, scrolling and device scale can shift both origin and size. For an unscrolled full viewport use the saved width divided by viewport width and the equivalent height ratio. For a clip, subtract the verified capture origin before scaling. Check a sample visually. Never reuse coordinates from another recording.
- For a permitted recording or first-party animation, get the original via a supported export or the page's asset inventory. Load lazy figures in view first. If export fails, use an observed public media URL when authorized. Verify its type and contents. Keep private URLs and session data out of notes. Extract the selected interval at 30 fps into its own prefix with FFmpeg. For example, 6 seconds at normal speed yields 180 frames.

```sh
ffmpeg -v error -n -i demo.gif -ss 2 -t 6 -vf fps=30 captures/demo-%05d.png
```

## Shot list

Save a JSON file beside `captures/`. Order clips by script beat. Adapt these illustrative coordinates to your actual frames. Use a new output directory per run.

```json
{
  "notes": "The prompt was typed and cleared. The account had no beta switch.",
  "clips": [
    {
      "name": "enter-tasks",
      "cue": "Enter the 3 tasks",
      "origin": "live",
      "shots": [
        {"frames": "empty.jpg", "seconds": 0.6, "crop": [50, 40, 770, 420]},
        {"frames": "typing-*.jpg", "seconds": 3.4, "crop": [50, 40, 770, 420]},
        {"frames": "filled.jpg", "seconds": 1.4, "crop": [50, 40, 770, 420], "end_crop": [80, 55, 740, 405]}
      ]
    },
    {
      "name": "parallel-work",
      "cue": "Parallel work in the vendor demo, excerpt at normal speed",
      "origin": "reference",
      "label": "Vendor demo",
      "url": "https://example.org/launch",
      "shots": [{"frames": "demo-*.png", "seconds": 6}]
    }
  ]
}
```

Each shot uses 1 still or a zero-padded sequence from `captures/`. The helper samples evenly across the duration, including the last frame. Split pauses into still shots. Use `"click": [x, y]` only on a shot ending in a real click. Keep it within both crops. For a closer detail, use a second shot or a small `end_crop` of similar proportions. The clean cut uses the initial crop without added movement or click effects. Label every external example as `reference`. Omit unavailable shots and describe gaps in `notes`. No references are required.

## Local export

Use Python 3.10+ with Pillow 10+ and FFmpeg with libx264 and ffprobe on PATH. Select an existing environment that has them. A compatible environment can also run the helper with `uv run --with pillow` when package installation is allowed. For reference labels, use an installed TrueType font with the needed glyphs via `--font` if the default is unsuitable.

```sh
python3 render.py shots.json --out take-01
```

The output contains `B-roll/`, its ZIP, and a separate review sheet. The helper packages only its own verified exports and editor notes. Inspect the sheet and clips locally before sharing. Use a new take if any shot is wrong. To supply original source media separately, select only reviewed files with appropriate permissions.
