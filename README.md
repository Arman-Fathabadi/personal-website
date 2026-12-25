# Arman Fathabadi's website

One continuous 3D shot: scrolling drives a car down a single road, past the letters of my name and through a night chase. Its tail light becomes the curve on a desk calculator that types by itself, the squared paper becomes a week in PrepTime that fills with tasks, and the circle on today becomes a gold coin of Budget Wizer. The car then drives on to the contact page at sunset.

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
| `src/film/` | The 3D film, in plain three.js on WebGPU, with WebGL 2 for older browsers: `engine.ts` runs it, `lens.ts` is the camera's effects, and each scene is a file in `shots/` |
| `src/components/` | Page sections, header, function box and contact form |
| `src/data/` | Project texts, email address and links |
| `src/app/` | Pages: home, `/projects/<name>`, `/system` (colours, type and scenes) and the not-found page |
| `public/film/` | Models, scanned surfaces and skies for the 3D, and still pictures of each scene for visitors without 3D or JavaScript |
| `art/` | How the files in `public/film/` were made, and where they come from |

What visitors type into the function box is read by a small parser in `src/film/expression.ts` and never runs as code.

Add `?quality=high`, `?quality=middle` or `?quality=low` to an address to try another picture quality, and `?webgl` to do without WebGPU.

## Credits

The silver car is changed from [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, Darmstadt Graphics Group, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `art/README.md` lists the other sources.
