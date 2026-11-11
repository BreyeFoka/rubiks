# VELOX Speedcubes: 3D landing page

Vite + Three.js + GSAP ScrollTrigger.

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # static site in dist/
```

- `src/cube.js`: the 3×3 cube (26 visible pieces, layer turns, move history, notation)
- `src/main.js`: scene, auto scramble/solve loop, cursor tilt, click/drag turning, scroll choreography
- `index.html`: copy. Each section's `data-cube="x,y,scale"` says where the cube sits
  (x/y are fractions of half the screen, so -0.56 = left side, 0.56 = right side).

Brand name, prices and product specs are placeholders. Swap in your real ones.
