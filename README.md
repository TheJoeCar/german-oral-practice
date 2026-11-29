# Mündliche Prüfung — oral practice app

Offline web app for rehearsing the Joe & Cade dialogue. No build step, no dependencies.

**Shared link:** <https://thejoecar.github.io/german-oral-practice/> — hosted on GitHub Pages,
auto-deploys whenever `main` is pushed.

**Open `index.html` in a browser** (double-click, or drag it into a browser window). Everything
runs locally; progress and settings live in the browser's `localStorage`.

If your browser blocks something under `file://`, serve the folder instead:

```sh
cd "$(dirname "$0")" && python3 -m http.server 8000   # then open http://localhost:8000
```

## Using it

- **Practice** → pick *As Joe* / *As Cade*, then a topic (or Random / Exam run / Full run / Weak lines).
  Cade's (or Joe's) line appears → say your answer aloud → **Space** to reveal the model answer →
  **1 / 2 / 3** to rate it (missed · nearly · nailed) → next exchange.
- **Exam run**: two random topics back to back, then three tutor questions; the summary tells you
  whether you filled the 5½–7½ minute conversation window.
- **Weak lines**: every answer you rated missed or nearly, across all topics.
- **Cards**: flashcards generated from the phrase lists (Notfall-Koffer, Fragen-Bank, picture
  descriptions, tutor questions). Space = flip, 1 = again, 2 = got it.
- **Script**: the whole document, Joe/Cade colour-coded, with English glosses.

Keys: `space` reveal/next · `1 2 3` rate · `←` back · `R` restart · `T` hear the line ·
`E` English on/off · `L` listening mode (blur the partner's text) · `Esc` home · `?` settings.

## Updating the script

The script lives in **`script.txt`** in this repo, and the site loads that file. To change it for
everyone (both of you, no deploy commands):

1. Open <https://github.com/TheJoeCar/german-oral-practice/edit/main/script.txt> (also linked as
   **Edit shared script** on the site's *Script* and *Import* tabs). You need write access to the repo.
2. Edit the text, then **Commit changes**. The site picks it up within about a minute — reload the page.

**No special tags needed** — the app finds sections and `J:`/`C:` lines itself (rules below). Before
committing a big change you can paste it into **Import** on the site to preview it in your own browser.

Each browser remembers an imported script, so if yours differs from the shared one the site offers
**Use the shared script**. Your ratings are keyed to each line's text, so unchanged lines keep their score.

Rules the parser follows:

| In the document | In the app |
|---|---|
| Word *Heading 1* (`1. Personal info`) or `# Heading` | a section |
| `J: German text (English gloss)` / `C: …` | a dialogue line; the trailing bracket is the gloss |
| Bullet: `German (english)` | a flashcard |
| Bullet: `Question (gloss) → Answer` | a tutor question card |
| Bullets separated by ` · ` | one card each |
| Everything else | reference text on the Script tab |

Consecutive lines by the same speaker are joined into one turn, so a `C:` line followed by another
`C:` line means Cade speaks twice without Joe replying — the preview warns you about those.

`index.html` carries an offline copy of `script.txt` for when the app is opened from disk. It's only a
fallback — refresh it after editing `script.txt` (or to regenerate `script.txt` from a `.docx`):

```sh
python3 sync-embedded.py                               # script.txt -> index.html
python3 sync-embedded.py "../German Oral Practice - Expanded.docx"  # .docx -> script.txt + index.html
```

## Spoken lines

The partner's lines are read aloud with the browser's speech synthesis. It needs a **German voice**
on your system: on Linux install `speech-dispatcher` and `espeak-ng` (or `espeak-ng` plus a desktop
voice), then pick it under *Settings → Voice*. Without one, the app works fine — just silently.

## Files

- `script.txt` — the shared script (edit this on GitHub)
- `index.html` — page shell + an offline copy of the script
- `app.js` — the app (views, practice flow, progress, import)
- `parser.js` — script parser and `.docx` reader (no dependencies)
- `styles.css` — dark/light theme
- `sync-embedded.py` — re-embeds the default script into `index.html`
