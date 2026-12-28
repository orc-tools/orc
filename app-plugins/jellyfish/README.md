# Jellyfish

Home is the water of jellyfish.rickbooth.me, and every run is a jellyfish in it.
The original simulation, four painted jellyfish, pointer and fonts come from
that site's repository. The new surface (`ceiling.webp`) and
Chat's two sea nettles (`pacific.webp` and `striped.webp`) were made with
Painter for this theme.

DM Sans and Bricolage Grotesque are under the SIL Open Font License, and
each font file carries its notice.

## Turn it on

Open **Themes**, select **Jellyfish** and press **Use Jellyfish**.

## Change it

- `scene.bundle.js` is built from `scene.js` and the files it imports. After
  editing one, run `pnpm build:ui-vendor:yeet` and commit the bundle too. No test
  notices an old bundle.
- `current.js` draws the surface and Chat margins with WebGL 2. It loads
  directly from `frontend.js`. Keep its waves in step with the Home shader
  in `bloom-shaders.wgsl.js`.
- The backdrops are photographs of the scene. After changing how it looks, take
  them again: `sea-*` for Home without WebGPU, and `water-*` for the Swarm tab
  and Chat without WebGL or motion. Keep small jellyfish out from behind the
  headline in each `sea-*` when rendering, or remove them with `clear-headline.py`.
- `pictures/` is what the Themes page shows. Take it again after any of this:
  `orc-shot theme-pictures --theme jellyfish`.
