# Arman Fathabadi's website

One continuous 3D shot: scrolling drives a car down a single road, past the letters of my name, a night chase, a typed function, a week of tasks and a budget in coins, to the contact page at sunset.

Live at [arman-fathabadi.web.app](https://arman-fathabadi.web.app).

## Run it

```bash
npm install
npm run dev
```

`npm run build` writes the static site to `dist/`. Every push to `main` builds it and publishes it to Firebase Hosting.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/film/` | The 3D scenes, in plain three.js: camera path, light for each scene, car, letters, graph, week and coins |
| `src/components/` | Page sections, header, function box and contact form |
| `src/data/` | Project texts, email address and links |
| `src/app/` | Pages: home, `/projects/<name>`, `/system` (colours, type and scenes) and the not-found page |
| `public/film/` | Still pictures of each scene, for visitors without 3D or JavaScript |

What visitors type into the function box is read by a small parser in `src/film/expression.ts` and never runs as code.
