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
import { todayKey } from "@/components/games/daily";
import { FONT_STACK } from "@/components/misc/winter/canvas";
import { TERRAIN_NAMES, strengthChoices } from "./course";
import { HoleMap, Section, cellSx, headSx, panelSx, smallText } from "./labParts";
import { ARC, ROUND_LIGHTS, monthHole, monthPlan, monthTerrain } from "./month";
import { FEATURE_ODDS } from "./odds";
import { ACCENT, INK, LINE, PAGE } from "./ui";

const addMonths = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y!, m! - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const monthName = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString(undefined, { month: "short", year: "numeric" });
};

/** The monthly 9 for any month: its theme, pars, hole types and a map of each hole. */
export default function MonthLab() {
  const [now] = React.useState(() => todayKey().slice(0, 7));
  const [key, setKey] = React.useState(now);
  const month = React.useMemo(() => monthPlan(key), [key]);
  const holes = React.useMemo(() => month.holes.map((plan) => ({ plan, hole: monthHole(month, plan) })), [month]);
  const yards = holes.reduce((sum, h) => sum + h.hole.length, 0);
  const coming = Array.from({ length: 24 }, (_, i) => addMonths(now, i));

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: PAGE, color: INK, px: { xs: 1.5, md: 3 }, py: { xs: 2, md: 4 } }}>
      <Stack spacing={3} sx={{ maxWidth: 1400, mx: "auto" }}>
        <Paper elevation={0} sx={panelSx}>
          <Typography variant="h4" component="h1" sx={{ fontFamily: FONT_STACK, color: ACCENT }}>
            fairway.exe month lab
          </Typography>
          <Typography sx={{ ...smallText, mt: 1, maxWidth: 820 }}>
            Each month has one course of 9 holes, the same for everyone, on one terrain. It has three par 3s, three par 4s and three par 5s, opens on a par 4, and
            never has the same par on two holes in a row. It eases in, is hardest on holes 4 to 6, and ends on a standout hole. The light moves through the round
            in one of a few ways, from {ROUND_LIGHTS.map((l) => l.name.toLowerCase()).join(", ")}, in one weather all month. The rules are in month.ts, so this
            page always matches the game.
          </Typography>
        </Paper>

        <Section title="Themes" about="Each month's terrain. A terrain never comes back within three months, and the longer one has waited, the likelier it is. Pick a month to see its course.">
          <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
            {coming.map((k) => (
              <Button
                key={k}
                size="small"
                variant={k === key ? "contained" : "outlined"}
                aria-pressed={k === key}
                onClick={() => setKey(k)}
                sx={{ ...(k === key ? { bgcolor: ACCENT, color: PAGE } : { color: ACCENT, borderColor: LINE }), flexDirection: "column", lineHeight: 1.3, minWidth: 92 }}
              >
                <span>{monthName(k)}</span>
                <span>{TERRAIN_NAMES[monthTerrain(k)].name}</span>
              </Button>
            ))}
          </Stack>
        </Section>

        <Section
          title={`${month.name}, ${monthName(key)}`}
          about={`Par 36, ${yards.toLocaleString()} yd, ${month.light.toLowerCase()}, ${month.weather} all month. A hole's level is its type's level (1 gentle to 3 hard), plus 1 for Islands or Big climbs and 2 for Tee and green or Chasms.`}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                {["Hole", "Par", "Yards", "Type", month.terrain === "mountains" ? "Hills" : "Fairway", "Level", "Aims for", "Time", ""].map((h, i) => (
                  <TableCell key={i} sx={headSx} align={i > 0 && i < 3 ? "right" : "left"}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {holes.map(({ plan, hole }, i) => (
                <TableRow key={plan.n}>
                  <TableCell sx={cellSx}>{plan.n}</TableCell>
                  <TableCell sx={cellSx} align="right">
                    {plan.par}
                  </TableCell>
                  <TableCell sx={cellSx} align="right">
                    {hole.length}
                  </TableCell>
                  <TableCell sx={cellSx}>{FEATURE_ODDS[plan.feature].name}</TableCell>
                  <TableCell sx={cellSx}>{strengthChoices(plan.course.terrain).find((c) => c.value === String(plan.course.strength))?.label}</TableCell>
                  <TableCell sx={cellSx}>{plan.level}</TableCell>
                  <TableCell sx={cellSx}>{i === 8 ? `${ARC[i]![0]} to ${ARC[i]![1]}, standout` : `${ARC[i]![0]} to ${ARC[i]![1]}`}</TableCell>
                  <TableCell sx={cellSx}>{plan.time}</TableCell>
                  <TableCell sx={cellSx}>
                    <Button size="small" variant="outlined" component={Link} href={`/games/fairway?month=${key}&hole=${plan.n}`} sx={{ color: ACCENT, borderColor: LINE }}>
                      Play it
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" } }}>
          {holes.map(({ plan, hole }) => (
            <Paper key={plan.n} elevation={0} component="section" aria-label={`Hole ${plan.n}`} sx={panelSx}>
              <Typography variant="h6" component="h3" sx={{ fontFamily: FONT_STACK }}>
                Hole {plan.n}: {FEATURE_ODDS[plan.feature].name}
              </Typography>
              <Typography sx={{ ...smallText, color: INK, mb: 1 }}>
                Par {plan.par}, {hole.length} yd, {hole.style.toLowerCase()}
              </Typography>
              <HoleMap hole={hole} height={380} label={`A map of hole ${plan.n}, tee at the bottom.`} />
            </Paper>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}
