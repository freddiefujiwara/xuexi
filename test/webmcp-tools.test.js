import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { createApp, nextTick } from 'vue';
import { buildXuexiTools } from '../src/lib/webmcpTools.js';
import { pool } from './fixtures.js';

const drills = [
  { id: 'd1', qword: '什么', question: '你喜欢吃什么？', q_pinyin: 'Nǐ xǐhuan chī shénme?', answer: '我喜欢吃饺子。', a_pinyin: 'Wǒ xǐhuan chī jiǎozi.' },
  { id: 'd2', qword: '哪儿', question: '你去哪儿？', q_pinyin: 'Nǐ qù nǎr?', answer: '我去学校。', a_pinyin: 'Wǒ qù xuéxiào.' },
];
const words = [
  { id: 'w1', zh: '你好', pinyin: 'nǐ hǎo', ja: 'こんにちは', level: 1 },
  { id: 'w2', zh: '学校', pinyin: 'xuéxiào', ja: '学校', level: 1 },
  { id: 'w3', zh: '经验', pinyin: 'jīngyàn', ja: '経験', level: 3 },
];
const sections = { cards: pool, drills, words };

function tools({ getSection = async (s) => sections[s], getStudy = () => ({ log: {}, doneDates: [] }), today } = {}) {
  const list = buildXuexiTools({ getSection, getStudy, today });
  return Object.fromEntries(list.map((t) => [t.name, t]));
}

describe('xuexi WebMCP tools', () => {
  test('4つの読み取り専用ツールを持つ', () => {
    const list = buildXuexiTools({ getSection: async () => [], getStudy: () => ({}) });
    expect(list.map((t) => t.name)).toEqual(['list_review_cards', 'list_drill_questions', 'list_vocab_words', 'get_study_record']);
    for (const t of list) {
      expect(t.annotations.readOnlyHint).toBe(true);
      expect(t.inputSchema.type).toBe('object');
    }
  });

  test('list_review_cards は新しいレッスン順で、レッスンとキーワードで絞れる', async () => {
    const t = tools();
    const all = await t.list_review_cards.execute({});
    expect(all.lessons).toEqual(['2026-10-31', '2026-10-24', '2026-10-17']);
    expect(all.total_matches).toBe(5);
    expect(all.cards[0].lesson).toBe('2026-10-31');
    expect(all.cards[0]).toMatchObject({ id: 'c1', zh: '他走得很快。', grammar_point: '得の補語', target: '得很快' });
    const one = await t.list_review_cards.execute({ lesson: '2026-10-24' });
    expect(one.cards.map((c) => c.id)).toEqual(['c3', 'c4']);
    const q = await t.list_review_cards.execute({ query: '有点儿' });
    expect(q.cards.map((c) => c.id)).toEqual(['c5']);
    expect((await t.list_review_cards.execute({ limit: 2 })).cards).toHaveLength(2);
    expect((await t.list_review_cards.execute({ limit: -5 })).cards).toHaveLength(1);
    expect((await t.list_review_cards.execute()).total_matches).toBe(5);
  });

  test('limit は既定 20・上限 100', async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ id: `x${i}`, zh: '好', lesson: '2026-01-01' }));
    const t = tools({ getSection: async () => many });
    expect((await t.list_review_cards.execute({})).cards).toHaveLength(20);
    expect((await t.list_review_cards.execute({ limit: 999 })).cards).toHaveLength(100);
  });

  test('list_drill_questions は疑問詞で絞れる', async () => {
    const t = tools();
    const all = await t.list_drill_questions.execute({});
    expect(all.qwords).toEqual(['什么', '哪儿']);
    expect(all.items[0]).toEqual({ qword: '什么', question: '你喜欢吃什么？', question_pinyin: 'Nǐ xǐhuan chī shénme?', answer: '我喜欢吃饺子。', answer_pinyin: 'Wǒ xǐhuan chī jiǎozi.' });
    expect((await t.list_drill_questions.execute({ qword: '哪儿' })).items.map((d) => d.question)).toEqual(['你去哪儿？']);
    expect((await t.list_drill_questions.execute({ query: '学校' })).total_matches).toBe(1);
  });

  test('list_vocab_words はレベルとキーワードで絞れる', async () => {
    const t = tools();
    expect((await t.list_vocab_words.execute({})).total_matches).toBe(3);
    expect((await t.list_vocab_words.execute({ level: 3 })).words).toEqual([{ zh: '经验', pinyin: 'jīngyàn', ja: '経験', level: 3 }]);
    expect((await t.list_vocab_words.execute({ query: 'XUE' })).words.map((w) => w.zh)).toEqual(['学校']);
  });

  test('教材を読めないときは投げずに error を返し、壊れた行は無視する', async () => {
    const t = tools({ getSection: async () => { throw new Error('HTTP 500'); } });
    expect(await t.list_review_cards.execute({})).toEqual({ error: 'Could not load cards: HTTP 500' });
    expect((await t.list_drill_questions.execute({})).error).toMatch(/drills/);
    expect((await t.list_vocab_words.execute({})).error).toMatch(/words/);
    const broken = tools({ getSection: async () => [null, 1, { id: 'w', zh: '好', level: 'x' }] });
    expect((await broken.list_vocab_words.execute({})).words).toEqual([{ zh: '好', pinyin: '', ja: '', level: null }]);
    expect((await tools({ getSection: async () => null }).list_review_cards.execute({})).total_matches).toBe(0);
  });

  test('get_study_record は実施状況・連続日数・日ごとの分数を返す', async () => {
    const t = tools({
      today: () => '2026-12-19',
      getStudy: () => ({
        log: { '2026-12-19': 600, '2026-12-18': 1200, '2026-12-10': 300 },
        doneDates: ['2026-12-18', '2026-12-19'],
      }),
    });
    const out = await t.get_study_record.execute({ days: 3 });
    expect(out).toEqual({
      today: '2026-12-19',
      review_done_today: true,
      review_streak_days: 2,
      study_streak_days: 2,
      total_minutes: 35,
      recent_days: [
        { date: '2026-12-19', minutes: 10, review_done: true },
        { date: '2026-12-18', minutes: 20, review_done: true },
        { date: '2026-12-17', minutes: 0, review_done: false },
      ],
    });
    expect((await t.get_study_record.execute({})).recent_days).toHaveLength(14);
    expect((await t.get_study_record.execute({ days: 500 })).recent_days).toHaveLength(90);
  });

  test('get_study_record は記録が空・読めないときも投げない', async () => {
    const empty = await tools({ getStudy: () => null }).get_study_record.execute();
    expect(empty.total_minutes).toBe(0);
    expect(empty.review_done_today).toBe(false);
    const broken = await tools({ getStudy: () => { throw new Error('denied'); } }).get_study_record.execute({});
    expect(broken).toEqual({ error: 'Could not read the study record: denied' });
  });
});

describe('App への組み込み', () => {
  let app = null;
  let registered = [];
  beforeEach(() => {
    registered = [];
    localStorage.clear();
    document.modelContext = { registerTool(tool, options) { registered.push({ tool, options }); } };
  });
  afterEach(() => {
    if (app) app.unmount();
    app = null;
    delete document.modelContext;
    vi.doUnmock('../src/lib/versionCheck.js');
  });

  test('起動時に4つのツールを登録し、アンマウントで解除する', async () => {
    vi.resetModules();
    vi.doMock('../src/lib/versionCheck.js', () => ({ detectNewVersion: async () => false, buildReloadUrl: () => '/' }));
    const { default: App } = await import('../src/App.vue');
    const el = document.createElement('div');
    document.body.appendChild(el);
    app = createApp(App);
    app.mount(el);
    await nextTick();
    expect(registered.map((r) => r.tool.name)).toEqual(['list_review_cards', 'list_drill_questions', 'list_vocab_words', 'get_study_record']);
    const record = await registered[3].tool.execute({ days: 1 });
    expect(record.review_done_today).toBe(false);
    // API の URL が未設定のテスト環境では、教材は投げずに error を返す。
    expect((await registered[0].tool.execute({})).error).toMatch(/not configured/);
    const signal = registered[0].options.signal;
    app.unmount();
    app = null;
    expect(signal.aborted).toBe(true);
  });
});
