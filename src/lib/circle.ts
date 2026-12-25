/** The end of the page is its beginning. How the last section is laid out, in screens from where it comes in; measured by the page, read by the scene. */
export const circle = {
  /** The page is laid out that way. */
  on: false,
  /** Where the credits come in, where they have gone, and where the page ends. */
  credits: 4.4,
  tail: 6.2,
  end: 8.8,
  /** The picture of the world, and how high the first section of the page is, in points. */
  view: { x: 0, y: 0, hero: 0 },
  /** Where the form lies on the page while it stands still, in points of the screen; and how the board on which it is written lies just now (a CSS transform; empty: not on a board). */
  form: { x: 0, y: 0, w: 0, h: 0 },
  sheet: "",
};

/** The page goes round: "on" from its end to its beginning, "back" the other way. For whoever has to put something in order at that moment. */
export type Round = "on" | "back";
export const ROUND = "vg:round";
/** A message has been sent off: from this place of the screen (0 … 1). */
export const LETTER = "vg:letter";
