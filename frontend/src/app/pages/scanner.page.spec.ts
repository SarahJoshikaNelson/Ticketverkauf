import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Mock, MockInstance } from 'vitest';
import { ApiError, ApiService } from '../core/api.service';
import { AuthService, authInterceptor } from '../core/auth.service';
import { CheckIn } from '../core/models';
import { DecodeFrame, QrDecoderService } from '../core/qr-decoder.service';
import { ScannerPage } from './scanner.page';

const VALID: CheckIn = {
  result: 'valid',
  ticketNumber: 'CARS-0007',
  category: 'seated',
  seatLabel: 'Bildersaal · Tisch 4 · Platz 2',
  name: 'Oma Huber',
  checkedInAt: '2027-01-16T18:42:00Z',
};

/** jsdom has no camera, so `navigator.mediaDevices` is missing unless a test provides one. */
function stubCamera(getUserMedia: () => Promise<MediaStream>) {
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
}

function fakeStream() {
  const track = { stop: vi.fn(), onended: null as (() => void) | null };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  return { track, stream: stream as unknown as MediaStream };
}

describe('Einlass-Scanner', () => {
  let fixture: ComponentFixture<ScannerPage>;
  let el: HTMLElement;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  function signIn(lifetimeMs: number) {
    const auth = TestBed.inject(AuthService);
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'AT',
      refresh: 'RT',
      expiresAt: Date.now() + lifetimeMs,
    });
    return auth;
  }

  /** Signed in, as `scannerGuard` ensures. */
  function render() {
    if (!TestBed.inject(AuthService).htlLoggedIn()) signIn(300_000);
    fixture = TestBed.createComponent(ScannerPage);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const status = () => el.querySelector('[role="status"]')!.textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);

  async function scan(raw: string) {
    await fixture.componentInstance.handleScan(raw);
    fixture.detectChanges();
  }

  function click(label: string) {
    button(label)!.click();
    fixture.detectChanges();
  }

  describe('scan results', () => {
    let checkIn: MockInstance<ApiService['checkIn']>;

    beforeEach(() => {
      vi.setSystemTime('2027-01-16T19:00:00Z');
      checkIn = vi.spyOn(TestBed.inject(ApiService), 'checkIn').mockResolvedValue(VALID);
      render();
    });

    it('valid result shows Gültig, ticket number, Tisch and name', async () => {
      await scan('a');
      expect(checkIn).toHaveBeenCalledExactlyOnceWith('a');
      expect(el.querySelector('.scan-result.valid h2')!.textContent).toContain('Gültig');
      expect(status()).toContain('CARS-0007');
      expect(status()).toContain('Sitzplatz-Ticket · Bildersaal · Tisch 4 · Platz 2');
      expect(status()).toContain('Oma Huber');
    });

    it('a standard ticket shows its category without a seat', async () => {
      checkIn.mockResolvedValue({ ...VALID, category: 'standing', seatLabel: undefined });
      await scan('a');
      expect(status()).toContain('Standard-Ticket');
      expect(status()).not.toContain('·');
    });

    it('already_used shows Bereits eingelassen um HH:MM (Vienna time)', async () => {
      checkIn.mockResolvedValue({ ...VALID, result: 'already_used' });
      await scan('a');
      expect(el.querySelector('.scan-result h2')!.textContent!.trim()).toBe(
        'Bereits eingelassen um 19:42',
      );
      expect(status()).not.toContain('Gültig');
    });

    it.each([
      ['2027-01-10T17:00:00Z', 'Bereits eingelassen am 10.01.2027 um 18:00 Uhr'],
      // Already the 16th in Vienna, still the 15th in UTC.
      ['2027-01-15T23:30:00Z', 'Bereits eingelassen um 00:30'],
      ['2027-01-15T22:30:00Z', 'Bereits eingelassen am 15.01.2027 um 23:30 Uhr'],
    ])('already_used at %s shows the date unless it is today in Vienna', async (at, text) => {
      checkIn.mockResolvedValue({ ...VALID, result: 'already_used', checkedInAt: at });
      await scan('a');
      expect(el.querySelector('.scan-result h2')!.textContent!.trim()).toBe(text);
    });

    it('cancelled shows Storniert', async () => {
      checkIn.mockResolvedValue({ ...VALID, result: 'cancelled', checkedInAt: undefined });
      await scan('a');
      expect(status()).toContain('Storniert');
      expect(status()).toContain('CARS-0007');
    });

    it('unknown shows Ungültiges Ticket', async () => {
      checkIn.mockResolvedValue({ result: 'unknown' });
      await scan('https://example.invalid');
      expect(status()).toContain('Ungültiges Ticket');
    });

    describe('counter', () => {
      const counts = () =>
        [...el.querySelectorAll('.scan-counts span')].map((s) => s.textContent!.trim());

      function signInAs(username: string) {
        TestBed.inject(AuthService).me.set({
          authenticated: true,
          username,
          isAdmin: false,
          isScanner: true,
          canBuyStudentTicket: false,
        });
        render();
      }

      it('counts valid scans and all others next to each other, but no errors', async () => {
        expect(counts()).toEqual(['Gültig 0', 'Ungültig 0']);
        await scan('a');
        for (const result of ['already_used', 'cancelled', 'unknown'] as const) {
          checkIn.mockResolvedValueOnce({ ...VALID, result });
          click('Nächster Scan');
          await scan('a');
        }
        checkIn.mockRejectedValueOnce(new ApiError(0, 'HTTP_0', 'offline'));
        click('Nächster Scan');
        await scan('a');
        expect(counts()).toEqual(['Gültig 1', 'Ungültig 3']);
      });

      it('survives a reload, but another account starts at zero', async () => {
        signInAs('einlass1');
        await scan('a');
        signInAs('einlass1');
        expect(counts()).toEqual(['Gültig 1', 'Ungültig 0']);
        signInAs('einlass2');
        expect(counts()).toEqual(['Gültig 0', 'Ungültig 0']);
      });
    });

    it('same token while a result is shown sends one request', async () => {
      await Promise.all([scan('a'), scan('a')]);
      await scan('a');
      expect(checkIn).toHaveBeenCalledTimes(1);
      click('Nächster Scan');
      expect(status()).not.toContain('Gültig');
      await scan('a');
      expect(checkIn).toHaveBeenCalledTimes(2);
    });

    it('network error shows Keine Verbindung – nochmal scannen, then Nächster Scan recovers', async () => {
      checkIn.mockRejectedValueOnce(new ApiError(0, 'HTTP_0', 'offline'));
      await scan('a');
      expect(status()).toContain('Keine Verbindung – nochmal scannen');
      click('Nächster Scan');
      expect(status()).not.toContain('Keine Verbindung');
      await scan('a');
      expect(status()).toContain('Gültig');
    });

    it.each([401, 403])('%i shows a notice to log in again', async (code) => {
      checkIn.mockRejectedValue(new ApiError(code, 'HTTP_' + code, 'nope'));
      await scan('a');
      expect(status()).toContain('Bitte neu anmelden');
      expect(button('Nächster Scan')).toBeDefined();
    });

    it('any other failure shows a German notice and Nächster Scan recovers', async () => {
      checkIn.mockRejectedValueOnce(new ApiError(503, 'TRY_AGAIN', 'try again'));
      await scan('a');
      expect(status()).toContain('Ticket konnte nicht geprüft werden (Fehler 503)');
      click('Nächster Scan');
      await scan('a');
      expect(status()).toContain('Gültig');
    });

    describe('after a lost answer', () => {
      const LOST = 'Die Antwort des vorigen Scans ging verloren – Uhrzeit prüfen.';
      const lost = () => checkIn.mockRejectedValueOnce(new ApiError(0, 'HTTP_0', 'offline'));

      async function rescan(raw: string) {
        click('Nächster Scan');
        await scan(raw);
      }

      beforeEach(() => checkIn.mockResolvedValue({ ...VALID, result: 'already_used' }));

      it('already_used for the same token says so once, still as already used', async () => {
        lost();
        await scan('a');
        await rescan('a');
        expect(el.querySelector('.scan-result.already_used h2')!.textContent).toContain(
          'Bereits eingelassen um 19:42',
        );
        expect(status()).toContain(LOST);
        expect(status()).not.toContain('Gültig');
        await rescan('a');
        expect(status()).toContain('Bereits eingelassen');
        expect(status()).not.toContain(LOST);
      });

      it('other tokens never get the line, and the lost one still does after them', async () => {
        lost();
        await scan('a');
        lost();
        await rescan('b');
        await rescan('c');
        expect(status()).toContain('Bereits eingelassen');
        expect(status()).not.toContain(LOST);
        await rescan('a');
        expect(status()).toContain(LOST);
      });

      it('no line when the rescan is valid, nor on the scan after it', async () => {
        lost();
        await scan('a');
        checkIn.mockResolvedValueOnce(VALID);
        await rescan('a');
        expect(status()).toContain('Gültig');
        expect(status()).not.toContain(LOST);
        await rescan('a');
        expect(status()).not.toContain(LOST);
      });

      it.each([502, 504])('a gateway error %i counts as a lost answer', async (code) => {
        checkIn.mockRejectedValueOnce(new ApiError(code, 'HTTP_' + code, 'gateway'));
        await scan('a');
        expect(status()).toContain(`Ticket konnte nicht geprüft werden (Fehler ${code})`);
        await rescan('a');
        expect(status()).toContain(LOST);
      });

      it('no line when the server did answer with an error', async () => {
        checkIn.mockRejectedValueOnce(new ApiError(503, 'TRY_AGAIN', 'try again'));
        await scan('a');
        await rescan('a');
        expect(status()).toContain('Bereits eingelassen');
        expect(status()).not.toContain(LOST);
      });
    });
  });

  describe('server request', () => {
    const TOKEN_URL = '/protocol/openid-connect/token';
    const CHECK_IN_URL = '/api/scanner/check-in';
    /** Lets the token check before the request run. */
    const tick = () => Promise.resolve();

    it('an expired login token is renewed before the check-in', async () => {
      vi.useFakeTimers();
      const http = TestBed.inject(HttpTestingController);
      const auth = signIn(-1_000);
      render();
      const done = scan('abc');
      await vi.advanceTimersByTimeAsync(0);
      http.expectNone(CHECK_IN_URL);
      http
        .expectOne((r) => r.url.endsWith(TOKEN_URL))
        .flush({ access_token: 'AT2', refresh_token: 'RT2', expires_in: 300 });
      await vi.advanceTimersByTimeAsync(0);
      const req = http.expectOne(CHECK_IN_URL);
      expect(req.request.headers.get('Authorization')).toBe('Bearer AT2');
      req.flush(VALID);
      await done;
      expect(status()).toContain('Gültig');
      auth.expire();
    });

    it('no connection for the renewal sends nothing, keeps the login and is no lost answer', async () => {
      vi.useFakeTimers();
      const http = TestBed.inject(HttpTestingController);
      const auth = signIn(-1_000);
      render();
      const first = scan('abc');
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne((r) => r.url.endsWith(TOKEN_URL)).error(new ProgressEvent('error'));
      await first;
      http.expectNone(CHECK_IN_URL);
      expect(status()).toContain('Keine Verbindung – nochmal scannen');
      expect(auth.loggedIn()).toBe(true);

      click('Nächster Scan');
      signIn(300_000);
      const second = scan('abc');
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(CHECK_IN_URL).flush({ ...VALID, result: 'already_used' });
      await second;
      expect(status()).toContain('Bereits eingelassen');
      expect(status()).not.toContain('ging verloren');
      auth.expire();
    });

    it('leaving the page during the renewal sends no check-in', async () => {
      vi.useFakeTimers();
      const http = TestBed.inject(HttpTestingController);
      const auth = signIn(-1_000);
      render();
      const done = fixture.componentInstance.handleScan('abc');
      await vi.advanceTimersByTimeAsync(0);
      fixture.destroy();
      http
        .expectOne((r) => r.url.endsWith(TOKEN_URL))
        .flush({ access_token: 'AT2', refresh_token: 'RT2', expires_in: 300 });
      await done;
      http.expectNone(CHECK_IN_URL);
      auth.expire();
    });

    it('posts the QR content', async () => {
      render();
      const done = scan('abc');
      await tick();
      const req = TestBed.inject(HttpTestingController).expectOne(CHECK_IN_URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ token: 'abc' });
      req.flush(VALID);
      await done;
      expect(status()).toContain('Gültig');
    });

    it('an expired login ends the session and asks to log in again', async () => {
      const auth = signIn(300_000);
      render();
      const done = scan('abc');
      await tick();
      TestBed.inject(HttpTestingController)
        .expectOne(CHECK_IN_URL)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      await done;
      expect(auth.loggedIn()).toBe(false);
      expect(status()).toContain('Bitte neu anmelden');
    });

    it('a request without an answer ends as Keine Verbindung', async () => {
      vi.useFakeTimers();
      render();
      const done = scan('abc');
      await tick();
      const req = TestBed.inject(HttpTestingController).expectOne(CHECK_IN_URL);
      await vi.advanceTimersByTimeAsync(10_000);
      await done;
      expect(req.cancelled).toBe(true);
      expect(status()).toContain('Keine Verbindung – nochmal scannen');
    });
  });

  describe('camera', () => {
    let decode: Mock<DecodeFrame>;
    let load: MockInstance<QrDecoderService['load']>;
    let checkIn: MockInstance<ApiService['checkIn']>;

    beforeEach(() => {
      vi.useFakeTimers();
      decode = vi.fn<DecodeFrame>().mockResolvedValue([]);
      load = vi.spyOn(TestBed.inject(QrDecoderService), 'load').mockResolvedValue(decode);
      checkIn = vi.spyOn(TestBed.inject(ApiService), 'checkIn').mockResolvedValue(VALID);
    });

    async function advance(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
    }

    it('without navigator.mediaDevices shows Kamera nicht verfügbar', async () => {
      render();
      await advance(0);
      expect(status()).toContain('Kamera nicht verfügbar (HTTPS nötig).');
    });

    it('a denied permission says so, and Erneut versuchen starts the camera', async () => {
      const { stream } = fakeStream();
      const getUserMedia = vi
        .fn<() => Promise<MediaStream>>()
        .mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
        .mockResolvedValue(stream);
      stubCamera(getUserMedia);
      render();
      await advance(0);
      expect(status()).toContain(
        'Kamerazugriff verweigert – bitte in den Browser-Einstellungen erlauben.',
      );
      click('Erneut versuchen');
      await advance(0);
      expect(status()).not.toContain('Kamerazugriff');
      expect(getUserMedia).toHaveBeenLastCalledWith({
        video: { facingMode: 'environment' },
        audio: false,
      });
      expect(el.querySelector('video')!.srcObject).toBe(stream);
      expect(el.querySelector('video')!.muted).toBe(true);
    });

    it('any other camera failure shows a German notice', async () => {
      stubCamera(() => Promise.reject(new DOMException('in use', 'NotReadableError')));
      render();
      await advance(0);
      expect(status()).toContain('Kamera konnte nicht gestartet werden.');
    });

    it('a decoder that cannot load shows a notice, frees the camera and can be retried', async () => {
      const { stream, track } = fakeStream();
      stubCamera(() => Promise.resolve(stream));
      load.mockRejectedValueOnce(new Error('wasm'));
      render();
      await advance(0);
      expect(status()).toContain('QR-Scanner konnte nicht geladen werden');
      expect(track.stop).toHaveBeenCalled();
      click('Erneut versuchen');
      await advance(250);
      expect(decode).toHaveBeenCalled();
    });

    it('sends one request for a code seen in many frames and survives a bad frame', async () => {
      stubCamera(() => Promise.resolve(fakeStream().stream));
      decode.mockRejectedValueOnce(new Error('frame')).mockResolvedValue(['a']);
      render();
      await advance(3000);
      expect(checkIn).toHaveBeenCalledExactlyOnceWith('a');
      expect(status()).toContain('Gültig');
      expect(decode).toHaveBeenCalledTimes(2);
      click('Nächster Scan');
      await advance(1000);
      expect(checkIn).toHaveBeenCalledTimes(2);
    });

    it('several codes in a frame send nothing and show a hint until one or none is left', async () => {
      const hint = 'Nur ein Ticket vor die Kamera halten.';
      stubCamera(() => Promise.resolve(fakeStream().stream));
      decode.mockResolvedValue(['a', 'b']);
      render();
      await advance(250);
      expect(status()).toContain(hint);

      // The same hint stays in place untouched, so screen readers announce it once.
      const changes = vi.fn();
      const observer = new MutationObserver(changes);
      observer.observe(el.querySelector('[role="status"]')!, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      await advance(2000);
      expect(changes).not.toHaveBeenCalled();
      observer.disconnect();
      expect(checkIn).not.toHaveBeenCalled();

      decode.mockResolvedValue([]);
      await advance(250);
      expect(status()).not.toContain(hint);
      expect(status()).toContain('QR-Code des Tickets vor die Kamera halten.');

      decode.mockResolvedValue(['a', 'b']);
      await advance(250);
      expect(status()).toContain(hint);
      decode.mockResolvedValue(['b']);
      await advance(250);
      expect(checkIn).toHaveBeenCalledExactlyOnceWith('b');
      click('Nächster Scan');
      expect(status()).not.toContain(hint);
    });

    it('runs one detection at a time', async () => {
      stubCamera(() => Promise.resolve(fakeStream().stream));
      decode.mockReturnValue(new Promise(() => {}));
      render();
      await advance(3000);
      expect(decode).toHaveBeenCalledTimes(1);
    });

    it('leaving the page stops the camera and ignores a detection still running', async () => {
      const { stream, track } = fakeStream();
      stubCamera(() => Promise.resolve(stream));
      let found!: (codes: string[]) => void;
      decode.mockReturnValue(new Promise((resolve) => (found = resolve)));
      render();
      await advance(250);
      fixture.destroy();
      expect(track.stop).toHaveBeenCalled();
      found(['a']);
      await vi.advanceTimersByTimeAsync(3000);
      expect(decode).toHaveBeenCalledTimes(1);
      expect(checkIn).not.toHaveBeenCalled();
    });

    it('leaving during the permission prompt stops the stream once it arrives', async () => {
      const { stream, track } = fakeStream();
      let allow!: (s: MediaStream) => void;
      stubCamera(() => new Promise((resolve) => (allow = resolve)));
      render();
      fixture.destroy();
      allow(stream);
      await vi.advanceTimersByTimeAsync(1000);
      expect(track.stop).toHaveBeenCalled();
      expect(load).not.toHaveBeenCalled();
    });

    it('a camera the phone takes away shows a notice and can be restarted', async () => {
      const { stream, track } = fakeStream();
      stubCamera(() => Promise.resolve(stream));
      render();
      await advance(0);
      track.onended!();
      await advance(1000);
      expect(status()).toContain('Kamera wurde unterbrochen.');
      expect(decode).not.toHaveBeenCalled();
      click('Erneut versuchen');
      await advance(250);
      expect(decode).toHaveBeenCalled();
    });

    describe('when the login ends', () => {
      const LOGIN = 'Bitte neu anmelden';

      it('stops the camera, sends nothing more and does not restart it', async () => {
        const { stream, track } = fakeStream();
        const getUserMedia = vi.fn(() => Promise.resolve(stream));
        stubCamera(getUserMedia);
        render();
        await advance(250);
        decode.mockResolvedValue(['a']);
        TestBed.inject(AuthService).expire();
        await advance(1000);
        expect(track.stop).toHaveBeenCalled();
        expect(checkIn).not.toHaveBeenCalled();
        expect(status()).toContain(LOGIN);
        click('Erneut versuchen');
        await advance(1000);
        expect(getUserMedia).toHaveBeenCalledTimes(1);
        expect(status()).toContain(LOGIN);
      });

      it('keeps a shown result until Nächster Scan', async () => {
        const { stream, track } = fakeStream();
        stubCamera(() => Promise.resolve(stream));
        render();
        await advance(0);
        await scan('a');
        TestBed.inject(AuthService).expire();
        await advance(0);
        expect(track.stop).toHaveBeenCalled();
        expect(status()).toContain('Gültig');
        click('Nächster Scan');
        expect(status()).not.toContain('Oma Huber');
        expect(status()).toContain(LOGIN);
      });

      it('during the permission prompt stops the stream once it arrives', async () => {
        const { stream, track } = fakeStream();
        let allow!: (s: MediaStream) => void;
        stubCamera(() => new Promise((resolve) => (allow = resolve)));
        render();
        TestBed.inject(AuthService).expire();
        await advance(0);
        allow(stream);
        await advance(1000);
        expect(track.stop).toHaveBeenCalled();
        expect(load).not.toHaveBeenCalled();
        expect(status()).toContain(LOGIN);
      });
    });

    describe('after a phone lock or app switch', () => {
      let hidden: boolean;
      let cameras: ReturnType<typeof fakeStream>[];
      let getUserMedia: Mock<() => Promise<MediaStream>>;

      beforeEach(() => {
        hidden = false;
        vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
        cameras = [];
        getUserMedia = vi.fn(async () => {
          cameras.push(fakeStream());
          return cameras.at(-1)!.stream;
        });
        stubCamera(getUserMedia);
      });

      function setHidden(value: boolean) {
        hidden = value;
        document.dispatchEvent(new Event('visibilitychange'));
      }

      it('restarts a running camera, with one stream and one detection loop', async () => {
        render();
        await advance(0);
        setHidden(true);
        expect(getUserMedia).toHaveBeenCalledTimes(1);
        setHidden(false);
        await advance(0);
        expect(cameras).toHaveLength(2);
        expect(cameras[0].track.stop).toHaveBeenCalled();
        expect(cameras[1].track.stop).not.toHaveBeenCalled();
        expect(el.querySelector('video')!.srcObject).toBe(cameras[1].stream);
        await advance(1000);
        expect(decode).toHaveBeenCalledTimes(4);
      });

      it('turns the camera off while hidden and scans nothing', async () => {
        render();
        await advance(0);
        decode.mockResolvedValue(['a']);
        setHidden(true);
        expect(cameras[0].track.stop).toHaveBeenCalled();
        await advance(3000);
        expect(decode).not.toHaveBeenCalled();
        expect(checkIn).not.toHaveBeenCalled();
      });

      it('a camera allowed while the prompt hides the page scans only once it is shown', async () => {
        let allow!: (s: MediaStream) => void;
        getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)));
        decode.mockResolvedValue(['a']);
        render();
        setHidden(true);
        allow(fakeStream().stream);
        await advance(1000);
        expect(decode).not.toHaveBeenCalled();
        setHidden(false);
        await advance(250);
        expect(checkIn).toHaveBeenCalledExactlyOnceWith('a');
      });

      it('a detection running during the restart starts no second loop', async () => {
        let found!: (codes: string[]) => void;
        decode.mockReturnValueOnce(new Promise((resolve) => (found = resolve)));
        render();
        await advance(250);
        setHidden(true);
        setHidden(false);
        await advance(0);
        found(['a']);
        await advance(1000);
        expect(checkIn).not.toHaveBeenCalled();
        expect(decode).toHaveBeenCalledTimes(5);
      });

      it('restarts a camera the phone took away while the page was hidden', async () => {
        render();
        await advance(0);
        setHidden(true);
        cameras[0].track.onended!();
        setHidden(false);
        await advance(0);
        expect(cameras).toHaveLength(2);
        expect(status()).not.toContain('Kamera wurde unterbrochen.');
      });

      it('a late end of the old camera does not stop the new one', async () => {
        render();
        await advance(0);
        setHidden(true);
        setHidden(false);
        await advance(0);
        cameras[0].track.onended!();
        await advance(0);
        expect(status()).not.toContain('Kamera wurde unterbrochen.');
        expect(cameras[1].track.stop).not.toHaveBeenCalled();
      });

      it('keeps a shown result or error', async () => {
        render();
        await advance(0);
        await scan('a');
        setHidden(true);
        setHidden(false);
        await advance(500);
        expect(status()).toContain('Gültig');
        click('Nächster Scan');
        checkIn.mockRejectedValueOnce(new ApiError(0, 'HTTP_0', 'offline'));
        await scan('a');
        setHidden(true);
        setHidden(false);
        await advance(500);
        expect(status()).toContain('Keine Verbindung – nochmal scannen');
        expect(cameras).toHaveLength(3);
      });

      it.each(['before', 'after'])(
        'a permission prompt that hides the page causes no restart (granted %s it is shown again)',
        async (order) => {
          const camera = fakeStream();
          let allow!: (s: MediaStream) => void;
          getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)));
          render();
          setHidden(true);
          if (order === 'before') {
            allow(camera.stream);
            await advance(0);
          }
          setHidden(false);
          allow(camera.stream);
          await advance(1000);
          expect(getUserMedia).toHaveBeenCalledTimes(1);
          expect(camera.track.stop).not.toHaveBeenCalled();
        },
      );

      it('a camera that is off stays off', async () => {
        getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
        render();
        await advance(0);
        setHidden(true);
        setHidden(false);
        await advance(0);
        expect(getUserMedia).toHaveBeenCalledTimes(1);
        expect(status()).toContain('Kamerazugriff verweigert');
      });

      it('overlapping starts ask for one camera', async () => {
        render();
        void fixture.componentInstance.startCamera();
        await advance(0);
        expect(cameras).toHaveLength(1);
        await advance(1000);
        expect(decode).toHaveBeenCalledTimes(4);
      });

      it('leaving during the restart stops the new camera and ends the listening', async () => {
        render();
        await advance(0);
        setHidden(true);
        setHidden(false);
        fixture.destroy();
        await vi.advanceTimersByTimeAsync(1000);
        expect(cameras).toHaveLength(2);
        expect(cameras.every((c) => c.track.stop.mock.calls.length > 0)).toBe(true);
        expect(decode).not.toHaveBeenCalled();
        setHidden(true);
        setHidden(false);
        expect(getUserMedia).toHaveBeenCalledTimes(2);
      });
    });
  });
});
