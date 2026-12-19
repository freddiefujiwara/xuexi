// WebMCP で AI エージェントに渡すツール (読み取り専用)。
// 教材は画面と同じ fetchSection (GET・30分キャッシュ) で読み、学習記録は
// 端末ローカルの記録を読むだけ。判定 API の呼び出しや記録の書き込みはしない。
import { streak, todayStr } from './progress.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function clampInt(value, def, min, max) {
  const n = Number.isFinite(value) ? Math.floor(value) : def;
  return Math.min(max, Math.max(min, n));
}

function text(v) {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

// 比較用に小文字化し、ピンインの声調記号を落とす (xue で xué に当たるように)。
function fold(s) {
  return text(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function matches(row, fields, query) {
  if (typeof query !== 'string' || !query.trim()) return true;
  const q = fold(query.trim());
  return fields.some((f) => fold(row[f]).includes(q));
}

// getSection(section) が投げたら { error } にして返す。
async function loadRows(getSection, section) {
  try {
    const rows = await getSection(section);
    return { rows: (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === 'object') };
  } catch (e) {
    return { error: `Could not load ${section}: ${e && e.message ? e.message : e}` };
  }
}

// getSection: async (section: 'cards' | 'drills' | 'words') => rows
// getStudy: () => ({ log: { 'YYYY-MM-DD': seconds }, doneDates: ['YYYY-MM-DD'] })
export function buildXuexiTools({ getSection, getStudy, today = todayStr }) {
  return [
    {
      name: 'list_review_cards',
      description:
        'List Chinese example-sentence review cards from past lessons (Chinese, pinyin, Japanese, lesson date, grammar point). Newest lesson first.',
      inputSchema: {
        type: 'object',
        properties: {
          lesson: { type: 'string', description: 'Only cards from this lesson date (YYYY-MM-DD). See "lessons" in the result.' },
          query: { type: 'string', description: 'Text to find in the Chinese, pinyin (tone marks optional), Japanese or grammar point.' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT, description: 'How many cards to return.' },
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const loaded = await loadRows(getSection, 'cards');
        if (loaded.error) return loaded;
        const lessons = [...new Set(loaded.rows.map((c) => text(c.lesson)).filter(Boolean))].sort().reverse();
        const list = loaded.rows
          .filter((c) => !input.lesson || text(c.lesson) === input.lesson)
          .filter((c) => matches(c, ['zh', 'pinyin', 'ja', 'pillar', 'target'], input.query))
          .sort((a, b) => (text(a.lesson) < text(b.lesson) ? 1 : text(a.lesson) > text(b.lesson) ? -1 : 0));
        const limit = clampInt(input.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
        return {
          lessons,
          total_matches: list.length,
          cards: list.slice(0, limit).map((c) => ({
            id: text(c.id),
            zh: text(c.zh),
            pinyin: text(c.pinyin),
            ja: text(c.ja),
            lesson: text(c.lesson),
            grammar_point: text(c.pillar),
            target: text(c.target),
          })),
        };
      },
    },
    {
      name: 'list_drill_questions',
      description:
        'List question-word drill items: a Chinese question with a question word (qword) and a model answer, both with pinyin.',
      inputSchema: {
        type: 'object',
        properties: {
          qword: { type: 'string', description: 'Only questions using this question word, e.g. 什么 or 哪儿.' },
          query: { type: 'string', description: 'Text to find in the question or answer.' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT, description: 'How many items to return.' },
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const loaded = await loadRows(getSection, 'drills');
        if (loaded.error) return loaded;
        const qwords = [...new Set(loaded.rows.map((d) => text(d.qword)).filter(Boolean))];
        const list = loaded.rows
          .filter((d) => !input.qword || text(d.qword) === input.qword)
          .filter((d) => matches(d, ['question', 'q_pinyin', 'answer', 'a_pinyin'], input.query));
        const limit = clampInt(input.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
        return {
          qwords,
          total_matches: list.length,
          items: list.slice(0, limit).map((d) => ({
            qword: text(d.qword),
            question: text(d.question),
            question_pinyin: text(d.q_pinyin),
            answer: text(d.answer),
            answer_pinyin: text(d.a_pinyin),
          })),
        };
      },
    },
    {
      name: 'list_vocab_words',
      description: 'List vocabulary words (old HSK levels 1-3) with Chinese, pinyin and Japanese meaning.',
      inputSchema: {
        type: 'object',
        properties: {
          level: { type: 'integer', minimum: 1, maximum: 3, description: 'Only words of this HSK level.' },
          query: { type: 'string', description: 'Text to find in the Chinese, pinyin (tone marks optional) or Japanese.' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT, description: 'How many words to return.' },
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const loaded = await loadRows(getSection, 'words');
        if (loaded.error) return loaded;
        const list = loaded.rows
          .filter((w) => input.level == null || Number(w.level) === Number(input.level))
          .filter((w) => matches(w, ['zh', 'pinyin', 'ja'], input.query));
        const limit = clampInt(input.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
        return {
          total_matches: list.length,
          words: list.slice(0, limit).map((w) => ({
            zh: text(w.zh),
            pinyin: text(w.pinyin),
            ja: text(w.ja),
            level: Number(w.level) || null,
          })),
        };
      },
    },
    {
      name: 'get_study_record',
      description:
        "Get the user's study record kept on this device: whether today's review is done, streaks, and minutes studied per day.",
      inputSchema: {
        type: 'object',
        properties: {
          days: { type: 'integer', minimum: 1, maximum: 90, default: 14, description: 'How many recent days of study time to include.' },
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        let study;
        try {
          study = getStudy() || {};
        } catch (e) {
          return { error: `Could not read the study record: ${e && e.message ? e.message : e}` };
        }
        const log = study.log && typeof study.log === 'object' ? study.log : {};
        const doneDates = Array.isArray(study.doneDates) ? study.doneDates : [];
        const day = today();
        const days = clampInt(input.days, 14, 1, 90);
        const recent = [];
        const cursor = new Date(`${day}T00:00:00`);
        for (let i = 0; i < days; i++) {
          const d = todayStr(cursor);
          recent.push({ date: d, minutes: Math.round((Number(log[d]) || 0) / 60), review_done: doneDates.includes(d) });
          cursor.setDate(cursor.getDate() - 1);
        }
        const totalSeconds = Object.values(log).reduce((n, s) => n + (Number(s) || 0), 0);
        return {
          today: day,
          review_done_today: doneDates.includes(day),
          review_streak_days: streak(doneDates, day),
          study_streak_days: streak(Object.keys(log).filter((d) => Number(log[d]) > 0), day),
          total_minutes: Math.round(totalSeconds / 60),
          recent_days: recent,
        };
      },
    },
  ];
}
