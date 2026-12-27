/** How a table fits on the pages of a Word file. In twentieths of a point, as in Word; pictures in pixels. */

/** A4 */
const SHORT = 11906;
const LONG = 16838;
/** 1.5 cm on each side */
export const MARGIN = 850;
/** Of a column with a picture, when the page has the room: 7 cm */
const PICTURED = 3970;
/** What Word leaves empty on both sides of a cell */
const PADDING = 216;
const PIXEL = 15;
/** An upright page is too narrow for more columns than this. */
const UPRIGHT = 4;

/** Of a picture outside a table, on Word's own page: 15.9 cm. */
const PAGE_WIDTH = 602;
/** So that a tall picture stays on one page, sideways too. */
const HIGHEST = 560;

/** Word wants the short side as the width, and turns the page itself. */
export const PAPER = { width: SHORT, height: LONG };

export interface Layout {
  sideways: boolean;
  /** Of each column: together, the width of the page */
  columns: number[];
}

/** `pictured`: for each column, whether it has a picture. */
export function layout(pictured: boolean[]): Layout {
  const sideways = pictured.length > UPRIGHT;
  const room = (sideways ? LONG : SHORT) - 2 * MARGIN;
  const equal = Math.floor(room / pictured.length);
  const some = pictured.filter(Boolean).length;
  if (!some || some === pictured.length) return { sideways, columns: pictured.map(() => equal) };
  // Wider for the pictures, but together no more than half of the page, unless equal parts are more than that
  const wide = Math.max(equal, Math.min(PICTURED, Math.floor(room / 2 / some)));
  const narrow = Math.floor((room - wide * some) / (pictured.length - some));
  return { sideways, columns: pictured.map((has) => (has ? wide : narrow)) };
}

/** The widest picture that a column can hold. */
export const widest = (column: number): number => Math.max(1, Math.floor((column - PADDING) / PIXEL));

/** A picture's size in the file: its own, or smaller when it is too large, never out of shape. */
export function fitted(width: number, height: number, most = PAGE_WIDTH): { width: number; height: number } {
  const scale = Math.min(1, most / width, HIGHEST / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
