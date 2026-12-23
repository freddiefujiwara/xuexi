import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import App from '../src/App.vue';
import { encodeTransfer } from '../src/lib/study.js';
import { todayStr } from '../src/lib/progress.js';

vi.mock('../src/config.js', () => ({ API_URL: 'https://example.com/exec' }));

const card = (i) => ({
  id: `c${i}`, lesson: '2026-01-10', ja: `日本語${i}`, zh: `中文${i}`,
  pinyin: `zhongwen${i}`, target: '中文', chunks: '中|文|句子', pillar: '文法',
});

describe('App branches', () => {
  let wrapper;
  const mountAt = async (path) => {
    window.history.replaceState(null, '', path);
    wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    return wrapper;
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const text = String(url);
      if (text.includes('type=cards')) {
        return { ok: true, json: async () => ({ cards: [card(1), card(2)] }) };
      }
      if (text.includes('type=drills')) {
        return { ok: true, json: async () => ({ drills: [] }) };
      }
      if (text.includes('type=words')) {
        return { ok: true, json: async () => ({ words: [] }) };
      }
      return { ok: true, text: async () => '<html></html>', json: async () => ({}) };
    }));
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete document.modelContext;
  });

  test('cards tab loads, counts study time, commits on hide/pagehide', async () => {
    vi.useFakeTimers();
    await mountAt('/xuexi/');
    expect(wrapper.text()).toContain('レッスンの復習');
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new KeyboardEvent('keydown'));
    window.dispatchEvent(new Event('touchstart'));
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(wrapper.text()).toContain('今日の勉強 1 分');

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(3000);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    wrapper.unmount();
    wrapper = null;
  });

  test('idle and unfocused time is not counted; record tab does not count', async () => {
    vi.useFakeTimers();
    await mountAt('/xuexi/record/');
    expect(wrapper.text()).toContain('学習の記録');
    vi.advanceTimersByTime(5000);
    await flushPromises();
    expect(wrapper.text()).toContain('今日の勉強 0 分');
  });

  test('fetch failure shows the error panel', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await mountAt('/xuexi/');
    expect(wrapper.text()).toContain('データを読み込めませんでした（offline）');
  });

  test('oral tab finishes and marks today done', async () => {
    await mountAt('/xuexi/oral/');
    expect(wrapper.text()).toContain('口述試験の練習');
    for (let i = 0; i < 14; i += 1) {
      const next = wrapper.findAll('button').find((b) => b.text() === '次へ');
      // eslint-disable-next-line no-await-in-loop
      await next.trigger('click');
    }
    const finish = wrapper.findAll('button').find((b) => b.text() === '終わる');
    await finish.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('今日の分は実施済みです');
  });

  test('record tab clear records with confirm accepted and declined', async () => {
    localStorage.setItem('xuexi:study-log', JSON.stringify({ [todayStr()]: 600 }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await mountAt('/xuexi/record/');
    const clear = () => wrapper.findAll('button').find((b) => b.text().includes('学習記録を削除する'));
    await clear().trigger('click');
    expect(wrapper.text()).not.toContain('学習記録を削除しました');
    confirmSpy.mockReturnValue(true);
    await clear().trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('学習記録を削除しました');
    confirmSpy.mockRestore();
  });

  test('transfer link import: accepted, declined, and unreadable', async () => {
    const encoded = encodeTransfer({ '2026-01-01': 600 }, ['2026-01-01']);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await mountAt(`/xuexi/record/#import=${encoded}`);
    expect(wrapper.text()).toContain('引き継ぎデータを取り込みました');
    expect(window.location.hash).toBe('');
    wrapper.unmount();

    confirmSpy.mockReturnValue(false);
    await mountAt(`/xuexi/record/#import=${encoded}`);
    expect(wrapper.text()).not.toContain('引き継ぎデータを取り込みました');
    wrapper.unmount();

    await mountAt('/xuexi/record/#import=zzzz');
    expect(wrapper.text()).toContain('引き継ぎリンクを読み取れませんでした');
    confirmSpy.mockRestore();
  });

  test('update bar appears when a new version is deployed and reloads', async () => {
    const script = document.createElement('script');
    script.src = 'https://example.com/xuexi/assets/main-abc123.js';
    document.head.appendChild(script);
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const text = String(url);
      if (text.includes('type=')) {
        return { ok: true, json: async () => ({ cards: [card(1)] }) };
      }
      return {
        ok: true,
        text: async () => '<script src="/xuexi/assets/main-def456.js"></script>',
        json: async () => ({}),
      };
    }));
    await mountAt('/xuexi/');
    await flushPromises();
    expect(wrapper.text()).toContain('新しい版があります');
    const replace = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, pathname: '/xuexi/', hash: '', replace },
    });
    try {
      const update = wrapper.findAll('button').find((b) => b.text() === '更新');
      await update.trigger('click');
      expect(replace).toHaveBeenCalledWith(expect.stringContaining('/xuexi/?v='));
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
      script.remove();
    }
  });

  test('webmcp tools read loaded sections and fetch missing ones', async () => {
    const registered = [];
    document.modelContext = { registerTool: (tool) => { registered.push(tool); } };
    await mountAt('/xuexi/');
    const byName = Object.fromEntries(registered.map((t) => [t.name, t]));
    expect((await byName.list_review_cards.execute({})).total_matches).toBe(2);
    expect((await byName.list_vocab_words.execute({})).total_matches).toBe(0);
    expect((await byName.get_study_record.execute({})).today).toBe(todayStr());
    wrapper.unmount();
    wrapper = null;
  });
});
