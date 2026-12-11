"use client";

import * as React from "react";
import Link from "@/components/shared/AppLink";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { FONT_STACK, drawCells } from "@/components/misc/winter/canvas";
import { Grid } from "@/components/misc/winter/paint";
import { GREEN_NAMES, GREEN_SHAPES, TERRAINS, TERRAIN_NAMES, generateHole, strengthChoices, type Course, type GreenShape, type Hole, type Terrain } from "./course";
import {
  CLIMBS,
  CLIMB_NAMES,
  COURSE_ODDS,
  FEATURES,
  FEATURE_ODDS,
  GROUND_ODDS,
  PARS,
  PAR_ODDS,
  SHAPES,
  SHAPE_ODDS,
  climbSize,
  climbWeights,
  featureFits,
  featureShares,
  greenWeights,
  shapesFor,
  type Climb,
  type Feature,
  type Par,
  type ShapeId,
} from "./odds";
import { ACCENT, Choices, INK, LINE, MAP_BG, MUTED, PAGE } from "./ui";
import { composeMap, mapFocus, renderMap } from "./view";

const panelSx = { p: 2, bgcolor: "rgba(10,12,18,0.94)", color: INK, border: `1px solid ${LINE}`, fontFamily: FONT_STACK } as const;
const smallText = { fontFamily: FONT_STACK, color: MUTED, fontSize: 13 } as const;
const cellSx = { fontFamily: FONT_STACK, fontSize: 13, color: INK, borderColor: LINE, py: 0.75, px: 1 } as const;
const headSx = { ...cellSx, color: MUTED } as const;
const CELL_H = 11;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const COURSE_TOTAL = sum(COURSE_ODDS.map((c) => c.weight));
const parShare = (p: Par) => PAR_ODDS[p] / sum(PARS.map((q) => PAR_ODDS[q]));

/** A chance as a percent: whole numbers from 10% up, one decimal below, and a dash for never. */
const pct = (x: number) => (x <= 0 ? "-" : x >= 0.1 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`);

/** A feature's share of all the holes on a course, over every par. */
const onCourse = (f: Feature, course: Course) => sum(PARS.map((p) => parShare(p) * featureShares(p, course)[f]));

/** Every course and strength a day can have, with its share of days. */
const DAYS = COURSE_ODDS.flatMap((c) => c.strengths.map((strength) => ({ course: { terrain: c.terrain, strength }, share: c.weight / COURSE_TOTAL / c.strengths.length })));

/** A feature's share of every day's hole, over every course, strength and par. */
const ANY_DAY = Object.fromEntries(FEATURES.map((f) => [f, sum(DAYS.map((d) => d.share * onCourse(f, d.course)))])) as Record<Feature, number>;

/** A shape's share of its par's holes over every day, since a hole type that needs a bend draws only bent shapes. */
function shapeOfPar(s: ShapeId): number {
  const { par, weight } = SHAPE_ODDS[s];
  const drawn = (f: Feature) => {
    const from = shapesFor(par, f);
    return from.includes(s) ? weight / sum(from.map((t) => SHAPE_ODDS[t].weight)) : 0;
  };
  return sum(DAYS.map((d) => d.share * sum(FEATURES.map((f) => featureShares(par, d.course)[f] * drawn(f)))));
}

/** A green shape's share of every day's hole, since some hole types always have their own green. */
function greenShare(s: GreenShape): number {
  const drawn = (f: Feature) => {
    const w = greenWeights(f);
    return (w[s] ?? 0) / sum(GREEN_SHAPES.map((t) => w[t] ?? 0));
  };
  return sum(DAYS.map((d) => d.share * sum(PARS.map((p) => parShare(p) * sum(FEATURES.map((f) => featureShares(p, d.course)[f] * drawn(f)))))));
}

/** Each climb's share of a row's holes over every par, hole type and strength (each equally likely), in words, such as "Rolling 55%, Downhill 27%". */
function climbWords(courses: readonly Course[]): string {
  const share = (c: Climb) =>
    sum(
      courses.flatMap((course) =>
        PARS.flatMap((p) =>
          FEATURES.map((f) => {
            const w = climbWeights(course, f);
            return (parShare(p) * featureShares(p, course)[f] * ((w[c] ?? 0) / sum(CLIMBS.map((k) => w[k] ?? 0)))) / courses.length;
          }),
        ),
      ),
    );
  return CLIMBS.map((c) => ({ c, x: share(c) }))
    .filter(({ x }) => x > 0)
    .map(({ c, x }) => `${CLIMB_NAMES[c]} ${pct(x)}`)
    .join(", ");
}

/** The ground's rows: each lowland course over the fairway settings a day draws, then the mountains at each hills setting. */
const GROUND_ROWS: { name: string; courses: Course[] }[] = [
  ...COURSE_ODDS.filter((c) => c.terrain !== "mountains").map((c) => ({ name: TERRAIN_NAMES[c.terrain].name, courses: c.strengths.map((strength) => ({ terrain: c.terrain, strength })) })),
  ...strengthChoices("mountains").map((c) => ({ name: `Mountains, ${c.label}`, courses: [{ terrain: "mountains" as const, strength: Number(c.value) }] })),
];

/** What the hole types that always have their own green get, in words. */
const OWN_GREENS = FEATURES.flatMap((f) => {
  const own = FEATURE_ODDS[f].green;
  return own ? [`${FEATURE_ODDS[f].name} holes always have a ${GREEN_NAMES[own].name} green`] : [];
}).join(", and ");

/** Where a feature can come up, in words. */
function whereWords(f: Feature): string {
  const row = FEATURE_ODDS[f];
  const names = (ts: readonly Terrain[]) => ts.map((t) => TERRAIN_NAMES[t].name).join(", ");
  return [
    row.only && `${names(row.only)} only`,
    row.not && `not ${names(row.not)}`,
    row.wholeFairway && "needs the full fairway",
    row.bent && "bent holes only",
    row.chasm && "a chasm in the mountains, none on Gentle hills",
    row.shape && `its own shape: ${SHAPE_ODDS[row.shape].name}`,
    row.green && `always a ${GREEN_NAMES[row.green].name} green`,
    row.climb && `always ${CLIMB_NAMES[row.climb]}`,
    row.noTerraces && "no terraces in the mountains",
  ]
    .filter(Boolean)
    .join("; ");
}

/** How a course's strengths split, in words, such as "Full fairway 20%, Islands 60%". */
function strengthWords(terrain: Terrain, strengths: readonly number[]): string {
  return strengthChoices(terrain)
    .map(({ value, label }) => ({ label, n: strengths.filter((s) => String(s) === value).length }))
    .filter(({ n }) => n > 0)
    .map(({ label, n }) => `${label} ${pct(n / strengths.length)}`)
    .join(", ");
}

/** Draws the whole hole as the full map shows it, tee at the bottom. */
function paintMap(canvas: HTMLCanvasElement, hole: Hole, buckets: Map<number, number[]>) {
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!ctx || !width || !height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `600 ${CELL_H}px ${FONT_STACK}`;
  ctx.textBaseline = "top";
  const cellW = ctx.measureText("M").width;
  const frame = new Grid(Math.floor(width / cellW), Math.floor(height / CELL_H));
  const map = renderMap(hole, frame.cols, frame.rows, hole.tee, mapFocus(hole, hole.tee, "hole", []));
  composeMap(map, frame, 0, 0, { hole, ball: hole.tee, aim: null, marks: [], samples: null, upTo: 0, history: [] });
  ctx.fillStyle = MAP_BG;
  ctx.fillRect(0, 0, width, height);
  drawCells(ctx, frame, cellW, CELL_H, buckets);
}

function HoleMap({ hole, label }: { hole: Hole; label: string }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const buckets = new Map<number, number[]>();
    const watch = new ResizeObserver(() => paintMap(canvas, hole, buckets));
    watch.observe(canvas);
    return () => watch.disconnect();
  }, [hole]);
  return <canvas ref={ref} role="img" aria-label={label} style={{ display: "block", width: "100%", height: 520 }} />;
}

function Section({ title, about, children }: { title: string; about: string; children: React.ReactNode }) {
  return (
    <Paper elevation={0} component="section" aria-label={title} sx={panelSx}>
      <Typography variant="h6" component="h2" sx={{ fontFamily: FONT_STACK }}>
        {title}
      </Typography>
      <Typography sx={{ ...smallText, mb: 1.5, maxWidth: 820 }}>{about}</Typography>
      <Box sx={{ overflowX: "auto" }}>{children}</Box>
    </Paper>
  );
}

/** Every chance the daily hole is drawn from, and a map of each hole type on any course. */
export default function HoleLab() {
  const [course, setCourse] = React.useState<Course>({ terrain: "parkland", strength: 0 });
  const [round, setRound] = React.useState(1);

  const gallery = React.useMemo(
    () =>
      FEATURES.filter((f) => featureFits(f, course)).map((f) => {
        const seed = `hole-lab-${round}-${f}`;
        return { f, seed, hole: generateHole(seed, { course, feature: f }) };
      }),
    [course, round],
  );

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: PAGE, color: INK, px: { xs: 1.5, md: 3 }, py: { xs: 2, md: 4 } }}>
      <Stack spacing={3} sx={{ maxWidth: 1400, mx: "auto" }}>
        <Paper elevation={0} sx={panelSx}>
          <Typography variant="h4" component="h1" sx={{ fontFamily: FONT_STACK, color: ACCENT }}>
            fairway.exe hole lab
          </Typography>
          <Typography sx={{ ...smallText, mt: 1, maxWidth: 820 }}>
            Every chance the daily hole is drawn from. Each day draws a course, then a par, then a hole type that fits both, then a shape for that par. A hole
            type that needs a bend draws only from the shapes that bend. The numbers come from odds.ts, so this page always matches the game.
          </Typography>
        </Paper>

        <Section title="Course" about="How often each course comes up, and how its fairway or hills are drawn.">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headSx}>Course</TableCell>
                <TableCell sx={headSx} align="right">
                  Chance
                </TableCell>
                <TableCell sx={headSx}>Fairway or hills</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {COURSE_ODDS.map((c) => (
                <TableRow key={c.terrain}>
                  <TableCell sx={cellSx}>{TERRAIN_NAMES[c.terrain].name}</TableCell>
                  <TableCell sx={cellSx} align="right">
                    {pct(c.weight / COURSE_TOTAL)}
                  </TableCell>
                  <TableCell sx={cellSx}>{strengthWords(c.terrain, c.strengths)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title="Par and shape" about="How often each par comes up, then each shape within its par.">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headSx}>Par</TableCell>
                <TableCell sx={headSx}>Shape</TableCell>
                <TableCell sx={headSx} align="right">
                  Of its par
                </TableCell>
                <TableCell sx={headSx} align="right">
                  Of all holes
                </TableCell>
                <TableCell sx={headSx}>Bends</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {SHAPES.map((s) => {
                const { par, name, bent } = SHAPE_ODDS[s];
                const ofPar = shapeOfPar(s);
                return (
                  <TableRow key={s}>
                    <TableCell sx={cellSx}>
                      {par} ({pct(parShare(par))})
                    </TableCell>
                    <TableCell sx={cellSx}>{name}</TableCell>
                    <TableCell sx={cellSx} align="right">
                      {pct(ofPar)}
                    </TableCell>
                    <TableCell sx={cellSx} align="right">
                      {pct(ofPar * parShare(par))}
                    </TableCell>
                    <TableCell sx={cellSx}>{bent ? "yes" : "no"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>

        <Section
          title="Ground"
          about="How each course rises and falls. A high tee stands about 12 to 26 yd above the fairway times the climb size; a raised green, 6 to 12 yd times it. A tee box rises up to its yards on a hole that does not fall from the tee. Lakes and the sea always lie level."
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headSx}>Course</TableCell>
                <TableCell sx={headSx}>Climbs</TableCell>
                <TableCell sx={headSx} align="right">
                  Climb size
                </TableCell>
                <TableCell sx={headSx} align="right">
                  High tee
                </TableCell>
                <TableCell sx={headSx} align="right">
                  Tee box
                </TableCell>
                <TableCell sx={headSx} align="right">
                  Ground beside
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {GROUND_ROWS.map(({ name, courses }) => {
                const course = courses[0];
                const size = climbSize(course);
                const { box, hills } = GROUND_ODDS[course.terrain];
                return (
                  <TableRow key={name}>
                    <TableCell sx={cellSx}>{name}</TableCell>
                    <TableCell sx={cellSx}>{climbWords(courses)}</TableCell>
                    <TableCell sx={cellSx} align="right">
                      {size.toFixed(2)}
                    </TableCell>
                    <TableCell sx={cellSx} align="right">
                      {Math.round(12 * size)} to {Math.round(26 * size)} yd
                    </TableCell>
                    <TableCell sx={cellSx} align="right">
                      {box ? `up to ${box} yd` : "-"}
                    </TableCell>
                    <TableCell sx={cellSx} align="right">
                      up to {hills} yd
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>

        <Section title="Green" about={`How often each green shape comes up over every day. Every green has slopes to read. ${OWN_GREENS}.`}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headSx}>Green</TableCell>
                <TableCell sx={headSx} align="right">
                  Chance
                </TableCell>
                <TableCell sx={headSx}>Shape</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {GREEN_SHAPES.map((s) => (
                <TableRow key={s}>
                  <TableCell sx={cellSx}>{GREEN_NAMES[s].name}</TableCell>
                  <TableCell sx={cellSx} align="right">
                    {pct(greenShare(s))}
                  </TableCell>
                  <TableCell sx={{ ...cellSx, color: MUTED }}>{GREEN_NAMES[s].about}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Paper elevation={0} sx={panelSx}>
          <Stack spacing={1.5}>
            <Typography sx={smallText}>Pick a course for the hole type table and the maps below.</Typography>
            <Choices
              label="Course"
              items={TERRAINS.map((t) => ({ value: t, label: TERRAIN_NAMES[t].name }))}
              value={course.terrain}
              onPick={(terrain) => setCourse({ ...course, terrain })}
            />
            <Choices
              label={course.terrain === "mountains" ? "Hills" : "Fairway"}
              items={strengthChoices(course.terrain)}
              value={String(course.strength)}
              onPick={(v) => setCourse({ ...course, strength: Number(v) })}
            />
          </Stack>
        </Paper>

        <Section
          title="Hole type"
          about={`Each hole type's share of the holes on each par of ${TERRAIN_NAMES[course.terrain].name} (${strengthChoices(course.terrain).find((c) => c.value === String(course.strength))?.label}), of all this course's holes, and of every day's hole on any course.`}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headSx}>Hole type</TableCell>
                {PARS.map((p) => (
                  <TableCell key={p} sx={headSx} align="right">
                    Par {p}
                  </TableCell>
                ))}
                <TableCell sx={headSx} align="right">
                  This course
                </TableCell>
                <TableCell sx={headSx} align="right">
                  Any day
                </TableCell>
                <TableCell sx={headSx}>Where</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {FEATURES.map((f) => (
                <TableRow key={f}>
                  <TableCell sx={cellSx}>{FEATURE_ODDS[f].name}</TableCell>
                  {PARS.map((p) => (
                    <TableCell key={p} sx={cellSx} align="right">
                      {pct(featureShares(p, course)[f])}
                    </TableCell>
                  ))}
                  <TableCell sx={cellSx} align="right">
                    {pct(onCourse(f, course))}
                  </TableCell>
                  <TableCell sx={cellSx} align="right">
                    {pct(ANY_DAY[f])}
                  </TableCell>
                  <TableCell sx={{ ...cellSx, color: MUTED }}>{whereWords(f)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
          <Typography variant="h6" component="h2" sx={{ fontFamily: FONT_STACK }}>
            Every hole type on this course
          </Typography>
          <Button variant="outlined" onClick={() => setRound((n) => n + 1)} sx={{ color: ACCENT, borderColor: LINE }}>
            New holes
          </Button>
        </Stack>
        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" } }}>
          {gallery.map(({ f, seed, hole }) => (
            <Paper key={f} elevation={0} component="section" aria-label={FEATURE_ODDS[f].name} sx={panelSx}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", gap: 1, mb: 1 }}>
                <Typography variant="h6" component="h3" sx={{ fontFamily: FONT_STACK }}>
                  {FEATURE_ODDS[f].name}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  component={Link}
                  href={`/games/fairway?seed=${seed}&terrain=${course.terrain}&strength=${course.strength}&type=${f}`}
                  sx={{ color: ACCENT, borderColor: LINE, flexShrink: 0 }}
                >
                  Play it
                </Button>
              </Stack>
              <Typography sx={smallText}>{FEATURE_ODDS[f].about}</Typography>
              <Typography sx={{ ...smallText, color: INK, my: 1 }}>
                Par {hole.par}, {hole.length} yd, {hole.style.toLowerCase()}
              </Typography>
              <HoleMap hole={hole} label={`A map of the ${FEATURE_ODDS[f].name.toLowerCase()} hole, tee at the bottom.`} />
            </Paper>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}
