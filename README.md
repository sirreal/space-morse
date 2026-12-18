# Morse trainer

Learn to copy and send Morse code by ear, installable as an offline web app. Live at <https://morse.space.fast/>.

Static HTML, CSS and JS. No build step. Everything served lives in `site/`; `sf.jsonc` tells Spacefast to publish only that folder. Serve it locally:

```sh
python3 -m http.server 8000 --directory site
```

Tests use Playwright with the installed Chrome and run on every pull request:

```sh
cd tests && npm ci && npx playwright test
```

In `site/`:

- `index.html`, `styles.css`: the page, with one section per view: Recognize, Copy, Send, Reference, Progress and Settings.
- `app.js`: audio, the drills, views and stored progress (`localStorage`, this browser only).
- `morse.js`: Morse tables, Koch order, timing, text generators, scoring and the straight-key timer. No DOM access.
- `data.js`: word lists, abbreviations, Q codes and QSO material.
- `sw.js`: service worker. Network first, cache as the offline fallback. Precaches `FILES`, so list every file the page needs offline.
- `manifest.json`, `icon.svg`, `icon-*.png`: install support.
- `spacefast-made-with-*.svg`: the Made with Spacefast footer, black and white for light and dark mode.

Hosted on [Spacefast](https://spacefast.com/) as the `morse` Space.
