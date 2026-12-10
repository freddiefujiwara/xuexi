import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildShareCanvas, shareCanvasImage, SHARE_W, SHARE_H } from '../src/lib/shareImage.js';

// jsdom has no canvas, so a recording 2D context stands in for it.
function fakeCtx() {
  const texts = [];
  const ctx = new Proxy({ texts }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'fillText') return (s) => texts.push(String(s));
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return ctx;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete navigator.canShare;
  delete navigator.share;
});

describe('buildShareCanvas', () => {
  const args = {
    year: 2026, month: 11, byDate: { '2026-11-10': 300, '2026-11-11': 1800, '2026-11-12': 4000 },
    todaySeconds: 780, streakDays: 3, dark: false, today: '2026-11-11',
  };

  it('draws a 1080x1350 canvas with title, month, footer and one number per day', async () => {
    const ctx = fakeCtx();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const canvas = await buildShareCanvas(args);
    expect(canvas.width).toBe(SHARE_W);
    expect(canvas.height).toBe(SHARE_H);
    expect(ctx.texts).toContain('今日の勉強 13 分');
    expect(ctx.texts).toContain('連続 3 日');
    expect(ctx.texts).toContain('2026年11月');
    expect(ctx.texts).toContain('freddiefujiwara.com/xuexi');
    for (const d of ['1', '15', '30']) expect(ctx.texts).toContain(d);
    expect(ctx.texts.filter((t) => t === '日').length).toBe(1);
  });

  it('uses the dark palette when asked', async () => {
    const ctx = fakeCtx();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const fills = [];
    Object.defineProperty(ctx, 'fillStyle', { set: (v) => fills.push(v), get: () => '' });
    await buildShareCanvas({ ...args, dark: true });
    expect(fills[0]).toBe('#17140f');
  });
});

describe('shareCanvasImage', () => {
  const canvasWith = (blob) => ({ toBlob: (cb) => cb(blob) });
  const blob = () => new Blob(['png'], { type: 'image/png' });

  it('throws when the canvas cannot produce an image', async () => {
    await expect(shareCanvasImage(canvasWith(null))).rejects.toThrow('画像を作れませんでした');
  });

  it('shares image plus text when the platform allows it', async () => {
    navigator.canShare = vi.fn(() => true);
    navigator.share = vi.fn(async () => {});
    await expect(shareCanvasImage(canvasWith(blob()), '今日も勉強')).resolves.toBe('shared');
    expect(navigator.share.mock.calls[0][0].text).toBe('今日も勉強');
    expect(navigator.share.mock.calls[0][0].files[0].name).toBe('xuexi-record.png');
  });

  it('falls back to image-only sharing when text is not accepted', async () => {
    navigator.canShare = vi.fn((d) => !d.text);
    navigator.share = vi.fn(async () => {});
    await expect(shareCanvasImage(canvasWith(blob()), 'text')).resolves.toBe('shared');
    expect(navigator.share.mock.calls[0][0].text).toBeUndefined();
  });

  it('downloads the file when sharing is unavailable', async () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await expect(shareCanvasImage(canvasWith(blob()), 'text')).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    vi.useRealTimers();
  });

  it('downloads when canShare rejects files entirely', async () => {
    navigator.canShare = vi.fn(() => false);
    URL.createObjectURL = vi.fn(() => 'blob:y');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await expect(shareCanvasImage(canvasWith(blob()))).resolves.toBe('downloaded');
  });
});
