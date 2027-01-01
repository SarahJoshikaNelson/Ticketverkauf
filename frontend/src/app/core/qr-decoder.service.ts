import { Injectable } from '@angular/core';
import type { BarcodeDetector } from 'barcode-detector/ponyfill';

/** Distinct contents of all QR codes in the current video frame. */
export type DecodeFrame = (video: HTMLVideoElement) => Promise<string[]>;

/**
 * QR decoder (ZXing as WebAssembly) for the entrance scanner, loaded on first use so shop visitors
 * don't download it. angular.json copies the `.wasm` file from the installed zxing-wasm package to
 * `assets/`: the entrance must not depend on the package's default, a public CDN.
 */
@Injectable({ providedIn: 'root' })
export class QrDecoderService {
  private detector?: BarcodeDetector;

  /** Rejects if the decoder cannot be loaded; calling it again retries. */
  async load(): Promise<DecodeFrame> {
    const detector = (this.detector ??= await this.create());
    return async (video) => [...new Set((await detector.detect(video)).map((c) => c.rawValue))];
  }

  private async create(): Promise<BarcodeDetector> {
    const zxing = await import('barcode-detector/ponyfill');
    await zxing.prepareZXingModule({
      overrides: {
        // The version keeps browsers from pairing a cached older file with a newer package.
        locateFile: (file: string) =>
          new URL(`assets/${file}?v=${zxing.ZXING_WASM_VERSION}`, document.baseURI).href,
      },
      fireImmediately: true,
    });
    return new zxing.BarcodeDetector({ formats: ['qr_code'] });
  }
}
