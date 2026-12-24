# Sources of the realistic chase scene

Everything here is original work, so nothing needs a licence. The site never loads this folder; it uses the finished files in `public/film/real`.

- `build.py`, `body.py` and `parts.py` model the coupe, the police car and the parked cars in Blender. Install Blender as a Python package with `pip install bpy`, then run `python build.py coupe f`. The first word is `coupe`, `police` or `sedan`. The second lists the views to render: `f` front, `r` rear, `s` side, `t` top.
- `textures.py` makes the asphalt, puddle, raindrop and spray pictures with numpy and scipy.

Shrink a finished model before copying it to `public/film/real`:

    npx @gltf-transform/cli optimize coupe.glb coupe.min.glb --compress meshopt --texture-compress false --simplify false --palette false

The parked cars also use `--simplify true --simplify-ratio 0.06 --simplify-error 0.008`, and the police car `--simplify true --simplify-ratio 0.4 --simplify-error 0.0008`.
