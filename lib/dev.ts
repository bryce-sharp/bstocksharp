// Dev pages: tools for building the site (art sheets, labs). They exist only when
// the app runs locally (`next dev`); a production build answers them with "not
// found". Plain constants, so the app menu can count them on the client too.

/** True when running `next dev` on your own machine. */
export const isDevSite = process.env.NODE_ENV !== "production";

export type DevPage = { href: string; name: string; about: string };

/** The dev pages of one app; /dev lists the groups in this order. */
export type DevGroup = { app: string; pages: DevPage[] };

export const DEV_GROUPS: DevGroup[] = [
  {
    app: "Snug",
    pages: [
      { href: "/games/snug/art", name: "Snug art sheet", about: "Every Snug drawing on one page" },
      { href: "/games/snug/lab", name: "Snug month lab", about: "Sew any month outline on a sample month" },
      { href: "/games/snug/lab/sounds", name: "Snug sound lab", about: "Every sound choice, side by side" },
      { href: "/games/snug/lab/reveal", name: "Snug reveal lab", about: "The month's reveal, finished four ways" },
      { href: "/games/snug/lab/opening", name: "Snug opening and win lab", about: "How every board sews itself in, and ideas for the finish" },
      { href: "/games/snug/lab/themes", name: "Snug theme lab", about: "Seasonal decorations at phone and computer sizes" },
    ],
  },
  {
    app: "fairway.exe",
    pages: [
      { href: "/games/fairway", name: "fairway.exe mockup", about: "A daily hole of golf in text characters, seen from behind the golfer" },
      { href: "/games/fairway/lab/sounds", name: "fairway.exe sound lab", about: "Retro, lo-fi and clean sounds for every moment, side by side" },
      { href: "/games/fairway/lab/slopes", name: "fairway.exe slope lab", about: "Every way to show a green's slopes, side by side, on any green shape" },
      { href: "/games/fairway/lab/holes", name: "fairway.exe hole lab", about: "Every chance the daily hole is drawn from, and a map of each hole type on any course" },
      { href: "/games/fairway/lab/months", name: "fairway.exe month lab", about: "The monthly 9 for any month: its theme, pars, hole types and a map of each hole" },
    ],
  },
  {
    app: "Recipes",
    pages: [{ href: "/recipes/looks", name: "Recipes looks", about: "Look directions for Recipes, side by side" }],
  },
  {
    app: "Misc",
    pages: [{ href: "/misc/winter/figures", name: "Winter figures", about: "Every traveler and companion drawing in the winter scenes" }],
  },
];

export const DEV_PAGE_COUNT = DEV_GROUPS.reduce((n, g) => n + g.pages.length, 0);
