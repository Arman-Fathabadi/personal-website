# Sources of the film

The site never loads this folder. It uses the finished files in `public/film`.

## What needs a credit

The silver car (`coupe.glb`) is changed from [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, Darmstadt Graphics Group GmbH, © 2024, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Every page that shows it must name the author, link the licence and say that it was changed. Changes: Khronos and 3D Commerce logos taken off, ARMAN plate added, scaled to 95%, engine and underside removed, new materials.

The scanned asphalt, brick, concrete, plaster, paving and painted steel, and the three skies are from [Poly Haven](https://polyhaven.com/license) (CC0, no credit needed). Their names are at the top of `surfaces.py`, `scans.py` and `skies.py`. Everything else is original work.

## How the files are made

Install Blender as a Python package with `pip install bpy`.

- `concept.py` turns the downloaded `CarConcept.glb` into the silver car: `python concept.py CarConcept.glb coupe.glb`.
- `build.py`, `body.py` and `parts.py` model the police car and the parked cars: `python build.py police f`. The first word is `police` or `sedan` (`coupe` is the earlier silver car). The second lists the views to render: `f` front, `r` rear, `s` side, `t` top.
- `rooms.py` renders the shops and flats behind the windows, and `sheet.py` packs them into `rooms.webp`.
- `surfaces.py` packs the scanned surfaces: `python -I surfaces.py scans_folder ../public/film`. It expects 1K files named like `factory_brick_diff.jpg`, `factory_brick_nor.jpg` and `asphalt_pit_lane_disp.jpg`.
- `skies.py` packs the photographed skies and prints the light each one gives, for `src/film/day.ts`.
- `portrait.py` cuts Arman out of the photo and works out how light from behind falls on the outline: `python -I portrait.py arman.png ../public/film`.
- `scans.py` packs the painted steel of the letters.
- `grounds.py` makes the salt, the sand and the face of the coins. The coin needs `coin.png` from `prints.cjs`.
- `prints.cjs` draws the face of the coin.
- `apps.cjs` draws what is printed on the calculator and on PrepTime's week, from `src/film/keys.ts` and `src/film/tasks.ts`, and the shadow of the window: `node apps.cjs fonts_folder out_folder`. It expects Atkinson Hyperlegible Next and Geist (both SIL Open Font License) as `atkinson.woff2` and `geist.woff2`. The pictures are saved as grey WebP: `keys` and `week` at quality 60, `window` at 72.
- `textures.py` makes the puddle, raindrop and spray pictures with numpy and scipy. Its asphalt has been replaced by the scan.

Shrink a finished model before copying it to `public/film`:

    npx @gltf-transform/cli optimize coupe.glb coupe.min.glb --compress meshopt --texture-compress false --simplify true --simplify-ratio 0.75 --simplify-error 0.0006 --palette false --join false --flatten false --instance false

The parked cars use `--simplify-ratio 0.06 --simplify-error 0.008`, and the police car `--simplify-ratio 0.4 --simplify-error 0.0008`, both without the last three options.

## Lighter twins for phones

Phones load the files that end in `-small`. `light.py` shrinks the pictures: `python -I light.py ../public/film`. The silver car goes through `light.mjs`, which explains itself. The others are shrunk once more from the finished models with the same command as above: `police` with `--simplify-ratio 0.25 --simplify-error 0.004` and `sedan` with `--simplify-ratio 0.6 --simplify-error 0.012`, both without the last three options. `TWINS` in `src/film/engine.ts` lists which files have one.

## New versions

Browsers keep the finished files for good. `next.config.mjs` works out a new address for them whenever one changes, so there is nothing to count up.

## Still pictures

`still-0-wide.webp` and the others show each stop before the 3D loads and where it can't run. `wide` and `square` are the film itself at 1600 × 1000 and 1300 × 1300 (About, number 5: 1500 × 1125), in high quality with `still` on. `tall`, `tablet` and `low` are for phones, upright tablets and phones on their side. There `src/film/fit.ts` moves the picture into the room that the words leave, so take those from the real page with its words, menu and shades made invisible: 390 × 745, 820 × 1106 and 844 × 390, with `?quality=high` and reduced motion. Contact is number 7. Number 6, the evening behind Experience, has no picture: there the page is plain ember. Take them again when a scene or the camera changes, or the picture jumps when the 3D takes over.
