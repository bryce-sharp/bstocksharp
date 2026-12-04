// Dev pages: tools for building the site (art sheets, labs). They exist only when
// the app runs locally (`next dev`); a production build answers them with "not
// found". Plain constants, so the app menu can list them on the client too.

/** True when running `next dev` on your own machine. */
export const isDevSite = process.env.NODE_ENV !== "production";

export type DevPage = { href: string; name: string; about: string };

export const DEV_PAGES: DevPage[] = [
  { href: "/games/snug/art", name: "Snug art sheet", about: "Every Snug drawing on one page" },
  { href: "/games/snug/lab", name: "Snug month lab", about: "Sew any month outline on a sample month" },
  { href: "/games/snug/lab/sounds", name: "Snug sound lab", about: "Every sound choice, side by side" },
  { href: "/games/snug/lab/reveal", name: "Snug reveal lab", about: "The month's reveal, finished four ways" },
  { href: "/games/snug/lab/opening", name: "Snug opening and win lab", about: "How every board sews itself in, and ideas for the finish" },
  { href: "/games/snug/lab/themes", name: "Snug theme lab", about: "Seasonal decorations at phone and computer sizes" },
  { href: "/games/fairway", name: "fairway.exe mockup", about: "A daily hole of golf in text characters, seen from behind the golfer" },
  { href: "/recipes/looks", name: "Recipes looks", about: "Look directions for Recipes, side by side" },
  { href: "/misc/winter/figures", name: "Winter figures", about: "Every traveler and companion drawing in the winter scenes" },
];
