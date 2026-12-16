import Panzoom, { PanzoomObject } from '@panzoom/panzoom';
import { Component, ElementRef, computed, effect, input, output, viewChild } from '@angular/core';
import { HallOutline } from '../core/hall-outlines';
import { TableLayout } from '../core/models';

/** A pointer that moved further than this (px) between press and release was a drag, not a tap. */
const TAP_SLOP = 8;

/** How one table reads when guests pick tables (not seats); supplied by the page. */
export interface TableView {
  /** Seats taken by others, then seats in the guest's selection; drawn in that order. */
  taken: number;
  selected: number;
  active: boolean;
  disabled: boolean;
  label: string;
}

/** How one seat button looks and reads; supplied by the page that shows the plan. */
export interface SeatView {
  cls: string;
  disabled: boolean;
  pressed: boolean | null;
  label: string;
}

interface PlacedSeat {
  n: number;
  x: number;
  y: number;
}

interface PlacedTable {
  t: TableLayout;
  left: number;
  top: number;
  w: number;
  h: number;
  /** Offset of the table body inside its box (1 where that side has chairs, else 0). */
  bodyX: number;
  bodyY: number;
  bodyW: number;
  bodyH: number;
  seats: PlacedSeat[];
}

/** Margin around the plan, in seat widths. */
const MARGIN = 0.5;

/**
 * Floor plan of one hall: each table at its position, its seats around it (numbered clockwise
 * from the top-left). Sizes are in seat widths times the CSS variable `--u`.
 *
 * Two modes: with `table`, each sellable table is a button and its chairs only show how many seats
 * are taken / selected / free (guests pick a number of seats per table); with `seat`, every seat
 * is a button (admin view of the assigned seats). Tables that are not sellable never have buttons.
 */
@Component({
  selector: 'ball-floor-plan',
  host: { style: 'display: contents' },
  styles: `
    /*
     * --u (one seat width) fits the plan to the card, between --u-min and 24px; below --u-min it
     * scrolls. In table mode (.fit) whole tables are the tap targets, so the plan may get much
     * smaller; on phones it always fits the screen width. Seat buttons (admin) need the larger minimum.
     */
    .floor-scroll {
      --u-min: 16px;
    }
    .floor-scroll.fit {
      --u-min: 10px;
    }
    .floor-scroll {
      container-type: inline-size;
      overflow: auto;
      margin: 0 -8px;
      padding: 0 8px;
    }
    .floor-plan {
      --u: clamp(var(--u-min), calc(100cqw / var(--fp-w)), 24px);
      position: relative;
      margin: 0 auto;
      width: calc(var(--fp-w) * var(--u));
      height: calc(var(--fp-h) * var(--u));
    }
    /* Walls, doors and hints behind the tables (venue plans). */
    .fp-walls {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
      pointer-events: none;
    }
    .fp-walls polygon {
      fill: #fbf8f8;
      stroke: var(--ink);
      stroke-width: 0.18;
      stroke-linejoin: round;
    }
    .fp-walls .door,
    .fp-walls .gap {
      stroke: #fbf8f8;
      stroke-width: 0.4;
    }
    .fp-walls .balustrade {
      stroke: #a47880;
      stroke-width: 0.1;
      stroke-dasharray: 0.45 0.3;
    }
    .fp-walls rect {
      fill: #ece4e6;
      stroke: #c9bcc0;
      stroke-width: 0.08;
    }
    .fp-walls text {
      font-size: 0.75px;
      fill: var(--muted);
    }
    .fp-table {
      position: absolute;
      left: calc(var(--x) * var(--u));
      top: calc(var(--y) * var(--u));
      width: calc(var(--w) * var(--u));
      height: calc(var(--h) * var(--u));
      transform: rotate(var(--r));
    }
    .fp-body {
      position: absolute;
      left: calc(var(--bx) * var(--u));
      top: calc(var(--by) * var(--u));
      width: calc(var(--bw) * var(--u));
      height: calc(var(--bh) * var(--u));
      box-sizing: border-box;
      border: 1px solid #dcccd0;
      background: #eee2e4;
      border-radius: 3px;
      display: grid;
      place-items: center;
      overflow: hidden;
    }
    .fp-body span {
      /* Readable, but never larger than the (possibly one seat narrow) table body. */
      font-size: max(
        8px,
        min(calc(var(--u) * 0.5), calc(min(var(--bw), var(--bh)) * var(--u) * 0.7))
      );
      font-weight: bold;
      line-height: 1;
      white-space: nowrap;
    }
    .fp-body.tall span {
      writing-mode: vertical-rl;
    }
    .fp-blocked .fp-body {
      background: repeating-linear-gradient(45deg, #e6dfe1 0 6px, #efe9eb 6px 12px);
      color: #82767a;
    }
    .floor-plan .seat-btn,
    .fp-chair {
      position: absolute;
      inset: auto;
      left: calc((var(--x) - 0.43) * var(--u));
      top: calc((var(--y) - 0.43) * var(--u));
      width: calc(var(--u) * 0.86);
      height: calc(var(--u) * 0.86);
      font-size: calc(var(--u) * 0.42);
      border-radius: 4px;
    }
    .fp-chair {
      box-sizing: border-box;
      border: 1px solid #d3cdcf;
      background: #e9e4e6;
    }
    .fp-chair.free {
      background: #fff;
      border-color: #a47880;
    }
    .fp-chair.selected {
      background: var(--primary);
      border-color: var(--primary);
    }
    .fp-chair.taken {
      background: #d3cdcf;
    }
    /* Table mode: a transparent button over the whole table and its chairs. */
    .fp-hit {
      position: absolute;
      inset: 0;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      cursor: pointer;
    }
    .fp-hit:disabled {
      cursor: default;
    }
    .fp-hit:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .fp-pick .fp-body {
      color: var(--primary);
    }
    .fp-pick:has(.fp-hit:hover:not(:disabled)) .fp-body {
      background: #f4dde1;
    }
    .fp-pick .fp-body.active {
      background: #fff;
      border: 2px solid var(--primary);
    }
    .fp-pick.fp-full .fp-body {
      color: #82767a;
    }
    .seat-btn.free:disabled {
      background: #fff;
      border-color: #a47880;
      color: var(--primary);
    }
    .seat-btn.s-email {
      background: #e8edef;
      border-color: #8a9ca4;
      color: #3f525a;
    }
    .seat-btn.s-payment {
      background: #fff0c1;
      border-color: #c9a440;
      color: #6b4f10;
    }
    .seat-btn.s-paid {
      background: #2b632c;
      border-color: #2b632c;
      color: #fff;
    }
    /* Map (phones): a fixed box; drag with one finger, pinch with two, buttons for zoom. */
    .fp-map {
      position: relative;
    }
    .fp-map.on .floor-scroll {
      height: 60svh;
      display: grid;
      place-items: center;
      overflow: hidden;
    }
    .fp-map.on .floor-plan {
      --u: min(calc(100cqw / var(--fp-w)), calc((60svh - 16px) / var(--fp-h)), 24px);
    }
    .fp-zoom {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 8px;
      padding: 0 6px;
    }
    .fp-zoom span {
      flex: 1;
      font-size: 0.75rem;
      color: var(--muted);
    }
    .fp-zoom button {
      min-width: 44px;
      height: 44px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: #fff;
      color: var(--primary);
      font-size: 1.2rem;
    }
    .fp-zoom button.fp-all {
      font-size: 0.75rem;
    }
    @media (max-width: 650px) {
      .floor-scroll {
        --u-min: 26px;
      }
      .floor-scroll.fit {
        --u-min: 0px;
        margin: 0;
        padding: 0;
      }
    }
  `,
  template: `
    <div class="fp-map" [class.on]="map()">
      <div #box class="floor-scroll" [class.fit]="!!table()">
        <div #planEl class="floor-plan" [style]="{ '--fp-w': plan().w, '--fp-h': plan().h }">
          @if (outline(); as o) {
            <svg
              class="fp-walls"
              [attr.viewBox]="plan().x0 + ' ' + plan().y0 + ' ' + plan().w + ' ' + plan().h"
              aria-hidden="true"
            >
              <polygon [attr.points]="wallPoints(o)" />
              @for (b of o.blocks ?? []; track $index) {
                <rect
                  [attr.x]="b.x"
                  [attr.y]="b.y"
                  [attr.width]="b.w"
                  [attr.height]="b.h"
                  [attr.rx]="b.round ? 1 : 0.1"
                />
              }
              @for (d of o.doors ?? []; track $index) {
                <line
                  class="door"
                  [attr.x1]="d[0]"
                  [attr.y1]="d[1]"
                  [attr.x2]="d[2]"
                  [attr.y2]="d[3]"
                />
              }
              @for (b of o.balustrades ?? []; track $index) {
                <line
                  class="gap"
                  [attr.x1]="b[0]"
                  [attr.y1]="b[1]"
                  [attr.x2]="b[2]"
                  [attr.y2]="b[3]"
                />
                <line
                  class="balustrade"
                  [attr.x1]="b[0]"
                  [attr.y1]="b[1]"
                  [attr.x2]="b[2]"
                  [attr.y2]="b[3]"
                />
              }
              @for (l of o.labels ?? []; track $index) {
                <text [attr.x]="l.x" [attr.y]="l.y" [attr.text-anchor]="l.anchor ?? 'middle'">
                  {{ l.text }}
                </text>
              }
            </svg>
          }
          @for (p of plan().tables; track p.t.number) {
            @let tv = p.t.sellable ? table()?.(p.t) : undefined;
            <div
              class="fp-table"
              [class.fp-blocked]="!p.t.sellable"
              [class.fp-pick]="!!tv"
              [class.fp-full]="tv?.disabled"
              [style]="{
                '--x': p.left,
                '--y': p.top,
                '--w': p.w,
                '--h': p.h,
                '--r': p.t.rotation + 'deg',
              }"
            >
              <div
                class="fp-body"
                [class.tall]="p.bodyH > p.bodyW * 2"
                [class.active]="tv?.active"
                [style]="{ '--bx': p.bodyX, '--by': p.bodyY, '--bw': p.bodyW, '--bh': p.bodyH }"
                [attr.title]="tv ? null : tableName(p.t)"
              >
                <span>{{ tv ? p.t.number : (p.t.label ?? p.t.number) }}</span>
              </div>
              @for (s of p.seats; track s.n) {
                @if (tv) {
                  <span
                    class="fp-chair"
                    [class]="
                      s.n <= tv.taken
                        ? 'taken'
                        : s.n <= tv.taken + tv.selected
                          ? 'selected'
                          : 'free'
                    "
                    [style]="{ '--x': s.x, '--y': s.y }"
                    aria-hidden="true"
                  ></span>
                } @else if (p.t.sellable && seat()) {
                  @let v = seat()!(p.t.number, s.n);
                  <button
                    class="seat-btn"
                    [class]="v.cls"
                    [style]="{ '--x': s.x, '--y': s.y }"
                    [disabled]="v.disabled"
                    [attr.aria-pressed]="v.pressed"
                    [attr.aria-label]="v.label"
                    [attr.title]="v.label"
                    (click)="pick.emit({ table: p.t.number, seat: s.n })"
                  >
                    {{ s.n }}
                  </button>
                } @else {
                  <span
                    class="fp-chair"
                    [style]="{ '--x': s.x, '--y': s.y }"
                    aria-hidden="true"
                  ></span>
                }
              }
              @if (tv) {
                <button
                  class="fp-hit"
                  [disabled]="tv.disabled"
                  [attr.aria-pressed]="tv.active"
                  [attr.aria-label]="tv.label"
                  [attr.title]="tv.label"
                  (click)="
                    pickTable.emit({ table: p.t.number, anchor: $any($event.currentTarget) })
                  "
                ></button>
              }
            </div>
          }
        </div>
      </div>
      @if (map()) {
        <div class="fp-zoom">
          <span>Ziehen zum Verschieben, mit zwei Fingern zoomen</span>
          <button type="button" (click)="zoom?.zoomIn()" aria-label="Hineinzoomen">+</button>
          <button type="button" (click)="zoom?.zoomOut()" aria-label="Herauszoomen">−</button>
          <button
            type="button"
            class="fp-all"
            (click)="zoom?.reset()"
            aria-label="Ganzen Saal zeigen"
          >
            Ganzer Saal
          </button>
        </div>
      }
    </div>
  `,
})
export class FloorPlanComponent {
  readonly tables = input.required<TableLayout[]>();
  readonly seat = input<(table: number, seat: number) => SeatView>();
  readonly pick = output<{ table: number; seat: number }>();
  readonly table = input<(t: TableLayout) => TableView>();
  /** A table was clicked; `anchor` is its button, to place a popup next to it. */
  readonly pickTable = output<{ table: number; anchor: HTMLElement }>();
  /** Walls, doors and hints of the hall (drawn behind the tables), if known. */
  readonly outline = input<HallOutline>();
  /** Phones: the plan is a map in a fixed box (drag to move, pinch to zoom, up to 5×). */
  readonly map = input(false);

  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly planEl = viewChild.required<ElementRef<HTMLElement>>('planEl');
  zoom: PanzoomObject | undefined;

  constructor() {
    effect((onCleanup) => {
      if (!this.map()) return;
      const box = this.box().nativeElement;
      const zoom = Panzoom(this.planEl().nativeElement, {
        canvas: true, // drag anywhere in the box
        minScale: 1,
        maxScale: 5,
        step: 0.5,
        panOnlyWhenZoomed: true, // at 1× the whole hall is visible anyway
        cursor: 'grab',
      });
      this.zoom = zoom;
      // A drag that ends on a table must not open it: swallow the click after a drag.
      let start: { x: number; y: number } | null = null;
      const down = (e: PointerEvent) => (start = { x: e.clientX, y: e.clientY });
      const click = (e: MouseEvent) => {
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) {
          e.stopPropagation();
          e.preventDefault();
        }
      };
      box.addEventListener('pointerdown', down, true);
      box.addEventListener('click', click, true);
      onCleanup(() => {
        box.removeEventListener('pointerdown', down, true);
        box.removeEventListener('click', click, true);
        zoom.destroy();
        this.zoom = undefined;
      });
    });
    // Another hall: start again with the whole hall in view.
    effect(() => {
      this.tables();
      this.zoom?.reset({ animate: false });
    });
  }

  readonly plan = computed(() => {
    const placed = this.tables().map(place);
    if (!placed.length) return { x0: 0, y0: 0, w: 0, h: 0, tables: [] as PlacedTable[] };
    // Bounding box of every table (rotated ones included) and of the walls and hints, so the
    // plan starts at the margin.
    const boxes = placed.map((p) => {
      const rad = (p.t.rotation * Math.PI) / 180;
      const rw = Math.abs(p.w * Math.cos(rad)) + Math.abs(p.h * Math.sin(rad));
      const rh = Math.abs(p.w * Math.sin(rad)) + Math.abs(p.h * Math.cos(rad));
      const cx = p.left + p.w / 2;
      const cy = p.top + p.h / 2;
      return { x0: cx - rw / 2, y0: cy - rh / 2, x1: cx + rw / 2, y1: cy + rh / 2 };
    });
    const o = this.outline();
    for (const [x, y] of o?.walls ?? []) boxes.push({ x0: x, y0: y, x1: x, y1: y });
    for (const l of o?.labels ?? []) {
      const len = l.text.length * 0.42; // approximate text width at font-size 0.75
      const from = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - len : l.x - len / 2;
      boxes.push({ x0: from, y0: l.y - 0.7, x1: from + len, y1: l.y + 0.2 });
    }
    const x0 = Math.min(...boxes.map((b) => b.x0)) - MARGIN;
    const y0 = Math.min(...boxes.map((b) => b.y0)) - MARGIN;
    return {
      x0,
      y0,
      w: Math.max(...boxes.map((b) => b.x1)) + MARGIN - x0,
      h: Math.max(...boxes.map((b) => b.y1)) + MARGIN - y0,
      tables: placed.map((p) => ({ ...p, left: p.left - x0, top: p.top - y0 })),
    };
  });

  wallPoints(o: HallOutline): string {
    return o.walls.map(([x, y]) => `${x},${y}`).join(' ');
  }

  tableName(t: TableLayout): string {
    return t.label ?? `Tisch ${t.number}`;
  }
}

/**
 * Table box: the body centred on the table's position, plus one seat width on each side that has
 * chairs. Seat centres are relative to that box.
 */
function place(t: TableLayout): PlacedTable {
  const bodyW = Math.max(t.top, t.bottom, 1);
  const bodyH = Math.max(t.left, t.right, 1);
  const bodyX = t.left > 0 ? 1 : 0;
  const bodyY = t.top > 0 ? 1 : 0;
  const w = bodyX + bodyW + (t.right > 0 ? 1 : 0);
  const h = bodyY + bodyH + (t.bottom > 0 ? 1 : 0);
  const alongX = (count: number, i: number) => bodyX + (bodyW * (i + 0.5)) / count;
  const alongY = (count: number, i: number) => bodyY + (bodyH * (i + 0.5)) / count;
  const seats: PlacedSeat[] = [];
  let n = 1;
  for (let i = 0; i < t.top; i++) seats.push({ n: n++, x: alongX(t.top, i), y: 0.5 });
  for (let i = 0; i < t.right; i++) seats.push({ n: n++, x: w - 0.5, y: alongY(t.right, i) });
  for (let i = t.bottom - 1; i >= 0; i--)
    seats.push({ n: n++, x: alongX(t.bottom, i), y: h - 0.5 });
  for (let i = t.left - 1; i >= 0; i--) seats.push({ n: n++, x: 0.5, y: alongY(t.left, i) });
  const left = t.x - bodyW / 2 - bodyX;
  const top = t.y - bodyH / 2 - bodyY;
  return { t, left, top, w, h, bodyX, bodyY, bodyW, bodyH, seats };
}
