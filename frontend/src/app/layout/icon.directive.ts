import { Directive, ElementRef, effect, inject, input } from '@angular/core';

const ICONS: Record<string, string> = {
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
  ticket: '<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM16 5v3m0 3v2m0 3v3"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/>',
  seat: '<path d="M6 12V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7M4 11v6h16v-6M6 17v4m12-4v4M4 14h16"/>',
  spark: '<path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7z"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  chart: '<path d="M4 3v18h17M9 16v-5m5 5V7m5 9V4"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8h18m-5 4h5v5h-5zM6 5V3h12v2"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  home: '<path d="m3 11 9-8 9 8M5 9v12h5v-7h4v7h5V9"/>',
  logout: '<path d="M10 4H4v16h6m4-12 4 4-4 4m-5-4h12"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/>',
  flag: '<path d="M5 21V3m0 1h14l-3 5 3 5H5M9 4v10m5-10v10M5 9h12"/>',
};

/**
 * `<svg ballIcon="ticket"></svg>` renders the prototype's inline icon
 * (`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">…</svg>`) without a wrapper element,
 * so child selectors such as `.metric>.icon` keep matching. Paths are static constants.
 */
@Directive({ selector: 'svg[ballIcon]', host: { class: 'icon', 'aria-hidden': 'true' } })
export class IconDirective {
  readonly ballIcon = input.required<string>();

  constructor() {
    const el = inject<ElementRef<SVGSVGElement>>(ElementRef).nativeElement;
    el.setAttribute('viewBox', '0 0 24 24');
    effect(() => (el.innerHTML = ICONS[this.ballIcon()] ?? ICONS['info']));
  }
}
