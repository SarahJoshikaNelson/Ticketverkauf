import { TestBed } from '@angular/core/testing';
import { ZXING_WASM_VERSION, prepareZXingModule } from 'barcode-detector/ponyfill';
import { QrDecoderService } from './qr-decoder.service';

const detect = vi.hoisted(() => vi.fn());
vi.mock('barcode-detector/ponyfill', () => ({
  ZXING_WASM_VERSION: '9.9.9',
  prepareZXingModule: vi.fn(),
  BarcodeDetector: class {
    detect = detect;
  },
}));

describe('QrDecoderService', () => {
  const prepare = vi.mocked(prepareZXingModule);
  const video = document.createElement('video');

  beforeEach(() => prepare.mockReset());

  it('loads the decoder once, from our own app instead of the CDN', async () => {
    const decoder = TestBed.inject(QrDecoderService);
    await decoder.load();
    await decoder.load();
    expect(prepare).toHaveBeenCalledTimes(1);
    const options = prepare.mock.calls[0][0]!;
    expect(options.fireImmediately).toBe(true);
    expect(options.overrides!.locateFile!('zxing_reader.wasm', 'https://cdn.invalid/')).toBe(
      new URL(`assets/zxing_reader.wasm?v=${ZXING_WASM_VERSION}`, document.baseURI).href,
    );
  });

  it('tries again after a failed load', async () => {
    const decoder = TestBed.inject(QrDecoderService);
    prepare.mockRejectedValueOnce(new Error('offline'));
    await expect(decoder.load()).rejects.toThrow('offline');
    await expect(decoder.load()).resolves.toBeTypeOf('function');
  });

  it('returns every distinct code in the frame', async () => {
    const decode = await TestBed.inject(QrDecoderService).load();
    detect
      .mockResolvedValueOnce([{ rawValue: 'a' }, { rawValue: 'b' }, { rawValue: 'a' }])
      .mockResolvedValueOnce([]);
    expect(await decode(video)).toEqual(['a', 'b']);
    expect(await decode(video)).toEqual([]);
  });
});
