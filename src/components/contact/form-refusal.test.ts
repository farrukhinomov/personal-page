import { describe, expect, it } from 'vitest';
import { errorResponse, type ErrorCode } from '@/server/responses';
import { explainRefusal, readRefusal } from './form-refusal';

const copy = {
  names: ['name', 'email', 'message'],
  errors: { email: { missing: 'No email.', invalid: 'Bad email.' }, message: { short: 'Short.' } },
  status: {
    invalid_input: 'Check the marked fields.',
    refused_field: 'Check this entry.',
    rate_limited: 'Too many today.',
    failed: 'Try again later.',
  },
};
const refusal = (code: ErrorCode, fields: string[] = []) => ({ code, fields });

describe('explainRefusal', () => {
  it('marks a refused field with its own text', () => {
    const { status, fields } = explainRefusal(refusal('invalid_input', ['email']), copy);

    expect(status).toBe('Check the marked fields.');
    expect([...fields]).toEqual([['email', 'Bad email.']]);
  });

  it('falls back to a general text for a field without one', () => {
    const { fields } = explainRefusal(refusal('invalid_input', ['message', 'name']), copy);

    expect([...fields]).toEqual([
      ['name', 'Check this entry.'],
      ['message', 'Check this entry.'],
    ]);
  });

  it('does not point at marked fields when the form shows none of them', () => {
    const { status, fields } = explainRefusal(refusal('invalid_input', ['timeZone']), copy);

    expect(status).toBe('Try again later.');
    expect(fields.size).toBe(0);
  });

  it('uses the text of the code, or the general failure without one', () => {
    expect(explainRefusal(refusal('rate_limited'), copy).status).toBe('Too many today.');
    expect(explainRefusal(refusal('delivery_failed'), copy).status).toBe('Try again later.');
  });
});

describe('readRefusal', () => {
  it('reads what errorResponse writes', async () => {
    const response = errorResponse(422, 'invalid_input', 'Invalid.', { fields: ['email'] });

    expect(await readRefusal(response)).toEqual({ code: 'invalid_input', fields: ['email'] });
  });

  it('reads no fields when the answer names none', async () => {
    const response = errorResponse(429, 'rate_limited', 'Too many.');

    expect(await readRefusal(response)).toEqual({ code: 'rate_limited', fields: [] });
  });

  it.each(['oops', 'null', '{}'])('treats an unknown answer (%s) as a failure', async (body) => {
    expect(await readRefusal(new Response(body, { status: 500 }))).toEqual({
      code: 'failed',
      fields: [],
    });
  });
});
