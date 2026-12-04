/** Hides an element from sight but keeps it for screen readers; works as `style` and as `sx`. */
export const visuallyHidden = { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;
