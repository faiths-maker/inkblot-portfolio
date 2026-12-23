# Inkblot portfolio

Faith Stephen's portfolio as an ink-blot test: "What do you see?" The blots are drawn live in WebGL (`ink.js`).

Live: https://faiths-maker.github.io/inkblot-portfolio/

Plain HTML, CSS and JavaScript. No build step and no runtime dependencies. The fonts (Bodoni Moda and Hanken Grotesk, SIL Open Font License) are in `fonts/`.

## Run and test

Serve the folder with any static server, for example `python3 -m http.server`.

```bash
npm install --no-save playwright && npx playwright install chromium
node test.js
SITE=https://faiths-maker.github.io/inkblot-portfolio/ node test.js
```

## Deploy

GitHub Pages serves the `main` branch from the root folder (Settings, Pages, Deploy from a branch). Every push to `main` updates the site.
