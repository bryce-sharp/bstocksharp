"use client";

import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";

/** fairway.exe's page colors: the dark page, text, quieter text, lines between controls, and the green accent. */
export const PAGE = "#05080b";
export const INK = "#d8deea";
export const MUTED = "#9aa3b5";
export const LINE = "#2a3142";
export const ACCENT = "#9be27a";
/** The dark green behind a map of the hole. */
export const MAP_BG = "#06100a";

/** A row of small buttons where one is picked; the picked one is filled and pressed, not only a different color. */
export function Choices<T extends string>({ items, value, onPick, label }: { items: readonly { value: T; label: string }[]; value: T; onPick: (v: T) => void; label?: string }) {
  return (
    <Stack direction="row" role="group" aria-label={label} sx={{ gap: 0.5, flexWrap: "wrap" }}>
      {items.map((item) => (
        <Button
          key={item.value}
          size="small"
          variant={item.value === value ? "contained" : "outlined"}
          aria-pressed={item.value === value}
          onClick={() => onPick(item.value)}
          sx={item.value === value ? { bgcolor: ACCENT, color: PAGE, minWidth: 0 } : { color: ACCENT, borderColor: LINE, minWidth: 0 }}
        >
          {item.label}
        </Button>
      ))}
    </Stack>
  );
}
