# VELOX Speedcubes

A landing page for a made-up speedcube brand. A 3D Rubik's cube scrambles and solves itself while you scroll, moves to a new spot for each section, and you can grab it and turn it yourself.

Live: https://rubiks-cube.breyefoka.dev

The brand, products and prices are fictional.

## Try it

| Do this | What happens |
| --- | --- |
| Click a face | Twists that face |
| Drag a sticker | Turns the layer under it |
| Drag beside the cube | Spins the whole cube |
| Scroll | The cube moves between sections and keeps scrambling and solving |

## How it works

- `src/cube.js` builds the cube from 26 pieces and handles layer turns, move history and notation, so a solve is the scramble played backwards.
- `src/main.js` sets up the three.js scene, the scramble and solve loop, cursor tilt, click and drag turning, and the GSAP ScrollTrigger choreography.
- `index.html` holds the copy. Each section has a `data-cube="x,y,scale"` attribute that says where the cube sits. x and y are fractions of half the screen, so -0.56 is the left side and 0.56 the right.

## Run it

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # static site in dist/
```

Built with Vite, three.js and GSAP.
