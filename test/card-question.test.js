import { mount } from '@vue/test-utils';
import { describe, expect, test } from 'vitest';
import CardQ from '../src/components/questions/CardQ.vue';

const card = { zh: '我喝茶。', pinyin: 'Wǒ hē chá.', ja: '私はお茶を飲みます。' };

describe('CardQ self-check card', () => {
  test('hides pinyin and translation until revealed', async () => {
    const w = mount(CardQ, { props: { q: { card } }, global: { stubs: { AudioButton: true } } });
    expect(w.get('p.zh').text()).toBe(card.zh);
    expect(w.find('.answer').exists()).toBe(false);
    await w.get('button.primary').trigger('click');
    expect(w.get('.pinyin').text()).toBe(card.pinyin);
    expect(w.get('.answer').text()).toContain(card.ja);
    w.unmount();
  });

  test.each([['言えた', true], ['まだ', false]])('%s emits done(%s)', async (label, ok) => {
    const w = mount(CardQ, { props: { q: { card } }, global: { stubs: { AudioButton: true } } });
    await w.get('button.primary').trigger('click');
    await w.findAll('button').find((b) => b.text() === label).trigger('click');
    expect(w.emitted('done')).toEqual([[ok]]);
    w.unmount();
  });
});
