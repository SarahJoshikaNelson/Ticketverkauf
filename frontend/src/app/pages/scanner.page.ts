import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ApiError, ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { dateAtTime, dateOnly, timeOnly, typeLabel } from '../core/format';
import { CheckIn, CheckInResult } from '../core/models';
import { DecodeFrame, QrDecoderService } from '../core/qr-decoder.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';

type ScanState =
  | { kind: 'scanning' }
  | { kind: 'checking' }
  | { kind: 'result'; checkIn: CheckIn; answerLost: boolean }
  | { kind: 'error'; message: string };

/** This helper's scans in this tab; `invalid` is everything that was not let in. */
interface ScanCounts {
  account?: string;
  valid: number;
  invalid: number;
}

const COUNTS_KEY = 'ball-scan-counts';

const DETECT_INTERVAL_MS = 250;

/** No answer from our server (no connection, or a gateway gave up): the check-in may have worked. */
const UNANSWERED_STATUS = [0, 502, 504];

const RESULT_ICONS: Record<CheckInResult, string> = {
  valid: 'check',
  already_used: 'clock',
  cancelled: 'close',
  unknown: 'close',
};

/**
 * Ticket check at the entrance (`#scanner`, door staff only): reads QR codes from the rear camera
 * and shows the server's answer until "Nächster Scan", so a code held in front of the camera is
 * sent once. With several codes in view nothing is sent: staff could not tell which one was meant.
 */
@Component({
  selector: 'ball-scanner-page',
  imports: [HeaderComponent, FooterComponent, IconDirective],
  host: {
    style: 'display: contents',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  template: `
    <ball-header active="scanner" />
    <main class="container" id="main">
      <div class="page-head">
        <span class="eyebrow">Einlass</span>
        <h1>Ticket-Scanner.</h1>
      </div>
      @let s = state();
      <div class="scanner">
        <div class="scan-counts">
          <span class="valid"
            >Gültig <strong>{{ counts().valid }}</strong></span
          >
          <span
            >Ungültig <strong>{{ counts().invalid }}</strong></span
          >
        </div>
        <div role="status">
          @switch (s.kind) {
            @case ('scanning') {
              @if (cameraError()) {
                <div class="notice"><svg ballIcon="camera"></svg> {{ cameraError() }}</div>
              } @else {
                <p class="scan-hint">
                  {{
                    severalCodes()
                      ? 'Nur ein Ticket vor die Kamera halten.'
                      : 'QR-Code des Tickets vor die Kamera halten.'
                  }}
                </p>
              }
            }
            @case ('checking') {
              <p class="scan-hint">Ticket wird geprüft …</p>
            }
            @case ('result') {
              <div class="scan-result" [class]="s.checkIn.result">
                <h2><svg [ballIcon]="icons[s.checkIn.result]"></svg> {{ headline(s.checkIn) }}</h2>
                @if (s.checkIn.name) {
                  <p>
                    <strong>{{ s.checkIn.name }}</strong>
                  </p>
                }
                @if (s.checkIn.category) {
                  <p>
                    {{ typeLabel(s.checkIn.category) }}
                    @if (s.checkIn.seatLabel) {
                      · {{ s.checkIn.seatLabel }}
                    }
                  </p>
                }
                @if (s.checkIn.ticketNumber) {
                  <p class="mono">{{ s.checkIn.ticketNumber }}</p>
                }
                @if (s.answerLost) {
                  <p>
                    <strong>Die Antwort des vorigen Scans ging verloren – Uhrzeit prüfen.</strong>
                  </p>
                }
              </div>
            }
            @case ('error') {
              <div class="notice"><svg ballIcon="info"></svg> {{ s.message }}</div>
            }
          }
        </div>
        @if (s.kind === 'result' || s.kind === 'error') {
          <button type="button" class="button full" (click)="next()">Nächster Scan</button>
        } @else if (s.kind === 'scanning' && cameraError()) {
          <button type="button" class="button full" (click)="startCamera()">
            Erneut versuchen
          </button>
        }
        <video
          #video
          class="scan-video"
          [class.off]="!stream()"
          [srcObject]="stream()"
          [muted]="true"
          autoplay
          playsinline
          aria-label="Kamerabild"
        ></video>
      </div>
    </main>
    <ball-footer />
  `,
})
export class ScannerPage {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly decoder = inject(QrDecoderService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private detectTimer: ReturnType<typeof setTimeout> | undefined;
  /** The camera is being requested (maybe with a permission prompt). */
  private starting = false;
  /** The camera was on when the page was hidden (phone locked, other app). */
  private onWhenHidden = false;
  /** Codes sent without getting an answer: the server may have let these tickets in already. */
  private readonly unanswered = new Set<string>();

  readonly state = signal<ScanState>({ kind: 'scanning' });
  /** Kept in sessionStorage, so a reload does not reset them. */
  readonly counts = signal(this.readCounts());
  /** The running camera, `null` while it is off. */
  readonly stream = signal<MediaStream | null>(null);
  /** Why scanning is impossible right now (camera or decoder); empty while it works. */
  readonly cameraError = signal('');
  /** More than one ticket code in the current frame. */
  readonly severalCodes = signal(false);
  readonly icons = RESULT_ICONS;
  readonly typeLabel = typeLabel;

  constructor() {
    afterNextRender(() => void this.startCamera());
    this.destroyRef.onDestroy(() => this.stopCamera());
    // Logged out while scanning. A result stays: staff still need the answer for that guest.
    effect(() => {
      if (!this.auth.htlLoggedIn()) untracked(() => this.failCamera(this.errorMessage(401)));
    });
  }

  /** Checks a scanned code in; ignored while another one is being checked or shown. */
  async handleScan(raw: string): Promise<void> {
    if (this.state().kind !== 'scanning') return;
    this.state.set({ kind: 'checking' });
    // The phone was locked and the login ran out: nothing may be sent with the expired token.
    if (!(await this.auth.ensureFreshToken())) {
      this.state.set({ kind: 'error', message: this.errorMessage(0) });
      return;
    }
    // Left in the meantime: nobody would see that the ticket was checked in.
    if (this.destroyRef.destroyed) return;
    try {
      const checkIn = await this.api.checkIn(raw);
      const wasUnanswered = this.unanswered.delete(raw);
      const answerLost = wasUnanswered && checkIn.result === 'already_used';
      this.state.set({ kind: 'result', checkIn, answerLost });
      this.count(checkIn.result);
    } catch (err) {
      const { status } = ApiError.from(err);
      if (UNANSWERED_STATUS.includes(status)) this.unanswered.add(raw);
      this.state.set({ kind: 'error', message: this.errorMessage(status) });
    }
  }

  private count(result: CheckInResult): void {
    const key = result === 'valid' ? 'valid' : 'invalid';
    this.counts.update((c) => ({ ...c, [key]: c[key] + 1 }));
    try {
      sessionStorage.setItem(COUNTS_KEY, JSON.stringify(this.counts()));
    } catch {
      /* in-memory only */
    }
  }

  /** The stored counts, or zero if another account scanned in this tab before. */
  private readCounts(): ScanCounts {
    const account = this.auth.me()?.username;
    try {
      const stored = JSON.parse(sessionStorage.getItem(COUNTS_KEY) ?? 'null') as ScanCounts | null;
      if (stored && stored.account === account) return stored;
    } catch {
      /* unreadable: start at zero */
    }
    return { account, valid: 0, invalid: 0 };
  }

  next(): void {
    this.state.set({ kind: 'scanning' });
  }

  headline(checkIn: CheckIn): string {
    switch (checkIn.result) {
      case 'valid':
        return 'Gültig';
      case 'already_used':
        return `Bereits eingelassen ${this.checkedInText(checkIn.checkedInAt!)}`;
      case 'cancelled':
        return 'Storniert';
      case 'unknown':
        return 'Ungültiges Ticket';
    }
  }

  /** `um 19:42`, with the date if that was not today: `am 10.01.2027 um 18:00 Uhr`. */
  private checkedInText(iso: string): string {
    return dateOnly(iso) === dateOnly(Date.now()) ? `um ${timeOnly(iso)}` : `am ${dateAtTime(iso)}`;
  }

  /**
   * Nobody sees what a hidden page scans, so its camera is turned off. It is started anew afterwards;
   * phones may leave the old picture frozen or black after a lock or app switch anyway. One that was still off stays off: a permission prompt can hide the page, too.
   */
  onVisibilityChange(): void {
    if (document.hidden) {
      this.onWhenHidden = this.stream() !== null;
      this.stopCamera();
    } else if (this.onWhenHidden) void this.startCamera();
  }

  async startCamera(): Promise<void> {
    if (this.starting) return;
    this.stopCamera();
    this.cameraError.set('');
    if (!this.auth.htlLoggedIn()) {
      this.cameraError.set(this.errorMessage(401));
      return;
    }
    // Browsers only offer the camera on HTTPS pages (and localhost).
    if (!navigator.mediaDevices) {
      this.cameraError.set('Kamera nicht verfügbar (HTTPS nötig).');
      return;
    }
    let stream: MediaStream;
    this.starting = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
    } catch (err) {
      this.cameraError.set(
        (err as DOMException).name === 'NotAllowedError'
          ? 'Kamerazugriff verweigert – bitte in den Browser-Einstellungen erlauben.'
          : 'Kamera konnte nicht gestartet werden.',
      );
      return;
    } finally {
      this.starting = false;
    }
    this.stream.set(stream);
    // The page was left or the login ended while the permission prompt was still open.
    if (this.destroyRef.destroyed || !this.auth.htlLoggedIn()) {
      this.stopCamera();
      return;
    }
    // Not fired by our own stop(): the system took the camera away (e.g. another app).
    stream.getVideoTracks()[0].onended = () => {
      if (this.stream() === stream) this.failCamera('Kamera wurde unterbrochen.');
    };
    try {
      this.detectLoop(stream, await this.decoder.load());
    } catch {
      if (this.stream() === stream) {
        this.failCamera(
          'QR-Scanner konnte nicht geladen werden – bitte Verbindung prüfen und erneut versuchen.',
        );
      }
    }
  }

  /** Looks for a code, one frame at a time, until this camera stream is stopped. */
  private detectLoop(stream: MediaStream, decode: DecodeFrame): void {
    if (this.stream() !== stream) return;
    this.detectTimer = setTimeout(async () => {
      // Hidden with the camera on: it was allowed in a prompt that covers the page.
      if (this.state().kind === 'scanning' && !document.hidden) {
        // A single unreadable frame (e.g. video not ready yet) must not end scanning.
        const codes = await decode(this.video().nativeElement).catch(() => undefined);
        if (codes && this.stream() === stream) {
          this.severalCodes.set(codes.length > 1);
          if (codes.length === 1) await this.handleScan(codes[0]);
        }
      }
      this.detectLoop(stream, decode);
    }, DETECT_INTERVAL_MS);
  }

  private stopCamera(): void {
    clearTimeout(this.detectTimer);
    this.stream()
      ?.getTracks()
      .forEach((track) => track.stop());
    this.stream.set(null);
    this.severalCodes.set(false);
  }

  private failCamera(message: string): void {
    this.stopCamera();
    this.cameraError.set(message);
  }

  private errorMessage(status: number): string {
    if (status === 0) return 'Keine Verbindung – nochmal scannen';
    if (status === 401 || status === 403) {
      return 'Bitte neu anmelden – dieser Login ist abgelaufen oder nicht für den Einlass freigeschaltet.';
    }
    return `Ticket konnte nicht geprüft werden (Fehler ${status}) – nochmal scannen`;
  }
}
