import { expect, it } from 'vitest';
import { castOf } from '../tools/actions/cast';

const MODELS = ['claude_chibi.vrm', 'claude_chibi_3ht.vrm', 'gemini_chibi.vrm', 'gemini_chibi_3ht.vrm', 'gpt_chibi.vrm', 'gpt_chibi_3ht.vrm'];

it.each([
  ['claude_chibi.vrm', ['claude_chibi.vrm', 'gemini_chibi.vrm', 'gpt_chibi.vrm']],
  ['claude_chibi_3ht.vrm', ['claude_chibi_3ht.vrm', 'gemini_chibi_3ht.vrm', 'gpt_chibi_3ht.vrm']],
  ['gpt_chibi_3ht.vrm', ['gpt_chibi_3ht.vrm', 'claude_chibi_3ht.vrm', 'gemini_chibi_3ht.vrm']],
])('選 %s 時，前三個是不同的角色，頭身和選的一樣', (chosen, expected) => {
  expect(castOf(MODELS, chosen).slice(0, 3)).toEqual(expected);
});

it('角色沒有同樣頭身的模型時，用另一種頭身，不會改成重複的角色', () => {
  const models = ['claude_chibi.vrm', 'claude_chibi_3ht.vrm', 'gemini_chibi.vrm', 'gpt_chibi_3ht.vrm'];
  expect(castOf(models, 'claude_chibi_3ht.vrm').slice(0, 3)).toEqual(['claude_chibi_3ht.vrm', 'gpt_chibi_3ht.vrm', 'gemini_chibi.vrm']);
});

it('角色不夠時才用同一個角色的另一種頭身，每個檔案只出現一次', () => {
  expect(castOf(['claude_chibi.vrm', 'claude_chibi_3ht.vrm', 'gpt_chibi.vrm'], 'claude_chibi.vrm')).toEqual(['claude_chibi.vrm', 'gpt_chibi.vrm', 'claude_chibi_3ht.vrm']);
  expect(castOf(['claude_chibi.vrm'], 'claude_chibi.vrm')).toEqual(['claude_chibi.vrm']);
});
