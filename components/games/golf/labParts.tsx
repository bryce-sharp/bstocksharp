"use client";

import * as React from "react";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { FONT_STACK, drawCells } from "@/components/misc/winter/canvas";
import { Grid } from "@/components/misc/winter/paint";
import type { Hole } from "./course";
import { INK, LINE, MAP_BG, MUTED } from "./ui";
import { composeMap, mapFocus, renderMap } from "./view";

// Panels, table cells and hole maps shared by the fairway.exe labs.

export const panelSx = { p: 2, bgcolor: "rgba(10,12,18,0.94)", color: INK, border: `1px solid ${LINE}`, fontFamily: FONT_STACK } as const;
export const smallText = { fontFamily: FONT_STACK, color: MUTED, fontSize: 13 } as const;
export const cellSx = { fontFamily: FONT_STACK, fontSize: 13, color: INK, borderColor: LINE, py: 0.75, px: 1 } as const;
export const headSx = { ...cellSx, color: MUTED } as const;
const CELL_H = 11;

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

/** A map of the whole hole, tee at the bottom, redrawn when its size changes. */
export function HoleMap({ hole, label, height = 520 }: { hole: Hole; label: string; height?: number }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const buckets = new Map<number, number[]>();
    const watch = new ResizeObserver(() => paintMap(canvas, hole, buckets));
    watch.observe(canvas);
    return () => watch.disconnect();
  }, [hole]);
  return <canvas ref={ref} role="img" aria-label={label} style={{ display: "block", width: "100%", height }} />;
}

export function Section({ title, about, children }: { title: string; about: string; children: React.ReactNode }) {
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
