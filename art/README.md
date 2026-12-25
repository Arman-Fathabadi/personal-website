# Sources of the realistic chase scene

The site never loads this folder. It uses the finished files in `public/film/real`.

## What needs a credit

The silver car (`coupe.glb`) is changed from [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, Darmstadt Graphics Group GmbH, © 2024, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Every page that shows it must name the author, link the licence and say that it was changed. Changes: Khronos and 3D Commerce logos taken off, ARMAN plate added, scaled to 95%, engine and underside removed, new materials.

The scanned asphalt, brick, concrete, plaster and paving are from [Poly Haven](https://polyhaven.com/license) (CC0, no credit needed). Everything else is original work.

## How the files are made

Install Blender as a Python package with `pip install bpy`.

- `concept.py` turns the downloaded `CarConcept.glb` into the silver car: `python concept.py CarConcept.glb coupe.glb`.
- `build.py`, `body.py` and `parts.py` model the police car and the parked cars: `python build.py police f`. The first word is `police` or `sedan` (`coupe` is the earlier silver car). The second lists the views to render: `f` front, `r` rear, `s` side, `t` top.
- `rooms.py` renders the shops and flats behind the windows, and `sheet.py` packs them into `rooms.webp`.
- `surfaces.py` packs the scanned surfaces: `python -I surfaces.py scans_folder ../public/film/real`. It expects 1K files named like `factory_brick_diff.jpg`, `factory_brick_nor.jpg` and `asphalt_pit_lane_disp.jpg`.
- `textures.py` makes the puddle, raindrop and spray pictures with numpy and scipy. Its asphalt has been replaced by the scan.

Shrink a finished model before copying it to `public/film/real`:

    npx @gltf-transform/cli optimize coupe.glb coupe.min.glb --compress meshopt --texture-compress false --simplify true --simplify-ratio 0.75 --simplify-error 0.0006 --palette false --join false --flatten false --instance false

The parked cars use `--simplify-ratio 0.06 --simplify-error 0.008`, and the police car `--simplify-ratio 0.4 --simplify-error 0.0008`, both without the last three options.
