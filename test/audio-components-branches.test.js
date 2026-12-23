import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import AudioButton from '../src/components/AudioButton.vue';
import ClozeInputQ from '../src/components/questions/ClozeInputQ.vue';
import OrderQ from '../src/components/questions/OrderQ.vue';
import StudyRecord from '../src/components/StudyRecord.vue';

describe('audio module branches', () => {
  let player;
  let endedHandler;

  beforeEach(() => {
    vi.resetModules();
    player = {
      src: '',
      addEventListener: vi.fn((ev, fn) => { if (ev === 'ended') endedHandler = fn; }),
      pause: vi.fn(),
      play: vi.fn(async () => {}),
    };
    vi.stubGlobal('Audio', class { constructor() { return player; } });
    URL.createObjectURL = vi.fn(() => 'blob:dummy');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('fallback speech with and without a zh voice; utterance end clears', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ ok: false }) })));
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(), speak, getVoices: () => [{ lang: 'en-US' }, { lang: null }],
    });
    let utterance;
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      constructor(text) { this.text = text; utterance = this; }
    });
    const audio = await import('../src/lib/audio.js');
    await audio.speakChinese('你好');
    expect(speak).toHaveBeenCalled();
    expect(utterance.voice).toBeUndefined();
    utterance.onend();
    expect(audio.playingText()).toBeNull();

    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(), speak, getVoices: () => [{ lang: 'zh-TW' }],
    });
    await audio.speakChinese('谢谢');
    expect(utterance.voice).toEqual({ lang: 'zh-TW' });
    utterance.onerror();
    expect(audio.playingText()).toBeNull();
  });

  test('fallback without speechSynthesis clears; empty text is a no-op', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const audio = await import('../src/lib/audio.js');
    await audio.speakChinese('');
    await audio.speakChinese('你好');
    expect(audio.playingText()).toBeNull();
    audio.stopAudio();
  });

  test('toggle same text stops; ended event clears only while playing; stale fetch ignored', async () => {
    let resolveFetch;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; })));
    const audio = await import('../src/lib/audio.js');
    const first = audio.speakChinese('你好');
    expect(audio.audioState()).toBe('loading');
    await audio.speakChinese('你好'); // toggle off
    expect(audio.playingText()).toBeNull();
    resolveFetch({ json: async () => ({ ok: true, audio: btoa('x') }) });
    await first;
    expect(player.play).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true, audio: btoa('x'), mimeType: 'audio/mpeg' }),
    })));
    await audio.speakChinese('谢谢');
    expect(audio.audioState()).toBe('playing');
    endedHandler();
    expect(audio.playingText()).toBeNull();
    endedHandler();
    expect(audio.decodeBase64ToBlob(null).type).toBe('audio/mpeg');
    expect(audio.decodeBase64ToBlob(btoa('x'), '').size).toBe(1);
  });

  test('play() rejection falls back to speech', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true, audio: btoa('x') }),
    })));
    player.play = vi.fn(async () => { throw new Error('blocked'); });
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak, getVoices: () => [] });
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(t) { this.text = t; } });
    const audio = await import('../src/lib/audio.js');
    await audio.speakChinese('你好');
    expect(speak).toHaveBeenCalled();
  });
});

describe('small component branches', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('AudioButton faces and unmount', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const w = mount(AudioButton, { props: { text: '你好' } });
    await w.find('button').trigger('click');
    await flushPromises();
    expect(w.find('.audio-dots').exists()).toBe(true);
    expect(w.find('button').attributes('aria-label')).toBe('読み込み中');
    w.unmount();
    const empty = mount(AudioButton, { props: { text: '' } });
    expect(empty.find('button').exists()).toBe(false);
  });

  test('ClozeInputQ judge guard and verdicts', async () => {
    const q = { text: '我去＿＿。', answer: '学校', card: { ja: '学校へ行く', zh: '我去学校。', pinyin: 'wo qu xuexiao' } };
    const w = mount(ClozeInputQ, { props: { q } });
    await w.find('input').trigger('keyup.enter');
    expect(w.text()).not.toContain('正解');
    await w.find('input').setValue('医院');
    await w.find('input').trigger('keyup.enter');
    expect(w.text()).toContain('不正解');
    const next = w.findAll('button').find((b) => b.text() === '次へ');
    await next.trigger('click');
    expect(w.emitted('done')).toEqual([[false]]);
  });

  test('OrderQ remove, guards after judging', async () => {
    const q = {
      pieces: ['我', '去', '学校'], answerChunks: ['我', '去', '学校'], suffix: '。',
      card: { ja: '学校へ行く', zh: '我去学校。', pinyin: 'wo qu xuexiao' },
    };
    const w = mount(OrderQ, { props: { q } });
    const pool = () => w.findAll('.pool .chunk');
    await pool()[0].trigger('click');
    await w.find('.built .chunk').trigger('click'); // remove
    expect(w.text()).toContain('ここに文が組み上がります');
    for (let i = 0; i < 3; i += 1) await pool()[0].trigger('click');
    const judge = w.findAll('button').find((b) => b.text().includes('判定') || b.text().includes('答え'));
    await judge.trigger('click');
    expect(w.text()).toContain('正解');
    // Placed chunks no longer respond after judging.
    await w.find('.built .chunk').trigger('click');
    expect(w.findAll('.built .chunk')).toHaveLength(3);
  });

  test('StudyRecord share copy success/failure and month navigation', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const w = mount(StudyRecord, {
      props: { studyLog: [], todaySeconds: 600, streakDays: 2, doneDates: [] },
    });
    const copy = w.findAll('button').find((b) => b.text().includes('文をコピー'));
    await copy.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('コピーしました');
    vi.advanceTimersByTime(2000);
    await flushPromises();
    writeText.mockRejectedValueOnce(new Error('denied'));
    await copy.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('コピーできませんでした');
    const nav = w.findAll('.cal-nav');
    await nav[0].trigger('click');
    await nav[1].trigger('click');
    vi.useRealTimers();
  });
});
