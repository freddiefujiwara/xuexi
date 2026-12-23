import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clearDone, mergeDone } from '../src/lib/progress.js';
import { trackPageView } from '../src/lib/analytics.js';
import { selectDailyCards } from '../src/lib/select.js';
import { filterByLevel, judgeWord, normalizeAnswer } from '../src/lib/vocab.js';
import {
  answersMatch, buildSession, canCloze, canOrder, makeCloze, makeOrder, mutateZh, splitChunks,
} from '../src/lib/exercises.js';
import {
  addStudySeconds, buildCalendar, buildShareText, decodeTransfer, encodeTransfer,
  loadStudyLog, logByDate, mergeTransferLog, monthSummary, saveStudyLog, studyLevel,
  studyLogEntries,
} from '../src/lib/study.js';
import { buildXuexiTools } from '../src/lib/webmcpTools.js';
import { currentEntryScriptName, detectNewVersion } from '../src/lib/versionCheck.js';
import { buildShareCanvas } from '../src/lib/shareImage.js';
import { sectionForTab } from '../src/lib/data.js';

const fakeStorage = (initial = {}) => {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
    map: m,
  };
};

describe('progress branches', () => {
  test('mergeDone merges, dedupes, tolerates null; clearDone removes', () => {
    const s = fakeStorage({ 'xuexi:done': JSON.stringify(['2026-01-02']) });
    expect(mergeDone(['2026-01-01', '2026-01-02'], s)).toEqual(['2026-01-01', '2026-01-02']);
    expect(mergeDone(null, s)).toEqual(['2026-01-01', '2026-01-02']);
    expect(mergeDone()).toBeDefined();
    clearDone(s);
    expect(s.map.has('xuexi:done')).toBe(false);
    clearDone();
  });
});

describe('analytics branches', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('trackPageView without gtag is quiet; with gtag sends', () => {
    trackPageView('cards');
    const gtag = vi.fn();
    vi.stubGlobal('gtag', gtag);
    window.gtag = gtag;
    trackPageView('drill');
    expect(gtag).toHaveBeenCalledWith('event', 'page_view', expect.objectContaining({ tab: 'drill' }));
    delete window.gtag;
  });
});

describe('select/vocab branches', () => {
  test('selectDailyCards with only broken entries', () => {
    expect(selectDailyCards([null, 42, 'x'])).toEqual([]);
    expect(selectDailyCards(null)).toEqual([]);
  });
  test('normalizeAnswer survives unstringifiable values', () => {
    expect(normalizeAnswer({ toString: 42 })).toBe('');
    expect(normalizeAnswer(null)).toBe('');
  });
  test('judgeWord same-ja synonym and null entries; filterByLevel non-array', () => {
    const word = { id: 'a', ja: '猫', zh: '猫', pinyin: 'mao' };
    const syn = { id: 'b', ja: '猫', zh: '小猫', pinyin: 'xiaomao' };
    expect(judgeWord('小猫', word, [null, syn])).toBe(true);
    expect(judgeWord('犬', word, [syn])).toBe(false);
    expect(filterByLevel(null, 1)).toEqual([]);
    expect(filterByLevel([null, { level: 1 }], 1)).toHaveLength(1);
  });
});

describe('exercises branches', () => {
  test('null cards and missing fields', () => {
    expect(splitChunks(null)).toEqual([]);
    expect(canOrder(null)).toBe(false);
    expect(canOrder({ chunks: 'a|b|c', zh: 'abc' })).toBe(true);
    expect(canCloze(null)).toBe(false);
    expect(answersMatch('', 'x')).toBe(false);
    expect(makeCloze({ zh: 'abc', target: 'z' }, [])).toMatchObject({ type: 'card' });
    expect(makeCloze({ zh: 'abc', target: 'b' }, [], Math.random, 'choice'))
      .toMatchObject({ type: 'cloze-input' });
  });
  test('mutateZh variants and makeOrder identity shuffle', () => {
    const card = { id: 'a', zh: '我三点去学校。', target: '学校', chunks: '我|三点|去学校。' };
    const pool = [card, { id: 'b', target: '医院' }, null, { id: 'c' }];
    const out = mutateZh(card, pool, () => 0);
    expect(out.length).toBeGreaterThan(0);
    expect(mutateZh({ id: 'x', zh: '你好' }, [], () => 0)).toBeDefined();
    const order = makeOrder(card, () => 0.999);
    expect(order.suffix).toBe('。');
    const identity = makeOrder({ chunks: 'a|b|c', zh: 'abc' }, () => 0.5);
    expect(identity.pieces.join('')).not.toBe('abc');
  });
  test('buildSession fallbacks for unusable cards', () => {
    const plain = { id: 'p', ja: 'あ', zh: '啊' };
    const session = buildSession([plain, plain, plain, plain], [plain], () => 0);
    expect(session).toHaveLength(4);
    expect(buildSession(null, null)).toEqual([]);
    const clozeCard = { id: 'c', ja: 'あ', zh: '我去学校', target: '学校' };
    expect(buildSession([clozeCard], [clozeCard], () => 0)[0].type).toBeDefined();
  });
});

describe('study branches', () => {
  test('logByDate / calendar / summary / share text edges', () => {
    expect(logByDate(null)).toEqual({});
    expect(logByDate([{ date: '2026-01-01', seconds: 60 }, null, { seconds: 5 }]))
      .toMatchObject({ '2026-01-01': 60 });
    expect(studyLevel(0)).toBe(0);
    expect(buildCalendar(2026, 2, null).length % 7).toBe(0);
    expect(monthSummary(2026, 1, null)).toEqual({ seconds: 0, days: 0 });
    expect(monthSummary(2026, 1, { '2026-01-02': 60, '2026-02-01': 60, '2026-01-03': 0 }))
      .toEqual({ seconds: 60, days: 1 });
    expect(buildShareText({ seconds: 0, streakDays: 0 })).not.toContain('連続');
  });
  test('storage load/save/add edges', () => {
    const s = fakeStorage({ 'xuexi:study-log': JSON.stringify({ '2026-01-01': 'x', '2026-01-02': 30 }) });
    expect(loadStudyLog(s)).toEqual({ '2026-01-02': 30 });
    expect(loadStudyLog(fakeStorage({ 'xuexi:study-log': '42' }))).toEqual({});
    expect(addStudySeconds(0, s, '2026-01-02')).toEqual({ '2026-01-02': 30 });
    expect(addStudySeconds(30, s, '2026-01-03')['2026-01-03']).toBe(30);
    expect(saveStudyLog(null, s)).toBeNull();
    expect(studyLogEntries(null)).toEqual([]);
    expect(studyLogEntries({ '2026-01-02': 1, '2026-01-01': 2 })[0].date).toBe('2026-01-01');
  });
  test('transfer encode/decode edges', () => {
    const encoded = encodeTransfer({ '2026-01-02': 60, '2026-01-01': 0 }, ['2026-01-02', 20260101]);
    const decoded = decodeTransfer(encoded);
    expect(decoded.log).toEqual({ '2026-01-02': 60 });
    expect(decoded.done).toContain('2026-01-02');
    expect(encodeTransfer(null, null)).toBeDefined();
    expect(decodeTransfer('')).toBeNull();
    const bad = (raw) => btoa(raw).replaceAll('=', '');
    expect(decodeTransfer(bad('v2||'))).toBeNull();
    expect(decodeTransfer(bad('v1|20260101.999999|'))).toBeNull();
    expect(decodeTransfer(bad('v1|abcdefgh.60|'))).toBeNull();
    expect(decodeTransfer(bad('v1||abcdefgh'))).toBeNull();
    expect(decodeTransfer(bad('v1||'))).toEqual({ log: {}, done: [] });
    expect(mergeTransferLog(null, null)).toEqual({});
    expect(mergeTransferLog({ a: 10 }, { a: 5, b: 'x' })).toEqual({ a: 10, b: 0 });
  });
});

describe('webmcpTools branches', () => {
  test('non-string fields, load errors, study errors', async () => {
    const tools = buildXuexiTools({
      getSection: async (section) => {
        if (section === 'drills') throw 'boom';
        return [{ id: 1, lesson: 20260101, zh: null, ja: 'あ' }, null];
      },
      getStudy: () => { throw 'nope'; },
      today: () => '2026-01-10',
    });
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    const cards = await byName.list_review_cards.execute({});
    expect(cards.total_matches).toBe(1);
    expect((await byName.list_review_cards.execute({ lesson: '20260101' })).total_matches).toBe(1);
    const study = await byName.get_study_record.execute({});
    expect(study.error).toContain('nope');
    const names = Object.keys(byName);
    for (const name of names) {
      if (name !== 'list_review_cards' && name !== 'get_study_record') {
        // eslint-disable-next-line no-await-in-loop
        await byName[name].execute({});
      }
    }
  });
  test('study record with odd log values', async () => {
    const tools = buildXuexiTools({
      getSection: async () => 'not-array',
      getStudy: () => ({ log: { '2026-01-10': 'x' }, doneDates: 'no' }),
      today: () => '2026-01-10',
    });
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect((await byName.get_study_record.execute({ days: 2 })).recent_days).toHaveLength(2);
    expect((await byName.list_review_cards.execute({})).total_matches).toBe(0);
  });
});

describe('versionCheck/shareImage/data branches', () => {
  test('entry script lookup edges', async () => {
    expect(currentEntryScriptName(null)).toBeNull();
    expect(currentEntryScriptName({ querySelectorAll: () => [{ src: '' }, {}] })).toBeNull();
    expect(await detectNewVersion({ doc: null, fetchImpl: async () => { throw new Error('x'); } }))
      .toBe(false);
    expect(sectionForTab('unknown')).toBeNull();
  });
  test('buildShareCanvas waits for fonts and survives font failure', async () => {
    const ctx = new Proxy({}, {
      get: (t, p) => (p in t ? t[p] : () => {}),
      set: () => true,
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.reject(new Error('font')) },
    });
    const canvas = await buildShareCanvas({
      year: 2026, month: 1, byDate: {}, todaySeconds: 0, streakDays: 0, dark: false, today: '2026-01-01',
    });
    expect(canvas.width).toBe(1080);
    delete document.fonts;
    vi.restoreAllMocks();
  });
});
