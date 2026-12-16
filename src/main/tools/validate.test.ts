import { describe, expect, it } from 'vitest';
import { toJsonSchema, validateArgs, type ParamsSpec } from './validate';

const spec: ParamsSpec = {
  properties: {
    label: { type: 'string', description: 'A label', minLength: 1, maxLength: 5 },
    mode: { type: 'string', description: 'Mode', enum: ['quiet', 'loud'] },
    seconds: { type: 'integer', description: 'Seconds', minimum: 1, maximum: 1000 },
  },
  required: ['seconds'],
};

describe('toJsonSchema', () => {
  it('builds the JSON schema the model sees', () => {
    expect(toJsonSchema(spec)).toEqual({
      type: 'object',
      required: ['seconds'],
      properties: {
        label: { type: 'string', description: 'A label', minLength: 1, maxLength: 5 },
        mode: { type: 'string', description: 'Mode', enum: ['quiet', 'loud'] },
        seconds: { type: 'integer', description: 'Seconds', minimum: 1, maximum: 1000 },
      },
    });
  });
  it('handles a tool with no parameters', () => {
    expect(toJsonSchema({ properties: {}, required: [] })).toEqual({ type: 'object', required: [], properties: {} });
  });
});

describe('validateArgs', () => {
  it('trims and checks strings', () => {
    expect(validateArgs(spec, { seconds: 5, label: ' tea ' })).toEqual({ ok: true, args: { seconds: 5, label: 'tea' } });
    expect(validateArgs(spec, { seconds: 5, label: '  ' }).ok).toBe(false);
    expect(validateArgs(spec, { seconds: 5, label: 'toolong' }).ok).toBe(false);
  });
  it('checks enums', () => {
    expect(validateArgs(spec, { seconds: 5, mode: 'loud' }).ok).toBe(true);
    expect(validateArgs(spec, { seconds: 5, mode: 'LOUD!' }).ok).toBe(false);
  });
  it('accepts integers and digit strings only', () => {
    expect(validateArgs(spec, { seconds: '300' })).toEqual({ ok: true, args: { seconds: 300 } });
    expect(validateArgs(spec, { seconds: 2.5 }).ok).toBe(false);
    expect(validateArgs(spec, { seconds: 'x' }).ok).toBe(false);
    expect(validateArgs(spec, { seconds: NaN }).ok).toBe(false);
    expect(validateArgs(spec, { seconds: 0 }).ok).toBe(false);
    expect(validateArgs(spec, { seconds: 1001 }).ok).toBe(false);
  });
  it('requires required fields, ignores extras and absent optionals', () => {
    expect(validateArgs(spec, {})).toEqual({ ok: false, error: 'missing seconds' });
    expect(validateArgs(spec, { seconds: 1, junk: true })).toEqual({ ok: true, args: { seconds: 1 } });
  });
  it('works with empty spec', () => {
    expect(validateArgs({ properties: {}, required: [] }, { a: 1 })).toEqual({ ok: true, args: {} });
  });
});
