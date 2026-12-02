import { notFound } from "next/navigation";
import Link from "@/components/shared/AppLink";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import {
  COMPANIONS,
  COMPANION_KINDS,
  FIGURES,
  FIGURE_KINDS,
  figureCells,
  figureSize,
  scarfEnds,
  type FigureDef,
} from "@/components/misc/winter/figures";
import { DEFAULT_SETTINGS } from "@/components/misc/winter/scene";
import { SNOW, WARM, type Rgb } from "@/components/misc/winter/paint";
import { isDevSite } from "@/lib/dev";

export const metadata = { title: "Winter figures", robots: { index: false } };

const FONT = "600 13px/13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(Math.min(1, v) * 255)).join(" ")})`;

/** The figure on a strip of snow, lit from the right the way the campfire lights it; a scarf blows in the scene's usual wind. */
function Stage({ def }: { def: FigureDef }) {
  const { width, height } = figureSize(def);
  const cols = width + (def.scarf ? 8 : 4);
  const grid: ({ ch: string; c: Rgb } | null)[][] = Array.from({ length: height + 1 }, () => Array(cols).fill(null));
  for (let x = 0; x < cols; x++) {
    grid[height - 1][x] = { ch: x % 3 ? "_" : "=", c: [0.5, 0.52, 0.58] };
    grid[height][x] = { ch: x % 2 ? "=" : "-", c: [0.4, 0.42, 0.48] };
  }
  for (const cell of figureCells(def)) {
    const w = (0.3 + 0.4 * (cell.x / width)) * (cell.x > width / 2 ? 0.9 : 0.2);
    grid[cell.y][cell.x + 2] = {
      ch: String.fromCharCode(cell.code),
      c: cell.c.map((v, k) => v + WARM[k] * w) as Rgb,
    };
  }
  if (def.scarf) {
    const knot = def.scarf;
    for (const end of scarfEnds(DEFAULT_SETTINGS.wind, 0)) {
      const x = knot.x + end.dx + 2;
      const y = knot.y + end.dy;
      if (grid[y]?.[x] !== undefined) grid[y][x] = { ch: String.fromCharCode(end.code), c: knot.color.map((v) => v * end.shade) as Rgb };
    }
  }
  return (
    <Box
      component="pre"
      aria-hidden
      sx={{
        m: 0,
        py: 3,
        display: "flex",
        justifyContent: "center",
        font: FONT,
        color: css(SNOW),
        background: "radial-gradient(circle at 100% 85%, rgb(120 60 20 / 0.45), transparent 60%), #070a12",
      }}
    >
      <code style={{ font: "inherit" }}>
        {grid.map((row, y) => (
          <div key={y}>
            {row.map((cell, x) => (
              <span key={x} style={cell ? { color: css(cell.c) } : undefined}>
                {cell?.ch ?? " "}
              </span>
            ))}
          </div>
        ))}
      </code>
    </Box>
  );
}

/** One figure with its name, and links to see it in both scenes; `query` picks it there. */
function FigureCard({ def, query }: { def: FigureDef; query: string }) {
  return (
    <Card variant="outlined">
      <Stage def={def} />
      <CardContent>
        <Stack spacing={1.5}>
          <Box>
            <Typography variant="h6" component="h3">
              {def.name}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {def.note}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="outlined" component={Link} href={`/misc/winter?${query}`}>
              By the fire
            </Button>
            <Button size="small" variant="outlined" component={Link} href={`/misc/winter?scene=aurora&${query}`}>
              On the lookout
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

const GRID = { display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } };

// A dev page (lib/dev): only on your own machine.
export default function FiguresPage() {
  if (!isDevSite) notFound();
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2, md: 6 } }}>
      <Stack spacing={1} sx={{ mb: 4 }}>
        <Typography variant="h3" component="h1">
          Winter figures
        </Typography>
        <Typography variant="h6" component="p" sx={{ color: "text.secondary", fontWeight: 400 }}>
          Every drawing at the size it has in the scene, with the fire on its right. The settings panel picks among them.
        </Typography>
      </Stack>
      <Typography variant="h5" component="h2" sx={{ mb: 2 }}>
        Travelers
      </Typography>
      <Box sx={{ ...GRID, mb: 5 }}>
        {FIGURE_KINDS.map((kind) => (
          <FigureCard key={kind} def={FIGURES[kind]} query={`figure=${kind}`} />
        ))}
      </Box>
      <Typography variant="h5" component="h2" sx={{ mb: 2 }}>
        Companions
      </Typography>
      <Box sx={GRID}>
        {COMPANION_KINDS.map((kind) => (
          <FigureCard key={kind} def={COMPANIONS[kind]} query={`companion=${kind}`} />
        ))}
      </Box>
    </Container>
  );
}
