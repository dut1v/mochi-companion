import { describe, expect, it } from 'vitest';
import { EMOTIONS } from '../../../shared/types';
import { EMOTION_EXPRESSIONS, blendExpressions, disableMouthOverrides } from './expressions';

describe('disableMouthOverrides', () => {
  it('sets overrideMouth to none', () => {
    const exprs: Record<string, { overrideMouth: string }> = {
      happy: { overrideMouth: 'blend' },
      sad: { overrideMouth: 'blend' },
      aa: { overrideMouth: 'blend' }
    };
    disableMouthOverrides({ getExpression: (n) => exprs[n] ?? null }, ['happy', 'sad', 'missing']);
    expect(exprs.happy.overrideMouth).toBe('none');
    expect(exprs.sad.overrideMouth).toBe('none');
    expect(exprs.aa.overrideMouth).toBe('blend');
  });
});

describe('expressions', () => {
  it('has an entry for every emotion', () => {
    for (const e of EMOTIONS) expect(EMOTION_EXPRESSIONS[e]).toBeDefined();
  });
  it('reaches the target with a large dt', () =>
    expect(blendExpressions({}, { happy: 1 }, 10)).toEqual({ happy: 1 }));
  it('does nothing with dt=0', () =>
    expect(blendExpressions({ happy: 0.5 }, { happy: 1 }, 0)).toEqual({ happy: 0.5 }));
  it('decays keys missing from the target', () =>
    expect(blendExpressions({ angry: 0.7 }, {}, 0.1, 5).angry).toBeCloseTo(0.35, 5));
  it('drops tiny values', () => expect(blendExpressions({ angry: 0.0005 }, {}, 0.1)).toEqual({}));
});
