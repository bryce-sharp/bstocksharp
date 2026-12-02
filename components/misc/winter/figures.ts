import { CELL_ASPECT, type Rgb } from "./paint";

// The travelers a scene can show, and their animal companions. `art` holds each cell's character and `paint` its color letter, read from `colors`.
// A cell belongs to the figure when it has a letter, so a painted space hides what is behind it. The fire is on the right.

export type FigureKind = "faceless" | "scarf" | "hooded" | "brimmed";

export type CompanionKind = "dog" | "husky" | "terrier";

export type TravelerKind = "man" | "mage";

export type FigureDef = {
  name: string;
  note: string;
  art: string;
  paint: string;
  colors: Record<string, Rgb>;
  /** Color letters that pulse softly, such as a glowing stone. */
  glows?: string;
  /** A second pose with the same colors, which the scene shows in short bursts, such as a wagging tail. */
  alt?: { art: string; paint: string };
  /** The knot of a scarf, in cells from the top left, and its color; the scene draws the loose ends, which the wind blows. */
  scarf?: { x: number; y: number; color: Rgb };
};

export const FIGURES: Record<FigureKind, FigureDef> = {
  faceless: {
    name: "Faceless mage",
    note: "A tall red hat flaring into a wide brim, no face beneath it, a staff with a teal stone.",
    art: String.raw`


          :+
 @@@      *#
  *       @%-
  #      *@%#
  #     -@@@%+
  #     @@@%%#-
  *   +%#******+.
  *+###############.
  *  . .++- +=.
  ---:.#@%=-##*.
  #   =@%#=:##*=
  #   %@%#=.###*.
  #  -@%%#-:###*-
  #  *@%##-:*##*+
  #  %#**+:-=+*++.
  * .-::.. ....::.`,
    paint: String.raw`

           a
          bc
 ddd      efa
  g      ahij
  g      ehikl
  g     jhhmfc
  g     hhmmmfj
  g   cffeenenkcb
  gjocccccccococccop
  q  rrrsstussvr
  wxyyrzAByrzzsv
  g   sACztuzzzsr
  g   BACzyuzzzDv
  g  yACBzruzzzDE
  g  DABzzruszzzsr
  g rAzFssGHysDssr
  I ryyJJJuuGJJyyr`,
    colors: {
      a: [0.35, 0.1, 0.1],
      b: [0.45, 0.1, 0.1],
      c: [0.65, 0.15, 0.15],
      d: [0.45, 1, 0.8],
      e: [0.7, 0.2, 0.15],
      f: [0.8, 0.2, 0.15],
      g: [0.5, 0.35, 0.2],
      h: [0.9, 0.2, 0.2],
      i: [0.85, 0.2, 0.15],
      j: [0.55, 0.15, 0.1],
      k: [0.75, 0.2, 0.15],
      l: [0.4, 0.1, 0.1],
      m: [0.85, 0.2, 0.2],
      n: [0.7, 0.15, 0.15],
      o: [0.6, 0.15, 0.15],
      p: [0.35, 0.1, 0.05],
      q: [0.45, 0.3, 0.2],
      r: [0.15, 0.15, 0.2],
      s: [0.25, 0.25, 0.3],
      t: [0.2, 0.2, 0.2],
      u: [0.1, 0.1, 0.15],
      v: [0.2, 0.15, 0.2],
      w: [0.45, 0.35, 0.25],
      x: [0.25, 0.25, 0.25],
      y: [0.2, 0.2, 0.25],
      z: [0.3, 0.3, 0.35],
      A: [0.35, 0.35, 0.4],
      B: [0.3, 0.3, 0.4],
      C: [0.35, 0.3, 0.4],
      D: [0.3, 0.25, 0.35],
      E: [0.25, 0.2, 0.25],
      F: [0.25, 0.25, 0.35],
      G: [0.15, 0.15, 0.15],
      H: [0.15, 0.1, 0.15],
      I: [0.5, 0.3, 0.2],
      J: [0.2, 0.15, 0.15],
    },
    glows: "d",
  },
  scarf: {
    name: "Faceless mage, scarf",
    note: "The faceless mage with a golden scarf whose loose ends blow in the wind.",
    art: String.raw`


          :=
 @@@      *#
  *       @#-
  *      *@%*
  *     -@@%#+
  *     %@%%%#:
  *   =##*+++**+.
  *+**#*#***#******.
  +  . .*%@@%*.
  --::.*%#=-#*+.
  *   =%%#-:##*=
  *   #%##=.##*+.
  *  :%%##-.##*+-
  *  *%###-:*##*=
  *  %*+++:-=++++.
  + .-:... ....::.`,
    paint: String.raw`

           a
          bc
 ddd      efa
  g      ahij
  k      ehilm
  k     jhhnio
  k     nhniifp
  k   ciieoooelob
  qjcccccccccccccccr
  g  sstuvwwvxys
  zABBsCDCEsCCFE
  k   FDGCEHCCIFs
  k   CDCCEHCCCFE
  k  BDGCCsHCCCFB
  k  FDCCCsHFCCIFs
  k sDCFFFJHBFFFFs
  g sBBKKKHHJKKtBs`,
    colors: {
      a: [0.35, 0.1, 0.1],
      b: [0.45, 0.1, 0.1],
      c: [0.6, 0.15, 0.15],
      d: [0.45, 1, 0.8],
      e: [0.7, 0.15, 0.15],
      f: [0.75, 0.2, 0.15],
      g: [0.45, 0.3, 0.2],
      h: [0.9, 0.2, 0.2],
      i: [0.8, 0.2, 0.15],
      j: [0.55, 0.15, 0.1],
      k: [0.5, 0.35, 0.2],
      l: [0.7, 0.2, 0.15],
      m: [0.4, 0.1, 0.1],
      n: [0.85, 0.2, 0.15],
      o: [0.65, 0.15, 0.15],
      p: [0.5, 0.15, 0.1],
      q: [0.5, 0.3, 0.2],
      r: [0.35, 0.1, 0.05],
      s: [0.15, 0.15, 0.2],
      t: [0.2, 0.2, 0.2],
      u: [0.7, 0.6, 0.3],
      v: [1, 0.85, 0.35],
      w: [1, 0.95, 0.4],
      x: [0.85, 0.65, 0.3],
      y: [0.35, 0.3, 0.2],
      z: [0.45, 0.3, 0.25],
      A: [0.25, 0.2, 0.25],
      B: [0.2, 0.2, 0.25],
      C: [0.3, 0.3, 0.35],
      D: [0.35, 0.3, 0.4],
      E: [0.2, 0.15, 0.2],
      F: [0.25, 0.25, 0.3],
      G: [0.3, 0.3, 0.4],
      H: [0.1, 0.1, 0.15],
      I: [0.3, 0.25, 0.35],
      J: [0.15, 0.15, 0.15],
      K: [0.2, 0.15, 0.15],
    },
    glows: "d",
    scarf: { x: 12, y: 10, color: [0.93, 0.74, 0.3] },
  },
  hooded: {
    name: "Hooded, by the fire",
    note: "Side view on a log, leaning in with both hands out to the warmth.",
    art: String.raw`



    =*%#-
    @@@%-
    %@@-
   :==+-:
   +@%*++-
   #@%#+#*-
  .@%%%#*+*****.
  -%%%%%##*:  -.
  -@%%%%%##-
  -@%%%%%**-
  +%####=+*++**=.
 :=====--::::: .=
 -==+=+==++++=  :`,
    paint: String.raw`



    abcbd
    ccceff
    gccfhh
   idaejkk
   dblammn
   lolllblj
  poolllellqbbbr
  nlllllllei  ds
  nollllllen
  nolllllamt
  dlleeeniiiiiipu
 vwtjttttxxxyz up
 ABBCBCBBCBBCB  DEE`,
    colors: {
      a: [0.3, 0.35, 0.45],
      b: [0.4, 0.45, 0.55],
      c: [0.45, 0.5, 0.65],
      d: [0.3, 0.3, 0.4],
      e: [0.35, 0.35, 0.45],
      f: [0.1, 0.1, 0.15],
      g: [0.45, 0.5, 0.6],
      h: [0, 0, 0.05],
      i: [0.2, 0.25, 0.3],
      j: [0.25, 0.3, 0.35],
      k: [0.1, 0.15, 0.15],
      l: [0.35, 0.4, 0.5],
      m: [0.3, 0.35, 0.4],
      n: [0.25, 0.25, 0.35],
      o: [0.4, 0.4, 0.55],
      p: [0.2, 0.2, 0.25],
      q: [0.4, 0.4, 0.5],
      r: [0.3, 0.25, 0.25],
      s: [0.35, 0.3, 0.25],
      t: [0.25, 0.25, 0.3],
      u: [0.15, 0.15, 0.2],
      v: [0.3, 0.2, 0.1],
      w: [0.3, 0.3, 0.35],
      x: [0.25, 0.25, 0.25],
      y: [0.2, 0.2, 0.2],
      z: [0.25, 0.2, 0.15],
      A: [0.3, 0.2, 0.15],
      B: [0.35, 0.25, 0.15],
      C: [0.4, 0.25, 0.15],
      D: [0.2, 0.15, 0.15],
      E: [0.15, 0.1, 0.1],
    },
  },
  brimmed: {
    name: "Wide-brim hat, by the fire",
    note: "The fireside traveler in a wide-brimmed felt hat, the face lost in its shade.",
    art: String.raw`


     :#**
     =##*:
  ++#*##**++=
     .==+#
     +=-=:
   +#----.
   %@%*+#+:
   @@@%#*******
  -@@%%%%%#:  :
  -@@%%%%%#-
  -@@%%%%#*-
  +@####=+*****=.
 :=====--:::.:  =
 -=++=++=++++-  .`,
    paint: String.raw`


     abcde
     afffg
  hfbhhhbbffi
     jggklm
   nopqgrs
   tuvwxyz
   uAuBuAuv
  CAADuuBuEAAAAF
  yADuDuuuBo  wF
  yADDuuuuBy
  yADuuuuGtH
  wAuuuuyoHoHHHnI
 JKHvHHHHnnnLg Mn
 aNNONONNONOON  PQQ`,
    colors: {
      a: [0.3, 0.2, 0.15],
      b: [0.5, 0.35, 0.25],
      c: [0.45, 0.35, 0.2],
      d: [0.45, 0.35, 0.25],
      e: [0.25, 0.2, 0.1],
      f: [0.4, 0.3, 0.2],
      g: [0.25, 0.2, 0.15],
      h: [0.45, 0.3, 0.2],
      i: [0.4, 0.25, 0.2],
      j: [0.2, 0.15, 0.1],
      k: [0.6, 0.45, 0.35],
      l: [0.7, 0.5, 0.4],
      m: [0.35, 0.25, 0.2],
      n: [0.2, 0.2, 0.25],
      o: [0.2, 0.25, 0.3],
      p: [0.35, 0.35, 0.4],
      q: [0.3, 0.25, 0.25],
      r: [0.4, 0.35, 0.35],
      s: [0.35, 0.3, 0.3],
      t: [0.3, 0.35, 0.4],
      u: [0.35, 0.4, 0.5],
      v: [0.25, 0.3, 0.35],
      w: [0.3, 0.3, 0.4],
      x: [0.25, 0.3, 0.4],
      y: [0.25, 0.25, 0.35],
      z: [0.2, 0.2, 0.3],
      A: [0.4, 0.45, 0.55],
      B: [0.35, 0.35, 0.45],
      C: [0.15, 0.2, 0.25],
      D: [0.4, 0.4, 0.55],
      E: [0.4, 0.4, 0.5],
      F: [0.3, 0.25, 0.2],
      G: [0.3, 0.35, 0.45],
      H: [0.25, 0.25, 0.3],
      I: [0.15, 0.15, 0.2],
      J: [0.3, 0.2, 0.1],
      K: [0.3, 0.3, 0.35],
      L: [0.2, 0.2, 0.2],
      M: [0.1, 0.15, 0.15],
      N: [0.35, 0.25, 0.15],
      O: [0.4, 0.25, 0.15],
      P: [0.15, 0.15, 0.15],
      Q: [0.15, 0.1, 0.1],
    },
  },
};

/** The animals that can keep a traveler company. Like the travelers, they face the fire on their right. */
export const COMPANIONS: Record<CompanionKind, FigureDef> = {
  dog: {
    name: "Dog",
    note: "A brown dog sitting up, ears pricked, wagging its tail now and then.",
    art: String.raw`

        /\
        %%:
  *     -=**o
 %+  ..%*%
 *# --+@%@
  *=*@@@-:
  %#@@@@=:
  :%@%%%=-
   --:-:.-`,
    paint: String.raw`

        aa
        bcd
  e     dfggh
 bl  mmbno
 pbmssitur
  pwixxxyz
 mcbttxxid
  Bbtxccid
   dwBwBaCD`,
    colors: {
      a: [0.4, 0.25, 0.15],
      b: [0.65, 0.45, 0.25],
      c: [0.7, 0.45, 0.25],
      d: [0.45, 0.3, 0.2],
      e: [0.55, 0.4, 0.2],
      f: [0.5, 0.4, 0.25],
      g: [0.85, 0.75, 0.55],
      h: [0.1, 0.05, 0.05],
      i: [0.5, 0.35, 0.2],
      j: [0.55, 0.4, 0.25],
      k: [0.85, 0.75, 0.6],
      l: [0.55, 0.35, 0.2],
      m: [0.3, 0.2, 0.1],
      n: [0.85, 0.7, 0.5],
      o: [1, 0.85, 0.65],
      p: [0.6, 0.4, 0.25],
      q: [0.25, 0.2, 0.1],
      r: [1, 0.9, 0.7],
      s: [0.35, 0.25, 0.15],
      t: [0.75, 0.5, 0.3],
      u: [0.9, 0.7, 0.55],
      v: [0.5, 0.3, 0.2],
      w: [0.45, 0.3, 0.15],
      x: [0.7, 0.5, 0.3],
      y: [0.5, 0.35, 0.25],
      z: [0.45, 0.35, 0.2],
      A: [0.65, 0.4, 0.25],
      B: [0.4, 0.3, 0.15],
      C: [0.6, 0.45, 0.35],
      D: [0.45, 0.4, 0.3],
    },
    alt: {
      art: String.raw`

        /\
        %%:
        -=**o
#    ..%#%
**  --+@#@
 =*-*@@@-:
  %#@@@@=:
  :%@%%%==
   -::-:.-`,
      paint: String.raw`

        aa
        bcd
        ijkkh
p    mqpnr
pp mssvtnr
 vpwixtxyz
 mcAttxxid
  Bcxxcciv
   dBBwBsCD`,
    },
  },
  husky: {
    name: "Husky",
    note: "A grey husky lying by the fire, head up, wagging its curled tail now and then.",
    art: String.raw`

                /\
               *#*
  #:           %###*o
-%=         -*%*#+=*-
 +#-%*-+*#-*###=#:
  +*-%@@%%%*++#%%-
  -#:+*##***+#@@@:
    :    +#*=++====:`,
    paint: String.raw`

                aa
               bcde
  gh           ijkilm
opo         qfprstulv
 bgqpfobfaxdgpgwyw
  bdxpBBCCpDbDykiw
  xghbArgrrrDniiiw
   IhJKLLyiizurvMuMNL`,
    colors: {
      a: [0.7, 0.75, 0.8],
      b: [0.6, 0.65, 0.7],
      c: [0.65, 0.65, 0.7],
      d: [0.65, 0.65, 0.75],
      e: [0.4, 0.4, 0.45],
      f: [0.65, 0.7, 0.75],
      g: [0.75, 0.75, 0.85],
      h: [0.45, 0.45, 0.5],
      i: [1, 1, 1],
      j: [0.85, 0.9, 0.9],
      k: [0.95, 0.95, 1],
      l: [0.95, 0.95, 0.95],
      m: [0.1, 0.1, 0.1],
      n: [0.9, 0.9, 0.95],
      o: [0.55, 0.55, 0.6],
      p: [0.75, 0.8, 0.85],
      q: [0.5, 0.55, 0.6],
      r: [0.75, 0.75, 0.8],
      s: [0.95, 1, 1],
      t: [0.9, 0.9, 0.9],
      u: [0.8, 0.8, 0.8],
      v: [0.75, 0.75, 0.75],
      w: [0.6, 0.6, 0.65],
      x: [0.5, 0.5, 0.55],
      y: [0.85, 0.85, 0.9],
      z: [0.85, 0.85, 0.85],
      A: [0.7, 0.7, 0.8],
      B: [0.85, 0.85, 0.95],
      C: [0.8, 0.8, 0.9],
      D: [0.7, 0.7, 0.75],
      E: [0.8, 0.85, 0.95],
      F: [0.6, 0.6, 0.7],
      G: [0.8, 0.85, 0.9],
      H: [0.9, 0.95, 0.95],
      I: [0.35, 0.35, 0.4],
      J: [0.4, 0.4, 0.4],
      K: [0.45, 0.45, 0.45],
      L: [0.5, 0.5, 0.5],
      M: [0.8, 0.8, 0.85],
      N: [0.7, 0.7, 0.7],
    },
    alt: {
      art: String.raw`

                /\
               *#*.
               %#%%*o
#=          -*%*#+=*-
+#*-%*-+*#-*###+#-
 .+*-%@@%%%*++#%%:
  -#.+*##***+%@@%-
    :.   +**=++====:`,
      paint: String.raw`

                aa
               bbfe
               inkiim
aw          xdpriyzkr
caAopfqbfaqdgggwjw
 ebfxpBECpCDFDGkiw
  xrhbArggraDHiiiw
   IheKLLyiizMrrzzMNL`,
    },
  },
  terrier: {
    name: "Terrier",
    note: "A small white terrier standing alert in a red collar, its tail up and wagging now and then.",
    art: String.raw`

  *        %#-
  #       %@@*
   +#####-==+%o
   +%@@@#*#
   =--:::+.
   =-:   +:
   -:.   -.`,
    paint: String.raw`

  a        bcd
  c       beef
   hiijiiklmnbo
   nbeeeqstu
   wxyddyhz
   wAu  zhu
   DEF  GHF`,
    colors: {
      a: [0.9, 0.9, 0.8],
      b: [1, 1, 0.95],
      c: [0.95, 0.95, 0.85],
      d: [0.65, 0.65, 0.6],
      e: [1, 1, 1],
      f: [0.95, 0.9, 0.8],
      g: [0.9, 0.85, 0.8],
      h: [0.85, 0.85, 0.75],
      i: [1, 1, 0.9],
      j: [1, 0.95, 0.9],
      k: [0.75, 0.65, 0.6],
      l: [0.7, 0.3, 0.25],
      m: [0.8, 0.8, 0.7],
      n: [0.85, 0.8, 0.75],
      o: [0.1, 0.1, 0.1],
      p: [0.8, 0.8, 0.75],
      q: [1, 0.95, 0.85],
      r: [0.75, 0.3, 0.25],
      s: [0.95, 0.9, 0.85],
      t: [0.9, 0.7, 0.65],
      u: [0.45, 0.4, 0.35],
      v: [0.95, 0.7, 0.65],
      w: [0.75, 0.75, 0.65],
      x: [0.7, 0.7, 0.6],
      y: [0.6, 0.6, 0.55],
      z: [0.5, 0.5, 0.45],
      A: [0.65, 0.6, 0.55],
      B: [0.75, 0.75, 0.7],
      C: [0.65, 0.65, 0.55],
      D: [0.7, 0.65, 0.6],
      E: [0.55, 0.55, 0.5],
      F: [0.4, 0.4, 0.35],
      G: [0.5, 0.45, 0.45],
      H: [0.75, 0.7, 0.65],
    },
    alt: {
      art: String.raw`

           %#-
 ++       %@@*
  ++#####-=++#o
   +%@@@#*#
   =--:-:+.
   =-:   +:
   -:.   =.`,
      paint: String.raw`

           bcd
 gh       beea
  pniiqjjkrnhio
   mbeeeisvu
   wxyddyhz
   BCu  zhu
   DEF  GBF`,
    },
  },
};

/** The travelers the settings offer. Each has one extra to wear, drawn as a second figure: the man's hat (or else his hood), the mage's scarf. */
export const TRAVELERS: Record<TravelerKind, { name: string; extra: string; plain: FigureKind; withExtra: FigureKind }> = {
  man: { name: "Man", extra: "Hat", plain: "hooded", withExtra: "brimmed" },
  mage: { name: "Mage", extra: "Scarf", plain: "faceless", withExtra: "scarf" },
};

export const TRAVELER_KINDS = Object.keys(TRAVELERS) as TravelerKind[];
export const FIGURE_KINDS = Object.keys(FIGURES) as FigureKind[];
export const COMPANION_KINDS = Object.keys(COMPANIONS) as CompanionKind[];

export function isFigureKind(value: unknown): value is FigureKind {
  return typeof value === "string" && Object.hasOwn(FIGURES, value);
}

export function isCompanionKind(value: unknown): value is CompanionKind {
  return typeof value === "string" && Object.hasOwn(COMPANIONS, value);
}

const lines = (block: string) => block.replace(/^\n/, "").split("\n");

/** A figure's size in cells. */
export function figureSize(def: FigureDef) {
  const paint = lines(def.paint);
  return { width: Math.max(...paint.map((l) => l.length)), height: paint.length };
}

export type FigureCell = { x: number; y: number; code: number; c: Rgb; glows: boolean };

/** The figure's cells relative to its top left corner, in its main pose or its `alt` one. */
export function figureCells(def: FigureDef, pose: "main" | "alt" = "main"): FigureCell[] {
  const drawing = pose === "alt" && def.alt ? def.alt : def;
  const art = lines(drawing.art);
  const cells: FigureCell[] = [];
  lines(drawing.paint).forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === " ") continue;
      cells.push({ x, y, code: (art[y]?.[x] ?? " ").charCodeAt(0), c: def.colors[row[x]], glows: def.glows?.includes(row[x]) ?? false });
    }
  });
  return cells;
}

type PlacedCell = { i: number; code: number; c: Rgb; glows: boolean };

/** A figure placed in a scene: each cell's index in both poses, and `center`, the column between the side away from the fire and the side facing it. */
export type Figure = { cells: PlacedCell[]; alt: PlacedCell[] | null; center: number; scarf: { x: number; y: number; c: Rgb } | null };

/** The figure with its lower left corner at `x0`, `bottom`, clipped to the scene. */
export function figureAt(def: FigureDef, cols: number, rows: number, x0: number, bottom: number): Figure {
  const { width, height } = figureSize(def);
  const top = bottom - height + 1;
  const place = (cells: FigureCell[]): PlacedCell[] =>
    cells
      .filter((cell) => x0 + cell.x >= 0 && x0 + cell.x < cols && top + cell.y >= 0 && top + cell.y < rows)
      .map((cell) => ({ i: (top + cell.y) * cols + x0 + cell.x, code: cell.code, c: cell.c, glows: cell.glows }));
  return {
    cells: place(figureCells(def)),
    alt: def.alt ? place(figureCells(def, "alt")) : null,
    center: x0 + width / 2,
    scarf: def.scarf ? { x: x0 + def.scarf.x, y: top + def.scarf.y, c: def.scarf.color } : null,
  };
}

/**
 * A scarf's two loose ends, as cells away from the knot. In still air they hang straight down; wind (cells per second,
 * positive to the right) lifts them toward its side and makes them flutter, more the stronger it blows.
 */
export function scarfEnds(wind: number, t: number): { dx: number; dy: number; code: number; shade: number }[] {
  const strength = Math.min(1, Math.abs(wind) / 5);
  const side = wind < 0 ? -1 : 1;
  const seen = new Set<string>(["0,0"]);
  const cells: { dx: number; dy: number; code: number; shade: number }[] = [];
  for (const [length, phase, shade] of [
    [4.6, 0, 1],
    [3.4, 1.9, 0.8],
  ]) {
    let x = 0;
    let y = 0;
    for (let k = 1; k <= 16; k++) {
      const along = k / 16;
      const wave = Math.sin(t * (3 + 7 * strength) - along * 5 + phase) * (0.1 + 0.45 * strength) * along;
      const angle = strength * 1.45 * (0.65 + 0.35 * along) + wave;
      x += (side * Math.sin(angle) * length) / 16 / CELL_ASPECT;
      y += (Math.cos(angle) * length) / 16;
      const key = `${Math.round(x)},${Math.round(y)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const flat = Math.cos(angle) < 0.4;
      const ch = flat ? (Math.abs(wave) > 0.25 ? "~" : "=") : Math.sin(angle) < 0.35 ? "|" : side > 0 ? "\\" : "/";
      cells.push({ dx: Math.round(x), dy: Math.round(y), code: ch.charCodeAt(0), shade: shade * (1 - 0.3 * along) });
    }
  }
  return cells;
}
