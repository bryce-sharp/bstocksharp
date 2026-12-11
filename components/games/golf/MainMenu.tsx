"use client";

import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import { FONT_STACK } from "@/components/misc/winter/canvas";
import { TERRAIN_NAMES, type Hole } from "./course";
import type { Month } from "./month";
import { describeSky } from "./sky";
import { ACCENT, INK, PAGE } from "./ui";

const buttonSx = {
  display: "block",
  width: "min(360px, 86%)",
  borderRadius: "10px",
  px: 1.75,
  py: 1.25,
  fontFamily: FONT_STACK,
  textAlign: "left",
  "&.Mui-focusVisible": { outline: `2px solid ${INK}`, outlineOffset: 3 },
} as const;
const titleSx = { display: "block", fontSize: 17, fontWeight: 700, letterSpacing: "0.04em" } as const;
const lineSx = { display: "block", fontSize: 12.5, mt: 0.25 } as const;

/** The main menu's two buttons over the circling green: today's hole, and the month's course with how many holes of its round are played. */
export default function MainMenu({ today, month, played, onToday, onMonthly }: { today: Hole; month: Month; played: number; onToday: () => void; onMonthly: () => void }) {
  const [y, m] = month.key.split("-").map(Number);
  const monthName = new Date(y!, m! - 1, 1).toLocaleDateString(undefined, { month: "long" });
  const progress = played === 9 ? " · round done" : played ? ` · ${played} of 9 played` : "";
  const todayLine = `${TERRAIN_NAMES[today.course.terrain].name} · Par ${today.par} · ${today.length} yd · ${describeSky(today.sky).toLowerCase()}`;
  return (
    <Box sx={{ position: "absolute", left: 0, right: 0, bottom: "7%", display: "flex", flexDirection: "column", alignItems: "center", gap: 1.25 }}>
      <ButtonBase autoFocus onClick={onToday} sx={{ ...buttonSx, bgcolor: ACCENT, color: PAGE }}>
        <Box component="span" sx={titleSx}>
          PLAY TODAY
        </Box>
        <Box component="span" sx={lineSx}>
          {todayLine}
        </Box>
      </ButtonBase>
      <ButtonBase onClick={onMonthly} sx={{ ...buttonSx, bgcolor: "rgba(10,12,18,0.9)", color: ACCENT, border: `1px solid ${ACCENT}` }}>
        <Box component="span" sx={titleSx}>
          PLAY MONTHLY
        </Box>
        <Box component="span" sx={{ ...lineSx, color: INK }}>
          {month.name} · {monthName}
          {progress}
        </Box>
      </ButtonBase>
    </Box>
  );
}
