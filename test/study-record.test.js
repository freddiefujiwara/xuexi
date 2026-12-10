import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, test, vi, afterEach } from 'vitest';
import StudyRecord from '../src/components/StudyRecord.vue';

const mod = vi.hoisted(() => ({ share: vi.fn() }));
vi.mock('../src/lib/shareImage.js', async (orig) => {
  const actual = await orig();
  return {
    ...actual,
    buildShareCanvas: vi.fn(async () => ({})),
    shareCanvasImage: (...a) => mod.share(...a),
  };
});

const mountIt = (props = {}) =>
  mount(StudyRecord, {
    props: { studyLog: [], todaySeconds: 0, streakDays: 0, doneDates: [], ...props },
  });
const button = (w, label) => w.findAll('button').find((b) => b.text().includes(label));

afterEach(() => {
  vi.restoreAllMocks();
  mod.share.mockReset();
  window.matchMedia = undefined;
  delete navigator.clipboard;
});

describe('StudyRecord hero and calendar', () => {
  test('shows today minutes and the streak, and switches the message when studied', () => {
    const idle = mountIt();
    expect(idle.text()).toContain('今日はこれからです');
    const busy = mountIt({ todaySeconds: 780, streakDays: 4 });
    expect(busy.text()).toContain('13分');
    expect(busy.text()).toContain('連続 4 日');
    expect(busy.text()).toContain('今日も勉強しました');
  });

  test('month arrows move the calendar and wrap across the year', async () => {
    const w = mountIt();
    const start = w.get('.cal-title').text();
    await button(w, '→').trigger('click');
    expect(w.get('.cal-title').text()).not.toBe(start);
    await button(w, '←').trigger('click');
    expect(w.get('.cal-title').text()).toBe(start);
    for (let i = 0; i < 12; i++) await button(w, '←').trigger('click');
    const y = Number(start.match(/^(\d+)年/)[1]);
    expect(w.get('.cal-title').text()).toBe(start.replace(`${y}年`, `${y - 1}年`));
  });
});

describe('StudyRecord clear records', () => {
  test('emits clear-records only after confirming', async () => {
    const w = mountIt();
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    await button(w, '学習記録を削除する').trigger('click');
    expect(w.emitted('clear-records')).toBeUndefined();
    await button(w, '学習記録を削除する').trigger('click');
    expect(w.emitted('clear-records')).toHaveLength(1);
    expect(w.text()).toContain('学習記録を削除しました。');
  });
});

describe('StudyRecord transfer link', () => {
  test('builds an import link and copies it', async () => {
    const w = mountIt({ studyLog: [{ date: '2026-11-10', seconds: 300 }], doneDates: ['2026-11-10'] });
    await button(w, '引き継ぎリンクを作る').trigger('click');
    const url = w.findAll('textarea').map((t) => t.element.value).find((v) => v.includes('#import='));
    expect(url).toMatch(/^https:\/\/freddiefujiwara\.com\/xuexi\/record\/#import=.+/);
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await button(w, 'リンクをコピー').trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(w.text()).toContain('コピーしました');
  });

  test('says so when copying fails', async () => {
    const w = mountIt();
    await button(w, '引き継ぎリンクを作る').trigger('click');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('no'); } }, configurable: true });
    await button(w, 'リンクをコピー').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('コピーできませんでした');
  });
});

describe('StudyRecord image saving', () => {
  test('image-only: downloaded, shared, failed and cancelled', async () => {
    window.matchMedia = () => ({ matches: false });
    const w = mountIt();
    const save = () => button(w, '画像で保存');
    mod.share.mockResolvedValueOnce('downloaded');
    await save().trigger('click'); await flushPromises();
    expect(w.text()).toContain('画像をダウンロードしました。');
    mod.share.mockResolvedValueOnce('shared');
    await save().trigger('click'); await flushPromises();
    expect(w.text()).toContain('共有しました。');
    mod.share.mockRejectedValueOnce(new Error('boom'));
    await save().trigger('click'); await flushPromises();
    expect(w.text()).toContain('画像を作れませんでした。');
    const abort = Object.assign(new Error('abort'), { name: 'AbortError' });
    mod.share.mockRejectedValueOnce(abort);
    await save().trigger('click'); await flushPromises();
    expect(w.text()).not.toContain('画像を作れませんでした。');
  });

  test('share sheet mode shares image and text; failure is reported', async () => {
    window.matchMedia = (q) => ({ matches: q.includes('pointer: coarse') });
    navigator.canShare = () => true;
    navigator.share = async () => {};
    const w = mountIt({ todaySeconds: 600, streakDays: 1 });
    await flushPromises();
    mod.share.mockResolvedValueOnce('shared');
    await button(w, '学習記録をSNSに共有').trigger('click'); await flushPromises();
    expect(w.text()).toContain('共有しました。');
    expect(mod.share.mock.calls[0][1]).toContain('分');
    mod.share.mockRejectedValueOnce(new Error('x'));
    await button(w, '学習記録をSNSに共有').trigger('click'); await flushPromises();
    expect(w.text()).toContain('共有できませんでした。');
    delete navigator.canShare; delete navigator.share;
  });
});
