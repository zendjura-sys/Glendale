import { expect, it } from 'vitest';
import { splitTopics } from '../src/renderer/src/lib/topics';

it('хештеги в тексті: кирилиця, розділові знаки й надто довгі', () => {
    expect(splitTopics('Іду на #РП, хто зі мною? #rp-ua')).toEqual([{ text: 'Іду на ' }, { text: '#РП', tag: 'рп' }, { text: ', хто зі мною? ' }, { text: '#rp-ua', tag: 'rp-ua' }]);
    expect(splitTopics('без тегів # і #a')).toEqual([{ text: 'без тегів # і #a' }]);
    expect(splitTopics(`#${'д'.repeat(41)}`)).toHaveLength(1);
});
