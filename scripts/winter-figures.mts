// The travelers and companions of the winter scenes, drawn as simple shapes that scripts/winter-shade.mts shades into text.
//
//   npm run winter:figures                    (prints every figure, to look at)
//   npm run winter:figures -- husky terrier   (writes those figures into components/misc/winter/figures.ts)
//
// A new key also needs its name in FigureKind or CompanionKind in figures.ts. Units: one row is 1.0 tall and one column 0.6
// wide, y grows downward, and the ground is the bottom edge. The fire is on the right.

import { readFileSync, writeFileSync } from "node:fs";
import type { Rgb } from "../components/misc/winter/paint.ts";
import { box, circle, cx, ellipse, entry, layer, placeEntry, poly, seg, union, type FigureSpec, type Layer, type Sdf } from "./winter-shade.mts";

const FACE: Rgb = [0.03, 0.03, 0.05];
const STAFF: Rgb = [0.46, 0.31, 0.19];
const BOOT: Rgb = [0.28, 0.21, 0.16];
const HAND: Rgb = [0.56, 0.43, 0.33];
const STONE = { glow: [0.45, 1, 0.8] as Rgb, char: "@" };
const NOSE = { char: "o", pulse: false };

const RED: Rgb = [0.68, 0.17, 0.14];
const MANTLE: Rgb = [0.56, 0.14, 0.12];
const ROBE: Rgb = [0.27, 0.26, 0.32];
const SCARF: Rgb = [0.93, 0.74, 0.3];

// The mage: a tall red hat flaring into a wide brim, no face under it, a plain robe, a staff with a teal stone; `neck` adds a scarf.
const mage = (neck?: Layer): Layer[] => [
  layer(seg(cx(2), 4.0, cx(2), 18.3, 0.2), STAFF, { bulge: 0.3, noise: 0.2, edge: 0.08 }),
  layer(poly([4.5, 9.4], [8.9, 9.4], [10.2, 13.5], [11.0, 17.75], [2.4, 17.75], [3.4, 13.5]), ROBE, { bulge: 2.2 }),
  layer(poly([6.4, 10.0], [7.0, 10.0], [7.4, 17.75], [6.1, 17.75]), [0.16, 0.15, 0.2], { bulge: 0.4 }),
  layer(ellipse(5.1, 17.75, 0.85, 0.4), BOOT),
  layer(ellipse(8.1, 17.75, 0.85, 0.4), BOOT),
  layer(seg(4.3, 10.9, cx(2) + 0.35, 11.3, 0.5), ROBE, { bulge: 0.6 }),
  layer(circle(cx(2) + 0.1, 11.4, 0.38), HAND, { bulge: 0.4 }),
  ...(neck ? [neck] : []),
  layer(poly([2.6, 9.3], [4.5, 7.8], [5.6, 5.0], [6.4, 2.0], [6.8, 0.2], [7.2, 2.0], [8.0, 5.0], [9.1, 7.8], [11.0, 9.3]), RED, {
    bulge: 1.8,
    casts: true,
  }),
  layer(box(1.9, 8.95, 11.7, 10.05, 0.45), MANTLE, { bulge: 0.5, edge: 0.12, casts: true }),
  layer(circle(cx(2), 3.5, 0.62), FACE, STONE),
];

const CLOAK: Rgb = [0.3, 0.33, 0.42];
const FELT: Rgb = [0.44, 0.32, 0.22];

// The man by the fire, seen from the side on a log, leaning in with both hands out; `head` is his hood or his hat.
const man = (head: Layer[]): Layer[] => [
  layer(box(0.6, 14.4, 8.6, 15.95, 0.6), [0.4, 0.27, 0.17], { bulge: 0.6, noise: 0.3 }),
  layer(poly([2.0, 6.4], [5.8, 6.4], [7.2, 10.5], [7.6, 14.8], [1.2, 14.8], [1.4, 10.0]), CLOAK, { bulge: 1.8 }),
  layer(seg(5.8, 13.5, 9.4, 13.5, 0.75), [0.22, 0.24, 0.3], { bulge: 0.7 }),
  layer(seg(9.6, 13.8, 10.0, 15.4, 0.55), [0.22, 0.24, 0.3], { bulge: 0.5 }),
  layer(ellipse(10.5, 15.6, 0.95, 0.38), BOOT),
  ...head,
];
const ARM = [layer(seg(4.6, 8.6, 9.0, 10.0, 0.55), [0.38, 0.42, 0.52], { bulge: 0.6 }), layer(circle(9.45, 10.05, 0.4), HAND)];
const HOOD = [
  layer(union(circle(4.0, 5.0, 1.9), poly([2.2, 4.6], [2.6, 2.4], [3.8, 3.2])), [0.36, 0.4, 0.5], { bulge: 1.4, casts: true }),
  layer(ellipse(5.15, 5.4, 0.85, 1.1), FACE, { edge: 0, noise: 0 }),
  ...ARM,
];
const HAT = [
  layer(ellipse(4.2, 6.7, 1.9, 0.75), [0.36, 0.4, 0.5], { bulge: 0.8, casts: true }),
  layer(ellipse(4.4, 5.5, 1.35, 1.3), [0.3, 0.22, 0.16], { bulge: 1.0 }),
  layer(poly([4.9, 4.6], [6.0, 4.8], [6.4, 5.6], [5.9, 6.6], [4.8, 6.5]), [0.6, 0.44, 0.35], { bulge: 0.7 }),
  ...ARM,
  layer(poly([3.0, 4.3], [3.2, 2.6], [3.8, 2.0], [4.5, 2.3], [5.2, 2.0], [5.8, 2.6], [6.0, 4.3]), FELT, { bulge: 1.0, casts: true }),
  layer(seg(3.05, 3.85, 5.95, 3.85, 0.22), [0.2, 0.14, 0.1], { bulge: 0.2, edge: 0.05 }),
  layer(poly([0.9, 4.1], [3.0, 3.95], [6.0, 3.95], [8.1, 4.35], [8.2, 4.8], [6.0, 4.75], [3.0, 4.75], [0.9, 4.75]), FELT, {
    bulge: 0.5,
    edge: 0.1,
    casts: true,
  }),
];

const FUR: Rgb = [0.56, 0.38, 0.22];
const DARK_FUR: Rgb = [0.4, 0.27, 0.16];
const PALE_FUR: Rgb = [0.84, 0.72, 0.56];

// A brown dog sitting up and facing the fire, with a pale chest, muzzle and paws.
const dog = (tail: Sdf): Layer[] => [
  layer(tail, FUR, { bulge: 0.6, edge: 0.12 }),
  layer(ellipse(2.7, 7.6, 1.75, 2.0), FUR, { bulge: 1.4 }),
  layer(poly([1.6, 9.8], [1.8, 6.0], [3.2, 4.4], [5.0, 3.6], [5.9, 5.0], [5.8, 9.8]), FUR, { bulge: 1.5 }),
  layer(poly([1.9, 6.2], [3.2, 4.5], [4.6, 3.9], [4.0, 5.4], [2.6, 6.6]), DARK_FUR, { bulge: 0.8 }),
  layer(poly([5.0, 3.9], [6.2, 4.4], [5.9, 7.6], [4.9, 6.9]), PALE_FUR, { bulge: 0.8 }),
  layer(seg(5.45, 6.2, 5.55, 9.55, 0.4), FUR, { bulge: 0.5 }),
  layer(ellipse(5.95, 9.7, 0.65, 0.3), PALE_FUR, { bulge: 0.3 }),
  layer(ellipse(3.1, 9.7, 0.95, 0.3), FUR, { bulge: 0.3 }),
  layer(poly([4.75, 2.4], [4.95, 0.55], [5.75, 2.0]), DARK_FUR, { bulge: 0.4, edge: 0.1 }),
  layer(ellipse(5.55, 2.9, 1.1, 1.0), FUR, { bulge: 1.0 }),
  layer(poly([5.6, 2.1], [6.05, 0.5], [6.5, 2.2]), FUR, { bulge: 0.4, edge: 0.1 }),
  layer(ellipse(6.65, 3.4, 0.9, 0.52), PALE_FUR, { bulge: 0.6 }),
  layer(circle(7.45, 3.2, 0.26), FACE, { glow: [0.1, 0.07, 0.06], ...NOSE }),
];

const GREY: Rgb = [0.64, 0.66, 0.72];
const SADDLE: Rgb = [0.42, 0.44, 0.5];
const WHITE: Rgb = [0.92, 0.92, 0.94];
const CHEST: Rgb = [0.8, 0.81, 0.84];
const EAR: Rgb = [0.72, 0.74, 0.8];

// A husky lying with its head up and front legs out: grey, with a white face, chest and legs.
const husky = (tail: Sdf): Layer[] => [
  layer(ellipse(3.2, 6.9, 2.1, 2.0), GREY, { bulge: 1.4 }),
  layer(tail, GREY, { bulge: 0.6, edge: 0.12 }),
  layer(ellipse(6.0, 7.0, 3.6, 1.9), GREY, { bulge: 1.5 }),
  layer(ellipse(6.6, 8.3, 3.0, 0.55), WHITE, { bulge: 0.5 }),
  layer(poly([7.8, 8.8], [8.0, 5.9], [9.2, 4.2], [10.6, 4.4], [10.6, 8.8]), CHEST, { bulge: 1.0, edge: 0.15 }),
  layer(poly([6.0, 5.4], [8.4, 3.8], [10.0, 3.6], [9.6, 6.2], [7.0, 6.4]), GREY, { bulge: 0.6 }),
  layer(seg(9.6, 8.5, 12.1, 8.5, 0.42), WHITE, { bulge: 0.4 }),
  layer(ellipse(12.3, 8.55, 0.6, 0.35), WHITE, { bulge: 0.3 }),
  layer(poly([9.3, 2.9], [9.55, 0.7], [10.3, 2.5]), SADDLE, { bulge: 0.4, edge: 0.1 }),
  layer(ellipse(10.3, 3.55, 1.4, 1.2), WHITE, { bulge: 1.0, edge: 0.12 }),
  layer(ellipse(10.0, 2.85, 1.25, 0.6), GREY, { bulge: 0.6, edge: 0.12 }),
  layer(poly([10.1, 2.6], [10.65, 0.6], [11.15, 2.8]), GREY, { bulge: 0.4, edge: 0.1 }),
  layer(ellipse(11.75, 4.1, 0.9, 0.55), WHITE, { bulge: 0.5, edge: 0.1 }),
  layer(circle(12.45, 3.75, 0.27), FACE, { glow: [0.1, 0.08, 0.08], ...NOSE }),
];

const CREAM: Rgb = [0.88, 0.86, 0.78];
const SHADOW_CREAM: Rgb = [0.62, 0.6, 0.53];
const COLLAR: Rgb = [0.78, 0.2, 0.17];

// A small white terrier standing alert in a red collar, ears and tail straight up.
const terrier = (tail: Sdf): Layer[] => [
  layer(tail, CREAM, { bulge: 0.4, edge: 0.1 }),
  layer(seg(2.75, 4.4, 2.75, 6.7, 0.36), SHADOW_CREAM, { bulge: 0.4 }),
  layer(seg(5.4, 4.4, 5.5, 6.7, 0.36), SHADOW_CREAM, { bulge: 0.4 }),
  layer(box(1.5, 2.8, 5.8, 5.0, 0.8), CREAM, { bulge: 1.1 }),
  layer(ellipse(5.4, 3.9, 0.8, 1.1), CREAM, { bulge: 0.9 }),
  layer(seg(2.1, 4.4, 2.1, 6.7, 0.38), CREAM, { bulge: 0.4 }),
  layer(seg(4.85, 4.4, 4.85, 6.7, 0.38), CREAM, { bulge: 0.4 }),
  layer(poly([5.6, 1.7], [5.8, 0.15], [6.4, 1.5]), CREAM, { bulge: 0.4, edge: 0.1 }),
  layer(ellipse(6.3, 2.35, 1.05, 1.0), CREAM, { bulge: 0.9, edge: 0.12 }),
  layer(poly([6.4, 1.5], [6.9, 0.15], [7.1, 1.7]), CREAM, { bulge: 0.4, edge: 0.1 }),
  layer(seg(5.35, 2.8, 5.75, 3.85, 0.22), COLLAR, { bulge: 0.2, edge: 0.05 }),
  layer(ellipse(7.15, 2.95, 0.7, 0.55), CREAM, { bulge: 0.5, edge: 0.1 }),
  layer(circle(7.65, 2.75, 0.24), FACE, { glow: [0.1, 0.08, 0.08], ...NOSE }),
];

// Each companion's second pose swings the tail, and the scene flips between the poses in short bursts, so the tail wags.
const SPECS: FigureSpec[] = [
  {
    key: "faceless",
    group: "travelers",
    name: "Faceless mage",
    note: "A tall red hat flaring into a wide brim, no face beneath it, a staff with a teal stone.",
    cols: 21,
    rows: 18,
    layers: mage(),
  },
  {
    key: "scarf",
    group: "travelers",
    name: "Faceless mage, scarf",
    note: "The faceless mage with a golden scarf whose loose ends blow in the wind.",
    cols: 21,
    rows: 18,
    layers: mage(layer(ellipse(6.75, 10.5, 2.15, 0.55), SCARF, { bulge: 0.6, edge: 0.1 })),
    extra: `\n    scarf: { x: 12, y: 10, color: [${SCARF.join(", ")}] },`,
  },
  {
    key: "hooded",
    group: "travelers",
    name: "Hooded, by the fire",
    note: "Side view on a log, leaning in with both hands out to the warmth.",
    cols: 20,
    rows: 16,
    layers: man(HOOD),
  },
  {
    key: "brimmed",
    group: "travelers",
    name: "Wide-brim hat, by the fire",
    note: "The fireside traveler in a wide-brimmed felt hat, the face lost in its shade.",
    cols: 20,
    rows: 16,
    layers: man(HAT),
  },
  {
    key: "dog",
    group: "companions",
    name: "Dog",
    note: "A brown dog sitting up, ears pricked, wagging its tail now and then.",
    cols: 14,
    rows: 10,
    patch: [
      [1, 8, ["/", DARK_FUR]],
      [1, 9, ["\\", DARK_FUR]],
      [1, 10, null],
    ],
    layers: dog(union(seg(1.9, 6.4, 0.9, 5.0, 0.48), seg(0.9, 5.0, 1.6, 3.9, 0.44))),
    alt: dog(union(seg(1.9, 6.4, 0.65, 5.9, 0.48), seg(0.65, 5.9, 0.45, 4.5, 0.44))),
  },
  {
    key: "husky",
    group: "companions",
    name: "Husky",
    note: "A grey husky lying by the fire, head up, wagging its curled tail now and then.",
    cols: 22,
    rows: 9,
    patch: [
      [1, 16, ["/", EAR]],
      [1, 17, ["\\", EAR]],
    ],
    layers: husky(union(seg(1.8, 6.0, 0.8, 4.7, 0.62), seg(0.8, 4.7, 1.7, 3.5, 0.55))),
    alt: husky(union(seg(1.8, 6.0, 0.7, 5.6, 0.62), seg(0.7, 5.6, 0.6, 4.2, 0.55))),
  },
  {
    key: "terrier",
    group: "companions",
    name: "Terrier",
    note: "A small white terrier standing alert in a red collar, its tail up and wagging now and then.",
    cols: 14,
    rows: 7,
    scale: 8 / 7,
    layers: terrier(seg(1.7, 3.1, 1.2, 1.2, 0.3)),
    alt: terrier(seg(1.7, 3.1, 0.6, 1.6, 0.3)),
  },
];

const FILE = "components/misc/winter/figures.ts";
const keys = process.argv.slice(2);
const unknown = keys.filter((key) => !SPECS.some((spec) => spec.key === key));
if (unknown.length) {
  console.error(`No figure named ${unknown.join(", ")}. The figures are ${SPECS.map((spec) => spec.key).join(", ")}.`);
  process.exit(1);
}
let source = keys.length ? readFileSync(FILE, "utf8") : "";
for (const spec of SPECS) {
  const { text, preview } = entry(spec);
  console.log(`== ${spec.key}\n${preview.join("\n")}\n`);
  if (keys.includes(spec.key)) source = placeEntry(source, spec, text);
}
if (keys.length) {
  writeFileSync(FILE, source);
  console.log(`Wrote ${keys.join(", ")} into ${FILE}.`);
}
