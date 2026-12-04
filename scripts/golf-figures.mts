// The golfer's poses as shapes for scripts/winter-shade.mts; `npm run golf:figures` prints them, `-- address top` writes those into golfers.ts.
// Seen from behind the ball (right-handed, on the left, facing right); a row is 1.0 tall, a column 0.6 wide, y grows down, ground at the bottom.

import { readFileSync, writeFileSync } from "node:fs";
import { CELL_ASPECT, type Rgb } from "../components/misc/winter/paint.ts";
import { box, circle, cut, ellipse, entry, layer, placeEntry, poly, seg, union, type FigureSpec, type Layer, type Patch } from "./winter-shade.mts";

const CAP: Rgb = [0.93, 0.93, 0.9];
const SKIN: Rgb = [0.8, 0.62, 0.48];
const SHIRT: Rgb = [0.38, 0.56, 0.86];
const TROUSERS: Rgb = [0.76, 0.7, 0.54];
const SHOE: Rgb = [0.92, 0.92, 0.9];
const GLOVE: Rgb = [0.96, 0.96, 0.94];
const SHAFT: Rgb = [0.74, 0.76, 0.8];
const HEAD: Rgb = [0.34, 0.34, 0.38];

/** Every pose is drawn this much larger than its shapes. */
const SCALE = 1.25;

const capOn = (x: number, y: number) => cut(circle(x, y, 1.02), box(x - 2, y + 0.15, x + 2, y + 2));

/** A club shaft from (x0, y0) to (x1, y1) as a crisp line of cells, each with the stroke that matches the line's slope. */
function shaft(x0: number, y0: number, x1: number, y1: number): Patch[] {
  const [c0, r0, c1, r1] = [(x0 * SCALE) / CELL_ASPECT, y0 * SCALE, (x1 * SCALE) / CELL_ASPECT, y1 * SCALE];
  const angle = Math.atan2(r1 - r0, (c1 - c0) * CELL_ASPECT);
  const steep = Math.abs(Math.sin(angle));
  const ch = steep > 0.92 ? "|" : steep < 0.38 ? "-" : Math.sin(angle) * Math.cos(angle) > 0 ? "\\" : "/";
  const steps = Math.ceil(Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)));
  const seen = new Set<string>();
  const cells: Patch[] = [];
  for (let k = 0; k <= steps; k++) {
    const row = Math.floor(r0 + ((r1 - r0) * k) / steps);
    const col = Math.floor(c0 + ((c1 - c0) * k) / steps);
    if (seen.has(`${row},${col}`)) continue;
    seen.add(`${row},${col}`);
    cells.push([row, col, [ch, SHAFT]]);
  }
  return cells;
}

// Bent over the ball at the hips, knees flexed, arms hanging, the club running down to the ball on the right.
const address: Layer[] = [
  layer(ellipse(4.0, 15.55, 1.0, 0.4), SHOE, { bulge: 0.4 }),
  layer(seg(4.0, 15.2, 4.6, 12.0, 0.5), TROUSERS, { bulge: 0.5 }),
  layer(ellipse(4.9, 15.6, 1.05, 0.42), SHOE, { bulge: 0.4, casts: true }),
  layer(seg(4.6, 15.2, 5.3, 11.9, 0.55), TROUSERS, { bulge: 0.6 }),
  layer(seg(5.3, 11.9, 3.8, 8.9, 0.75), TROUSERS, { bulge: 0.8 }),
  layer(ellipse(3.5, 8.8, 1.3, 1.05), TROUSERS, { bulge: 0.9 }),
  layer(poly([2.5, 8.7], [5.3, 4.2], [6.9, 4.9], [5.8, 8.0], [4.7, 9.3]), SHIRT, { bulge: 1.4, casts: true }),
  layer(circle(7.35, 4.15, 0.92), SKIN, { bulge: 0.8 }),
  layer(capOn(7.2, 3.8), CAP, { bulge: 0.7, casts: true }),
  layer(seg(7.9, 3.95, 9.0, 4.45, 0.2), CAP, { bulge: 0.2, edge: 0.05 }),
  layer(seg(6.3, 5.0, 6.9, 6.8, 0.55), SHIRT, { bulge: 0.5 }),
  layer(seg(6.9, 6.8, 7.5, 10.0, 0.42), SKIN, { bulge: 0.4 }),
  layer(circle(7.6, 10.3, 0.52), GLOVE, { bulge: 0.4 }),
  layer(ellipse(11.0, 15.55, 0.62, 0.34), HEAD, { bulge: 0.3, edge: 0.05 }),
];

// The top of the backswing: shoulders turned away, hands up past the head, the club pointing down the target line.
const top: Layer[] = [
  layer(ellipse(4.0, 15.55, 1.0, 0.4), SHOE, { bulge: 0.4 }),
  layer(seg(4.0, 15.2, 4.5, 12.0, 0.5), TROUSERS, { bulge: 0.5 }),
  layer(ellipse(4.9, 15.6, 1.05, 0.42), SHOE, { bulge: 0.4, casts: true }),
  layer(seg(4.6, 15.2, 5.2, 11.9, 0.55), TROUSERS, { bulge: 0.6 }),
  layer(seg(5.2, 11.9, 3.9, 8.9, 0.75), TROUSERS, { bulge: 0.8 }),
  layer(ellipse(3.6, 8.8, 1.3, 1.05), TROUSERS, { bulge: 0.9 }),
  layer(poly([2.5, 8.6], [4.4, 4.1], [6.6, 4.6], [6.0, 8.0], [4.8, 9.3]), SHIRT, { bulge: 1.6, casts: true }),
  layer(seg(5.9, 4.9, 5.6, 2.6, 0.5), SHIRT, { bulge: 0.5 }),
  layer(circle(6.9, 4.05, 0.92), SKIN, { bulge: 0.8 }),
  layer(capOn(6.75, 3.7), CAP, { bulge: 0.7, casts: true }),
  layer(seg(7.45, 3.85, 8.55, 4.35, 0.2), CAP, { bulge: 0.2, edge: 0.05 }),
  layer(ellipse(9.9, 1.05, 0.55, 0.36), HEAD, { bulge: 0.3, edge: 0.05 }),
  layer(seg(4.6, 4.8, 5.3, 2.2, 0.45), SKIN, { bulge: 0.4 }),
  layer(circle(5.4, 1.9, 0.52), GLOVE, { bulge: 0.4 }),
];

// The finish: turned to face the target, so the camera sees the back, hands high on the left, the club over the shoulders.
const finish: Layer[] = [
  layer(ellipse(4.6, 15.6, 1.0, 0.4), SHOE, { bulge: 0.4 }),
  layer(seg(4.6, 15.2, 4.9, 10.4, 0.62), TROUSERS, { bulge: 0.6 }),
  layer(union(seg(5.6, 15.0, 5.3, 12.6, 0.52), seg(5.3, 12.6, 5.4, 10.2, 0.6)), TROUSERS, { bulge: 0.6, casts: true }),
  layer(ellipse(5.7, 15.35, 0.5, 0.5), SHOE, { bulge: 0.3 }),
  layer(ellipse(5.1, 9.9, 1.45, 0.95), TROUSERS, { bulge: 0.9 }),
  layer(poly([3.7, 9.5], [6.5, 9.5], [7.0, 5.3], [6.5, 4.5], [3.8, 4.5], [3.3, 5.3]), SHIRT, { bulge: 1.8, casts: true }),
  layer(circle(5.15, 3.55, 0.92), SKIN, { bulge: 0.8 }),
  layer(capOn(5.15, 3.3), CAP, { bulge: 0.7, casts: true }),
  layer(seg(3.9, 5.0, 3.1, 2.7, 0.48), SHIRT, { bulge: 0.5 }),
  layer(seg(6.3, 5.0, 3.6, 2.8, 0.48), SHIRT, { bulge: 0.5, casts: true }),
  layer(ellipse(9.1, 5.65, 0.6, 0.36), HEAD, { bulge: 0.3, edge: 0.05 }),
  layer(circle(3.1, 2.4, 0.55), GLOVE, { bulge: 0.4 }),
];

const pose = (key: string, name: string, note: string, layers: Layer[], patch: Patch[]): FigureSpec => ({
  key,
  group: "golfers",
  name,
  note,
  cols: 20,
  rows: 16,
  scale: SCALE,
  layers,
  patch,
});

const SPECS: FigureSpec[] = [
  pose("address", "Address", "Bent over the ball, knees flexed, arms hanging, the club down to the ball.", address, shaft(8.0, 10.9, 10.5, 15.2)),
  pose("top", "Top of the backswing", "Shoulders turned away, hands up past the head, the club pointing down the target line.", top, shaft(6.0, 1.8, 9.4, 1.15)),
  pose("finish", "Finish", "Turned to face the target, hands high on the left, the club over the shoulders.", finish, shaft(3.7, 2.8, 8.6, 5.4)),
];

const FILE = "components/games/golf/golfers.ts";
const keys = process.argv.slice(2);
const unknown = keys.filter((key) => !SPECS.some((spec) => spec.key === key));
if (unknown.length) {
  console.error(`No pose named ${unknown.join(", ")}. The poses are ${SPECS.map((spec) => spec.key).join(", ")}.`);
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
