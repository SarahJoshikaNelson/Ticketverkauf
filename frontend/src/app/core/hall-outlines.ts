/**
 * Walls, doors and other fixed features of each hall, drawn behind the tables. All values are in
 * seat widths in the same coordinate system as the table positions (`pos_x`/`pos_y` in
 * backend/src/main/resources/import.sql): pixel positions in the venue's Sitzpläne.pdf divided by
 * the hall's scale (Bildersaal 26, Parksaal 17, Festsaalgalerie 27, Roter Saal 45,
 * Bildersaalgalerie 36). If a hall's tables move there, move its outline here too.
 */
export interface HallOutline {
  /** Inner wall line, a closed polygon. */
  walls: [number, number][];
  /** Openings in the walls (doors, passages), each a segment on the wall line. */
  doors?: [number, number, number, number][];
  /** Wall segments that are a balustrade (galleries looking down into the hall below). */
  balustrades?: [number, number, number, number][];
  /** Fixed obstacles inside the hall (columns, stairwells). */
  blocks?: { x: number; y: number; w: number; h: number; round?: boolean }[];
  /** Short hints, e.g. where the drinks are. `anchor` as in SVG (default middle). */
  labels?: { x: number; y: number; text: string; anchor?: 'start' | 'middle' | 'end' }[];
}

/** Keyed by hall name (`Inventory.halls`). */
export const HALL_OUTLINES: Record<string, HallOutline> = {
  Bildersaal: {
    walls: [
      [21.3, 11.5],
      [56.9, 11.5],
      [56.9, 43.1],
      [21.3, 43.1],
    ],
    doors: [
      [21.3, 13.5, 21.3, 17.3],
      [21.3, 37.1, 21.3, 41.2],
      [23.7, 11.5, 26.7, 11.5],
      [50.8, 11.5, 54.2, 11.5],
      [56.9, 25.0, 56.9, 29.6],
      [56.9, 36.9, 56.9, 40.4],
    ],
    labels: [
      { x: 21.3, y: 10.4, text: 'Getränkestation', anchor: 'start' },
      { x: 21.3, y: 44.6, text: 'Getränkestation', anchor: 'start' },
    ],
  },
  Parksaal: {
    walls: [
      [63.5, 13.5],
      [94.7, 13.5],
      [94.7, 60.6],
      [77.4, 60.6],
      [77.4, 62.9],
      [63.5, 62.9],
    ],
    doors: [[81.5, 60.6, 91.2, 60.6]],
    labels: [{ x: 86.4, y: 62.3, text: 'Eingang' }],
  },
  Festsaalgalerie: {
    walls: [
      [4.8, 19.8],
      [68.5, 19.8],
      [68.5, 32.2],
      [4.8, 32.2],
    ],
    doors: [
      [4.8, 23.0, 4.8, 25.9],
      [68.5, 19.8, 68.5, 28.9],
    ],
    balustrades: [[4.8, 32.2, 68.5, 32.2]],
    blocks: [{ x: 25.6, y: 19.8, w: 14.4, h: 3.9, round: true }],
    labels: [{ x: 36.6, y: 33.7, text: 'Blick in den Festsaal' }],
  },
  'Roter Saal': {
    walls: [
      [6.22, 7.89],
      [37.9, 7.89],
      [37.9, 22.4],
      [5.27, 22.4],
      [5.27, 8.89],
    ],
    doors: [
      [8.44, 7.89, 11.3, 7.89],
      [5.27, 12.9, 5.27, 17.0],
      [37.9, 14.4, 37.9, 18.1],
    ],
  },
  Bildersaalgalerie: {
    walls: [
      [10.2, 12.5],
      [45.1, 12.5],
      [45.1, 21.9],
      [32.5, 21.9],
      [32.5, 24.4],
      [22.9, 24.4],
      [22.9, 21.9],
      [10.2, 21.9],
    ],
    doors: [
      [10.2, 16.8, 10.2, 19.4],
      [45.1, 15.4, 45.1, 18.3],
    ],
    balustrades: [
      [10.2, 21.9, 22.9, 21.9],
      [22.9, 24.4, 32.5, 24.4],
      [32.5, 21.9, 45.1, 21.9],
    ],
    blocks: [
      { x: 17.1, y: 21.1, w: 3.3, h: 2.4, round: true },
      { x: 35.1, y: 21.1, w: 3.2, h: 2.4, round: true },
    ],
    labels: [{ x: 27.7, y: 25.8, text: 'Blick in den Bildersaal' }],
  },
};
