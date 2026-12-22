/*
  The home meadow's five flowers and the light each brings with it, in the order of the day: each stands there by
  itself for a part of it, until the reader picks another (components/flower-picker.tsx). The scene is
  lib/scenes/bloom.ts.
*/

export const SPECIES = ["peony", "lotus", "tulip", "anemone", "daisy"] as const;

/** the hour of the reader's own clock at which each one's part of the day begins */
const SINCE = [5, 11, 14, 17, 20];
/** which one it is now, as an expression: the head script asks before the first paint (app/layout.tsx) */
export const FLOWER_RULE = `((h) => ${JSON.stringify(SINCE)}.reduce((at, since, i) => (h >= since ? i : at), ${SPECIES.length - 1}))(new Date().getHours())`;
export const flowerNow = () => SINCE.reduce((at, since, i) => (new Date().getHours() >= since ? i : at), SPECIES.length - 1);

export type Species = (typeof SPECIES)[number];

/** the twelve colours of the field, in the order the shaders know them */
export const LIGHT_KEYS = ["sky", "dusk", "haze", "root", "grass", "tip", "far", "side", "plume", "tuft", "ridge", "bloom"] as const;
export type Light = Record<(typeof LIGHT_KEYS)[number], string>;

export const LIGHTS: Record<Species, Light> = {
  peony: {
    sky: "#f8e9ee", dusk: "#ebc6d4", haze: "#f4e1e1",
    root: "#8f3a42", grass: "#cf7364", tip: "#f0b09a", far: "#e8bfb0", side: "#cb7a90",
    plume: "#fff7f8", tuft: "#f6bfca", ridge: "#e8b9c9", bloom: "#f16fd2",
  },
  lotus: {
    sky: "#fcf2ea", dusk: "#f0d3c4", haze: "#f8ead8",
    root: "#7a4a0c", grass: "#cb8f1f", tip: "#f2cd68", far: "#e2c68c", side: "#bf8453",
    plume: "#fffaf0", tuft: "#f8dfae", ridge: "#e9c5b2", bloom: "#ffb52e",
  },
  daisy: {
    sky: "#f3ebfa", dusk: "#dccaea", haze: "#efe3f5",
    root: "#35205f", grass: "#7a61a8", tip: "#bca6de", far: "#cfc0e2", side: "#8b67b0",
    plume: "#ffffff", tuft: "#dfbfee", ridge: "#d5bae7", bloom: "#cd86f0",
  },
  anemone: {
    sky: "#fdefe2", dusk: "#f2c9b9", haze: "#fae4d0",
    root: "#1c3a04", grass: "#5f8c1e", tip: "#abd256", far: "#cdcf9c", side: "#6f9a3c",
    plume: "#fcfff4", tuft: "#dcebb0", ridge: "#ecc2b0", bloom: "#f4705f",
  },
  tulip: {
    sky: "#eff7fb", dusk: "#bfdcee", haze: "#e8f2ea",
    root: "#3f5706", grass: "#93ab1c", tip: "#e0de62", far: "#ccdc98", side: "#86ad46",
    plume: "#fffdf0", tuft: "#eef0b2", ridge: "#b9d5e4", bloom: "#fb9a2c",
  },
};
