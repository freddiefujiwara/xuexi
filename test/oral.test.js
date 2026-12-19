import { describe, expect, it } from 'vitest';
import { ORAL_SETS, oralQuestions } from '../src/lib/oral.js';
import { tabFromPath, tabHrefs } from '../src/lib/nav.js';

describe('oral practice', () => {
  it('has 15 questions in exam format per set', () => {
    for (const set of ORAL_SETS) {
      const q = oralQuestions(set);
      expect(q).toHaveLength(15);
      expect(q.filter((x) => x.kind === 'repeat')).toHaveLength(8);
      expect(q.filter((x) => x.kind === 'picture')).toHaveLength(5);
      expect(q.filter((x) => x.kind === 'question')).toHaveLength(2);
    }
  });
  it('routes /oral/', () => {
    expect(tabFromPath('/xuexi/oral/')).toBe('oral');
    expect(tabHrefs('/xuexi/oral/').oral).toBe('/xuexi/oral/');
  });
});
