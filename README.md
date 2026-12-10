# Qwerty Labs — interactive grid portfolio

**Live site:** https://aquib9911.github.io/qwerty-labs/

Motion/interaction study modelled on a curved, pannable "bird's-eye" portfolio grid.
All branding, copy, projects and tile artwork are original placeholders (tiles are drawn procedurally in `art.js`).

## Run
```
node serve.mjs
```
Open http://localhost:5173

## Files
- `index.html` – header grid, panels, project overlay, cursor, ticker
- `styles.css` – layout, letter-roll hovers, panel/reveal transitions, custom cursor
- `main.js` – Three.js curved grid (custom shaders), drag/scroll/drift panning with inertia, hover picking, fly-in project view, hash routing
- `art.js` – canvas-generated case-study tiles
- `data.js` – projects, services, ticker items (swap in your own work here)

## Routes
`#/` grid · `#/about` · `#/contact` · `#/work/<slug>`

## Intro & behaviour toggles
- The opening sequence (gradient logo → colour-band wireframe globe → warm dome → curved field → tiles fade in, logo docks into the header) is driven by the `T` timeline and `introUpdate()` in `main.js`. Edit the second marks in `T` to retime it.
- `CONFIG.customCursor` (default `false`): the native arrow, like the reference. Set it to `true` to bring back the ring/dot cursor with the "View" label.
- `CONFIG.hoverLift` (default `true`): lifts the hovered cluster slightly and dims the rest. Set it to `false` for a flat grid like the reference.

## Motion details
- **Hover:** red corner brackets close in around the cluster, a label (index, name, sector) rises above it, and its six tiles shuffle to their alternate artwork with a diagonal wipe.
- **Pan and drag:** the field stretches elastically at the edges and the camera leans slightly in the direction you're moving.
- **Click:** a red ripple spreads out from the cluster, then the camera dives straight down onto it. The cluster becomes the project page's hero (the DOM tiles are laid out at the cluster's exact proportions, so the handoff is seamless).
- **Project page:** the title rises letter by letter, the info rows stagger in, gallery images reveal with a clip wipe and parallax, and a thumbnail of the next project trails the cursor.
- **Leaving a project:** the page scrolls back to the top, cross-fades into 3D, and the camera rises back to the grid.
- **Phones:** a taller, steeper camera so the grid fills portrait screens and rotates smoothly to landscape; taps open the exact cluster you touched; the header button wraps to two lines on narrow screens; the back badge tucks away while you scroll down a project; the next project shows as a static card; form fields are 16px so iOS doesn't zoom in.
