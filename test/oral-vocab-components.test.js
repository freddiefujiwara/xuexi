import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import Oral from '../src/components/Oral.vue';
import Vocab from '../src/components/Vocab.vue';

const clickByText = async (wrapper, text) => {
  const btn = wrapper.findAll('button').find((b) => b.text().includes(text));
  expect(btn, `button "${text}"`).toBeTruthy();
  await btn.trigger('click');
  return btn;
};

describe('Oral component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:dummy');
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(),
      speak: vi.fn(),
      getVoices: () => [{ lang: 'zh-CN' }],
    });
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      constructor(text) { this.text = text; }
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('repeat/picture/question flow, timer, set switch, finish', async () => {
    const w = mount(Oral);
    expect(w.text()).toContain('1 / 15 問');
    expect(w.text()).toContain('聞いて繰り返す');

    await clickByText(w, '聞く');
    await flushPromises();
    await clickByText(w, '文を見る');
    expect(w.text()).toContain('我每天早上六点起床');
    await clickByText(w, '文を隠す');
    expect(w.text()).not.toContain('我每天早上六点起床');

    await clickByText(w, 'タイマー開始');
    expect(w.text()).toContain('10 秒');
    vi.advanceTimersByTime(3000);
    await flushPromises();
    expect(w.text()).toContain('7 秒');
    vi.advanceTimersByTime(7000);
    await flushPromises();
    expect(w.text()).not.toContain('秒</span>');

    // Walk to the picture section (9th) and the question section (14th).
    for (let i = 0; i < 8; i += 1) await clickByText(w, '次へ');
    expect(w.text()).toContain('写真だと思って');
    for (let i = 0; i < 5; i += 1) await clickByText(w, '次へ');
    expect(w.text()).toContain('你为什么学习中文？');
    await clickByText(w, '質問を聞く');
    await flushPromises();
    await clickByText(w, '次へ');
    await clickByText(w, '終わる');
    expect(w.emitted('finished')).toBeTruthy();

    await clickByText(w, '前へ');
    await clickByText(w, 'セット2');
    expect(w.text()).toContain('1 / 15 問');
    w.unmount();
  });

  test('recording success creates a playback URL; second recording revokes the first', async () => {
    const track = { stop: vi.fn() };
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) },
    });
    class FakeRecorder {
      constructor(stream) { this.stream = stream; this.mimeType = 'audio/webm'; }
      start() { this.ondataavailable({ data: new Blob(['x']) }); }
      stop() { this.onstop(); }
    }
    vi.stubGlobal('MediaRecorder', FakeRecorder);

    const w = mount(Oral);
    await clickByText(w, '録音して話す');
    await flushPromises();
    expect(w.text()).toContain('録音を止める');
    await clickByText(w, '録音を止める');
    await flushPromises();
    expect(w.find('audio').exists()).toBe(true);
    expect(track.stop).toHaveBeenCalled();

    await clickByText(w, '録音して話す');
    await flushPromises();
    await clickByText(w, '録音を止める');
    await flushPromises();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:dummy');

    // Moving on clears the recording (revoking again).
    await clickByText(w, '次へ');
    expect(w.find('audio').exists()).toBe(false);
    w.unmount();
  });

  test('microphone failure alerts and keeps the timer usable', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn(async () => { throw new Error('denied'); }) },
    });
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const w = mount(Oral);
    await clickByText(w, '録音して話す');
    await flushPromises();
    expect(alertSpy).toHaveBeenCalled();
    await clickByText(w, 'タイマー開始');
    expect(w.text()).toContain('10 秒');
    w.unmount();
  });
});

describe('Vocab component', () => {
  const words = Array.from({ length: 6 }, (_, i) => ({
    id: `w${i}`, ja: `単語${i}`, zh: `词${i}`, pinyin: `ci${i}`, level: (i % 3) + 1,
  }));

  afterEach(() => vi.unstubAllGlobals());

  test('level switch, wrong answer re-queues, finish and restart', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const w = mount(Vocab, { props: { words } });
    expect(w.text()).toContain('全部（6）');
    await clickByText(w, 'HSK1');
    expect(w.text()).toContain('スタート');
    await clickByText(w, '全部');
    await clickByText(w, 'スタート');

    // Answer wrong once, then keep answering correctly via the shown zh.
    const input = () => w.find('.vocab-input');
    await input().setValue('まちがい');
    await clickByText(w, '答え合わせ');
    expect(w.text()).toContain('不正解');
    await clickByText(w, '次へ');

    for (let guard = 0; guard < 12 && !w.text().includes('お疲れさまでした'); guard += 1) {
      // Reveal by answering wrong is wasteful; instead read the ja and map back.
      const ja = w.find('.vocab-ja').text();
      const word = words.find((x) => x.ja === ja);
      await input().setValue(word.zh);
      await input().trigger('keyup.enter');
      expect(w.text()).toContain('正解');
      input().element.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
      await flushPromises();
    }
    expect(w.text()).toContain('お疲れさまでした');
    await clickByText(w, 'もう5問');
    expect(w.find('.vocab-ja').exists()).toBe(true);
    w.unmount();
  });

  test('empty word list disables start', async () => {
    const w = mount(Vocab, { props: { words: [] } });
    expect(w.text()).toContain('単語データがまだ届いていません');
    const start = w.findAll('button').find((b) => b.text().includes('スタート'));
    expect(start.attributes('disabled')).toBeDefined();
  });
});
