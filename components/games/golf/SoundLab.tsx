"use client";

import * as React from "react";
import Link from "@/components/shared/AppLink";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import { setVolumes } from "@/components/games/audio";
import { FONT_STACK } from "@/components/misc/winter/canvas";
import { DEFAULT_PICKS, MOMENTS, STYLES, loadPicks, playHole, savePicks, sweepHold, type Hold, type Moment, type Picks, type Style } from "./sounds";
import { ACCENT, Choices, INK, LINE, MUTED, PAGE } from "./ui";

const panelSx = { p: 2, bgcolor: "rgba(10,12,18,0.94)", color: INK, border: `1px solid ${LINE}`, fontFamily: FONT_STACK } as const;
const smallText = { fontFamily: FONT_STACK, color: MUTED, fontSize: 13 } as const;

/** Every moment of a round with its sound choices side by side: play them, pick one each, and hear the picks in a pretend hole or the mockup. */
export default function SoundLab() {
  const [picks, setPicks] = React.useState<Picks>(loadPicks);
  const [effects, setEffects] = React.useState(0.7);
  const [backdrop, setBackdrop] = React.useState(0.35);
  const [cases, setCases] = React.useState<Record<string, string>>(() => Object.fromEntries(MOMENTS.map((m) => [m.id, m.cases[0].id])));
  /** What is playing: the pretend hole, or one choice as `moment:variant`; at most one at a time. */
  const [playing, setPlaying] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const stopRef = React.useRef<(() => void) | null>(null);

  const stop = React.useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(null);
  }, []);
  React.useEffect(() => stop, [stop]);

  const choose = (next: Picks) => {
    setPicks(next);
    savePicks(next);
  };
  const pickStyle = (style: Style) => choose(Object.fromEntries(MOMENTS.map((m) => [m.id, m.variants.find((v) => v.style === style)?.id ?? picks[m.id]])));
  const louder = () => setVolumes(effects, backdrop);

  /** Plays one choice with the moment's chosen case; a lasting sound plays until stopped, or along its meter sweep. */
  const play = (m: Moment, variantId: string, c = cases[m.id]) => {
    stop();
    louder();
    const key = `${m.id}:${variantId}`;
    if (m.kind === "once") {
      m.variants.find((v) => v.id === variantId)?.play(c, m.cases.find((k) => k.id === c)?.size ?? 0);
      return;
    }
    const hold: Hold | undefined = m.variants.find((v) => v.id === variantId)?.start(c, m.cases.find((k) => k.id === c)?.size ?? 0);
    if (!hold) return;
    const sweep = m.sweeps?.[c];
    stopRef.current = sweep ? sweepHold(hold, sweep, () => setPlaying((p) => (p === key ? null : p))) : hold.stop;
    setPlaying(key);
  };
  const pickCase = (m: Moment, c: string) => {
    setCases((all) => ({ ...all, [m.id]: c }));
    if (m.kind === "hold" && !m.sweeps && playing?.startsWith(`${m.id}:`)) play(m, playing.slice(m.id.length + 1), c);
  };
  const pretendHole = () => {
    if (playing === "hole") return stop();
    stop();
    louder();
    stopRef.current = playHole(picks);
    setPlaying("hole");
  };
  const copyPicks = async () => {
    const lines = MOMENTS.map((m) => `${m.name}: ${m.variants.find((v) => v.id === picks[m.id])?.name ?? "?"}`);
    await navigator.clipboard.writeText(lines.join("\n")).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  const volumes = (fx: number, bg: number) => {
    setEffects(fx);
    setBackdrop(bg);
    setVolumes(fx, bg);
  };

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: PAGE, color: INK, px: { xs: 1.5, md: 3 }, py: { xs: 2, md: 4 } }}>
      <Stack spacing={3} sx={{ maxWidth: 1200, mx: "auto" }}>
        <Paper elevation={0} sx={panelSx}>
          <Typography variant="h4" component="h1" sx={{ fontFamily: FONT_STACK, color: ACCENT }}>
            fairway.exe sound lab
          </Typography>
          <Typography sx={{ ...smallText, mt: 1, maxWidth: 760 }}>
            The browser makes every sound, so there are no audio files. Most moments come in three looks. Play each choice, pick one for each moment, then
            hear your picks together in a pretend hole. The mockup plays the picks saved here.
          </Typography>
          <Stack direction="row" sx={{ gap: 2, mt: 2, flexWrap: "wrap", alignItems: "center" }}>
            <Button variant="contained" startIcon={playing === "hole" ? <StopIcon /> : <PlayArrowIcon />} onClick={pretendHole} sx={{ bgcolor: ACCENT, color: PAGE, "&:hover": { bgcolor: ACCENT } }}>
              {playing === "hole" ? "Stop the pretend hole" : "Play a pretend hole"}
            </Button>
            <Button variant="outlined" component={Link} href="/games/fairway" sx={{ color: ACCENT, borderColor: LINE }}>
              Play the mockup with these picks
            </Button>
            <Button variant="outlined" onClick={copyPicks} sx={{ color: ACCENT, borderColor: LINE }}>
              {copied ? "Copied" : "Copy my picks"}
            </Button>
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: { xs: 0, sm: 4 }, mt: 2, maxWidth: 640 }}>
            {(
              [
                ["Effects", effects, (v: number) => volumes(v, backdrop)],
                ["Background", backdrop, (v: number) => volumes(effects, v)],
              ] as const
            ).map(([label, value, change]) => (
              <Box key={label} sx={{ flex: 1 }}>
                <Typography sx={smallText}>
                  {label}: {Math.round(value * 100)}%
                </Typography>
                <Slider aria-label={`${label} volume`} size="small" min={0} max={1} step={0.05} value={value} onChange={(_, v) => change(v as number)} sx={{ color: ACCENT }} />
              </Box>
            ))}
          </Stack>
        </Paper>

        <Paper elevation={0} sx={panelSx}>
          <Typography variant="h6" component="h2" sx={{ fontFamily: FONT_STACK }}>
            Pick a whole look
          </Typography>
          <Typography sx={{ ...smallText, mb: 1.5 }}>Sets every moment that has this look. Moments without it keep their pick.</Typography>
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
            {STYLES.map((s) => (
              <Button key={s.id} variant="outlined" onClick={() => pickStyle(s.id)} sx={{ color: INK, borderColor: LINE, textTransform: "none", textAlign: "left", justifyContent: "flex-start", alignItems: "flex-start", flexDirection: "column", p: 1.5 }}>
                <Box component="span" sx={{ fontFamily: FONT_STACK, fontWeight: 700, color: ACCENT }}>
                  {s.name}
                </Box>
                <Box component="span" sx={{ ...smallText, mt: 0.5 }}>
                  {s.feel}
                </Box>
              </Button>
            ))}
          </Box>
          <Button size="small" onClick={() => choose(DEFAULT_PICKS)} sx={{ color: ACCENT, mt: 1 }}>
            Back to the starting picks
          </Button>
        </Paper>

        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "repeat(auto-fit, minmax(360px, 1fr))" } }}>
          {MOMENTS.map((m) => (
            <Paper key={m.id} elevation={0} component="section" aria-label={m.name} sx={panelSx}>
              <Typography variant="h6" component="h2" sx={{ fontFamily: FONT_STACK }}>
                {m.name}
              </Typography>
              <Typography sx={{ ...smallText, mb: 1.5 }}>{m.when}</Typography>
              {m.cases.length > 1 ? (
                <Box sx={{ mb: 1.5 }}>
                  <Choices label={`${m.name}: which case to play`} items={m.cases.map((c) => ({ value: c.id, label: c.name }))} value={cases[m.id]} onPick={(c) => pickCase(m, c)} />
                </Box>
              ) : null}
              <Stack spacing={0.75}>
                {m.variants.map((v) => {
                  const key = `${m.id}:${v.id}`;
                  const picked = picks[m.id] === v.id;
                  const silent = v.id === "none";
                  return (
                    <Box
                      key={v.id}
                      sx={{ display: "flex", gap: 1.25, alignItems: "center", p: 1, borderRadius: 1, border: `1px ${picked ? "solid" : "dashed"} ${picked ? ACCENT : "transparent"}`, bgcolor: picked ? "rgba(155,226,122,0.08)" : "transparent" }}
                    >
                      <Button
                        aria-label={playing === key ? `Stop ${v.name}` : `Play ${v.name}`}
                        disabled={silent}
                        onClick={() => (playing === key ? stop() : play(m, v.id))}
                        variant="outlined"
                        sx={{ minWidth: 40, width: 40, height: 36, p: 0, color: ACCENT, borderColor: LINE }}
                      >
                        {playing === key ? <StopIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}
                      </Button>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontFamily: FONT_STACK, fontWeight: 700, fontSize: 14 }}>{v.name}</Typography>
                        <Typography sx={{ ...smallText, fontSize: 12 }}>{v.feel}</Typography>
                      </Box>
                      <Box component="label" sx={{ display: "flex", alignItems: "center", gap: 0.5, cursor: "pointer", ...smallText, color: picked ? ACCENT : MUTED, fontWeight: picked ? 700 : 400 }}>
                        <input type="radio" name={`pick-${m.id}`} checked={picked} onChange={() => choose({ ...picks, [m.id]: v.id })} style={{ accentColor: ACCENT }} />
                        {picked ? "Picked" : "Pick"}
                      </Box>
                    </Box>
                  );
                })}
              </Stack>
            </Paper>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}
