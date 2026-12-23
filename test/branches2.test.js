import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import App from '../src/App.vue';
import Drill from '../src/components/Drill.vue';
import ExerciseSession from '../src/components/ExerciseSession.vue';
import StudyRecord from '../src/components/StudyRecord.vue';
import Vocab from '../src/components/Vocab.vue';
import { trackPageView } from '../src/lib/analytics.js';
import { loadCachedSection } from '../src/lib/data.js';
import { buildSession, canCloze, canOrder, mutateZh } from '../src/lib/exercises.js';
import { loadDone } from '../src/lib/progress.js';
import { buildShareCanvas } from '../src/lib/shareImage.js';
import {
  decodeTransfer, encodeTransfer, loadStudyLog, logByDate, studyLogEntries,
} from '../src/lib/study.js';
import { buildXuexiTools } from '../src/lib/webmcpTools.js';
import { encodeTransfer as encode } from '../src/lib/study.js';

vi.mock('../src/config.js', () => ({ API_URL: 'https://example.com/exec' }));

describe('remaining branches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('analytics without location/document', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    vi.stubGlobal('location', undefined);
    vi.stubGlobal('document', undefined);
    trackPageView('cards');
    expect(gtag).toHaveBeenCalledWith('event', 'page_view',
      expect.objectContaining({ page_path: '/', page_title: '' }));
    delete window.gtag;
  });

  test('data/progress/study storage edges', () => {
    const storage = (v) => ({ getItem: () => v });
    expect(loadCachedSection('cards', storage('null'))).toBeNull();
    expect(loadCachedSection('cards', storage('{"rows":{}}'))).toBeNull();
    expect(loadDone(storage('42'))).toEqual([]);
    expect(loadStudyLog({ getItem: () => { throw new Error('denied'); } })).toEqual({});
    expect(logByDate([{ date: '2026-01-01', seconds: { toString: 42 } }]))
      .toEqual({ '2026-01-01': 0 });
    expect(encodeTransfer({}, [{ toString: 42 }, null])).toBeDefined();
    expect(decodeTransfer('a')).toBeNull();
    expect(studyLogEntries({ '2026-01-03': 1, '2026-01-01': 2, '2026-01-02': 3 })
      .map((e) => e.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
  });

  test('exercises edges', () => {
    expect(canOrder({ chunks: 'a|b|c' })).toBe(false);
    expect(canCloze({ target: 'x' })).toBe(false);
    const timeCard = { id: 't', zh: '我今天去学校', target: '学校' };
    expect(mutateZh(timeCard, [timeCard], () => 0).length).toBeGreaterThan(0);
    const dup = { id: 'd', zh: 'aab', chunks: 'a|a|b' };
    expect(mutateZh(dup, [dup], () => 0)).toEqual([]);
    const plain = { id: 'p', ja: 'あ', zh: '啊' };
    const orderable = { id: 'o', ja: 'あ', zh: 'abc', chunks: 'a|b|c' };
    const session = buildSession([plain, plain, orderable], [plain, orderable], () => 0.9);
    expect(session[2].type).toBe('order');
  });

  test('webmcp sort with equal lessons; share canvas level 3', async () => {
    const tools = buildXuexiTools({
      getSection: async () => [
        { id: 'a', lesson: '2026-01-01', zh: '一', ja: 'いち' },
        { id: 'b', lesson: '2026-01-02', zh: '二', ja: 'に' },
      ],
      getStudy: () => ({}),
    });
    const list = tools.find((t) => t.name === 'list_review_cards');
    expect((await list.execute({})).total_matches).toBe(2);

    const ctx = new Proxy({}, { get: (t, p) => (p in t ? t[p] : () => {}), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const canvas = await buildShareCanvas({
      year: 2026, month: 1, byDate: { '2026-01-01': 3600, '2026-01-02': 900 },
      todaySeconds: 3600, streakDays: 1, dark: true, today: '2026-01-01',
    });
    expect(canvas.height).toBe(1350);
  });

  test('Drill judge guard and まだ button', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ ok: false }) })));
    const drills = [{ id: 'd1', question: '什么？', q_pinyin: 'shenme', answer: '这个。', a_pinyin: 'zhege', qword: '什么' }];
    const w = mount(Drill, { props: { drills } });
    await w.find('.drill-input').trigger('keyup.enter');
    expect(w.text()).toContain('判定する');
    await w.find('.drill-input').setValue('那个。');
    const judge = w.findAll('button').find((b) => b.text() === '判定する');
    await judge.trigger('click');
    await flushPromises();
    await flushPromises();
    const mada = w.findAll('button').find((b) => b.text() === 'まだ');
    await mada.trigger('click');
    expect(w.text()).toContain('再挑戦');
  });

  test('ExerciseSession pool fallback and missing lesson', async () => {
    const cards = [{ id: 'c1', ja: 'あ', zh: '啊', pinyin: 'a', pillar: '文法' }];
    const w = mount(ExerciseSession, { props: { cards, pool: [] } });
    expect(w.text()).toContain('のレッスン');
  });

  test('Vocab judge guard on empty input', async () => {
    const words = [{ id: 'w1', ja: '猫', zh: '猫', pinyin: 'mao', level: 1 }];
    const w = mount(Vocab, { props: { words } });
    const start = w.findAll('button').find((b) => b.text().includes('スタート'));
    await start.trigger('click');
    await w.find('.vocab-input').trigger('keyup.enter');
    expect(w.text()).not.toContain('正解');
  });

  test('StudyRecord transfer copy and share sheet paths', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText },
      share: vi.fn(async () => {}),
      canShare: vi.fn(() => true),
    });
    window.matchMedia = (q) => ({ matches: q.includes('pointer: coarse') });
    const ctx = new Proxy({}, { get: (t, p) => (p in t ? t[p] : () => {}), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    HTMLCanvasElement.prototype.toBlob = function (cb) { cb(new Blob(['x'], { type: 'image/png' })); };
    URL.createObjectURL = vi.fn(() => 'blob:dummy');
    URL.revokeObjectURL = vi.fn();

    const w = mount(StudyRecord, {
      props: { studyLog: [], todaySeconds: 600, streakDays: 1, doneDates: [] },
      attachTo: document.body,
    });
    await flushPromises();
    const make = w.findAll('button').find((b) => b.text().includes('引き継ぎリンクを作る'));
    await make.trigger('click');
    await flushPromises();
    const copyLink = w.findAll('button').find((b) => b.text().includes('リンクをコピー'));
    if (copyLink) await copyLink.trigger('click');
    const share = w.findAll('button').find((b) => b.text().includes('SNSに共有'));
    expect(share).toBeTruthy();
    await share.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('共有しました');
    const save = w.findAll('button').find((b) => b.text().includes('画像で保存'));
    await save.trigger('click');
    await flushPromises();
    navigator.canShare = () => false;
    await share.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('画像をダウンロードしました');
    navigator.canShare = () => true;
    navigator.share = async () => { const e = new Error('abort'); e.name = 'AbortError'; throw e; };
    await share.trigger('click');
    await flushPromises();
    w.unmount();
  });

  test('StudyRecord canShare throwing falls back; share abort is quiet', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      share: vi.fn(async () => { const e = new Error('abort'); e.name = 'AbortError'; throw e; }),
      canShare: vi.fn(() => { throw new Error('no'); }),
    });
    window.matchMedia = () => ({ matches: true });
    const w = mount(StudyRecord, {
      props: { studyLog: [], todaySeconds: 0, streakDays: 0, doneDates: [] },
    });
    await flushPromises();
    expect(w.findAll('button').some((b) => b.text().includes('SNSに共有'))).toBe(false);
    w.unmount();
  });
});

describe('App remaining branches', () => {
  let wrapper;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const text = String(url);
      if (text.includes('type=words')) {
        return { ok: true, json: async () => ({ words: [{ id: 'w1', ja: '猫', zh: '猫', pinyin: 'mao', level: 1 }] }) };
      }
      if (text.includes('type=')) {
        return { ok: true, json: async () => ({ cards: [] }) };
      }
      return { ok: true, text: async () => '<html></html>', json: async () => ({}) };
    }));
  });
  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const mountAt = async (path) => {
    window.history.replaceState(null, '', path);
    wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    return wrapper;
  };

  test('vocab tab renders; cached section is a cache hit', async () => {
    sessionStorage.setItem('xuexi:section:words', JSON.stringify({
      rows: [{ id: 'w1', ja: '猫', zh: '猫', pinyin: 'mao', level: 1 }],
      generatedAt: null, fetchedAt: Date.now(),
    }));
    await mountAt('/xuexi/vocabulary/');
    expect(wrapper.text()).toContain('単語練習');
    expect(wrapper.text()).toContain('全部（1）');
  });

  test('transfer with only done dates imports', async () => {
    const encoded = encode({}, ['2026-01-01']);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await mountAt(`/xuexi/record/#import=${encoded}`);
    expect(wrapper.text()).toContain('引き継ぎデータを取り込みました');
  });

  test('unfocused and idle time commits and stops counting', async () => {
    vi.useFakeTimers();
    await mountAt('/xuexi/');
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    vi.advanceTimersByTime(3000);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(wrapper.text()).toContain('レッスンの復習');
  });

  test('update check is skipped once the bar is shown', async () => {
    const script = document.createElement('script');
    script.src = 'https://example.com/xuexi/assets/main-abc123.js';
    document.head.appendChild(script);
    const fetchMock = vi.fn(async (url) => {
      const text = String(url);
      if (text.includes('type=')) return { ok: true, json: async () => ({ cards: [] }) };
      return {
        ok: true,
        text: async () => '<script src="/xuexi/assets/main-def456.js"></script>',
        json: async () => ({}),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    await mountAt('/xuexi/');
    await flushPromises();
    expect(wrapper.text()).toContain('新しい版があります');
    const calls = fetchMock.mock.calls.length;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(fetchMock.mock.calls.length).toBe(calls);
    script.remove();
  });
});

describe('audio and drill-tab remaining branches', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  test('drill tab renders in App', async () => {
    localStorage.clear(); sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const text = String(url);
      if (text.includes('type=drills')) {
        return { ok: true, json: async () => ({ drills: [{ id: 'd1', question: '什么？', q_pinyin: 'shenme', answer: '这个。', a_pinyin: 'zhege', qword: '什么' }] }) };
      }
      return { ok: true, text: async () => '<html></html>', json: async () => ({}) };
    }));
    window.history.replaceState(null, '', '/xuexi/drill/');
    const w = mount(App, { attachTo: document.body });
    await flushPromises();
    expect(w.text()).toContain('疑問詞ドリル');
    w.unmount();
  });

  test('audio eviction skips the playing url; stale utterance and fetch are ignored', async () => {
    vi.resetModules();
    const player = {
      src: '', paused: true,
      play: vi.fn(async () => { player.paused = false; }),
      pause: vi.fn(() => { player.paused = true; }),
      addEventListener: vi.fn(),
    };
    vi.stubGlobal('Audio', function () { return player; });
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:u${++n}`);
    URL.revokeObjectURL = vi.fn();
    const fetchMock = vi.fn(async () => ({
      ok: true, json: async () => ({ ok: true, audio: 'aGVsbG8=', mimeType: 'audio/mpeg' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const audio = await import('../src/lib/audio.js');
    for (let i = 0; i < 64; i++) await audio.speakChinese(`文${i}`);
    player.src = 'blob:u1';
    await audio.speakChinese('新しい文');
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:u1');

    // utterance end after stop is a no-op
    let utterance;
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [], speak: (u) => { utterance = u; }, cancel: vi.fn(),
    });
    vi.stubGlobal('SpeechSynthesisUtterance', function (text) { this.text = text; });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await audio.speakChinese('フォールバック文');
    audio.stopAudio();
    utterance.onend();
    expect(audio.playingText()).toBeNull();
    expect(audio.audioState()).toBeNull();

    // fetch rejecting after stop does not fall back
    let rejectFetch;
    fetchMock.mockImplementationOnce(() => new Promise((_, reject) => { rejectFetch = reject; }));
    const pending = audio.speakChinese('保留中の文');
    audio.stopAudio();
    rejectFetch(new Error('late'));
    await pending;
    expect(audio.playingText()).toBeNull();
    expect(audio.audioState()).toBeNull();
  });

  test('AudioButton shows the pause face while playing', async () => {
    vi.resetModules();
    const player = {
      src: '', paused: true,
      play: vi.fn(async () => { player.paused = false; }),
      pause: vi.fn(() => { player.paused = true; }),
      addEventListener: vi.fn(),
    };
    vi.stubGlobal('Audio', function () { return player; });
    URL.createObjectURL = vi.fn(() => 'blob:pause');
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, json: async () => ({ ok: true, audio: 'aGVsbG8=', mimeType: 'audio/mpeg' }),
    })));
    const { default: AudioButton } = await import('../src/components/AudioButton.vue');
    const w = mount(AudioButton, { props: { text: '你好' } });
    await w.find('button').trigger('click');
    await flushPromises();
    expect(w.find('path').attributes('d')).toContain('M6 5h4v14');
    w.unmount();
  });
});
