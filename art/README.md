# Sources of the realistic film

The site never loads this folder. It uses the finished files in `public/film/real`.

## What needs a credit

The silver car (`coupe.glb`) is changed from [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, Darmstadt Graphics Group GmbH, © 2024, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Every page that shows it must name the author, link the licence and say that it was changed. Changes: Khronos and 3D Commerce logos taken off, ARMAN plate added, scaled to 95%, engine and underside removed, new materials.

The scanned asphalt, brick, concrete, plaster, paving, painted steel, grass and mud, the five skies and the three trees are from [Poly Haven](https://polyhaven.com/license) (CC0, no credit needed). Their names are at the top of `surfaces.py`, `scans.py`, `skies.py` and `trees.py`. Everything else is original work.

## How the files are made

Install Blender as a Python package with `pip install bpy`.

- `concept.py` turns the downloaded `CarConcept.glb` into the silver car: `python concept.py CarConcept.glb coupe.glb`.
- `build.py`, `body.py` and `parts.py` model the police car and the parked cars: `python build.py police f`. The first word is `police` or `sedan` (`coupe` is the earlier silver car). The second lists the views to render: `f` front, `r` rear, `s` side, `t` top.
- `rooms.py` renders the shops and flats behind the windows, and `sheet.py` packs them into `rooms.webp`.
- `surfaces.py` packs the scanned surfaces: `python -I surfaces.py scans_folder ../public/film/real`. It expects 1K files named like `factory_brick_diff.jpg`, `factory_brick_nor.jpg` and `asphalt_pit_lane_disp.jpg`.
- `skies.py` packs the photographed skies and prints the light each one gives, for `src/film/real/day.ts`.
- `scans.py` packs the painted steel of the letters and containers, and the grass, mud and concrete of the terraces.
- `grounds.py` makes the salt, the sand and the face of the coins. The coin needs `coin.png` from `prints.cjs`.
- `trees.py` renders the trees on the terraces as flat pictures.
- `prints.cjs` draws the lettering for the containers and the coin. `marks.webp` is `containers.png` saved as WebP at quality 70.
- `textures.py` makes the puddle, raindrop and spray pictures with numpy and scipy. Its asphalt has been replaced by the scan.

Shrink a finished model before copying it to `public/film/real`:

    npx @gltf-transform/cli optimize coupe.glb coupe.min.glb --compress meshopt --texture-compress false --simplify true --simplify-ratio 0.75 --simplify-error 0.0006 --palette false --join false --flatten false --instance false

The parked cars use `--simplify-ratio 0.06 --simplify-error 0.008`, and the police car `--simplify-ratio 0.4 --simplify-error 0.0008`, both without the last three options.

Browsers keep the finished files for a while, so count up `EDITION` in `src/film/real/film.ts` whenever one changes.

## Still pictures

`still-0-wide.webp` and the others show each stop before the 3D loads and where it can't run. They are the film itself at 1600 × 1000, 1300 × 1300 and 780 × 1500, in high quality with `still` on. Take them again when a scene or the camera changes, or the picture jumps when the 3D takes over, and count up `?v=` in `src/components/Still.tsx`.
