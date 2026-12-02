// The registry of Misc pieces. Add a piece here (plus its route under app/misc) and it shows up in the /misc gallery.
export type MiscDef = {
  slug: string;
  name: string;
  tagline: string;
  href: string;
  /** A few lines of text art for the gallery card. */
  preview: string;
};

export const MISC: MiscDef[] = [
  {
    slug: "winter",
    name: "Winter night",
    tagline: "A snowy pine forest and a campfire, drawn in text characters.",
    href: "/misc/winter",
    preview: ["  .   *    .  ", "   /\\    /\\   ", "  /oA\\  /A@\\  ", " /A^o:\\/:o^A\\ ", "   ||  )(  || ", " _=_=_/XX\\_=_ "].join("\n"),
  },
];
