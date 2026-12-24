import { describe, expect, it, vi } from 'vitest';
import { errorResponse } from '@/server/responses';
import { sendSubmission, type Submission } from './submission';

const SUBMISSION: Submission = {
  endpoint: '/api/message',
  values: new Map<string, string | boolean>([
    ['name', 'Ada Lovelace'],
    ['consent', true],
  ]),
  extra: { locale: 'en', website: '' },
  files: [],
};

function services(answer: () => Promise<Response>) {
  return {
    botCheck: { token: vi.fn().mockResolvedValue('token'), reset: vi.fn() },
    onProgress: vi.fn(),
    fetch: vi.fn<typeof fetch>(answer),
  };
}

describe('sendSubmission', () => {
  it('sends the fields with a token and reports each step', async () => {
    const deps = services(async () => Response.json({ ok: true }));

    expect(await sendSubmission(SUBMISSION, deps)).toBeUndefined();

    const [url, init] = deps.fetch.mock.calls[0] ?? [];
    expect(url).toBe('/api/message');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Ada Lovelace',
      consent: true,
      locale: 'en',
      website: '',
      turnstileToken: 'token',
    });
    expect(deps.onProgress.mock.calls).toEqual([['verifying'], ['sending']]);
    expect(deps.botCheck.reset).not.toHaveBeenCalled();
  });

  it('sends files as multipart beside the same JSON', async () => {
    const deps = services(async () => Response.json({ ok: true }));
    const file = new File(['%PDF-'], 'role.pdf', { type: 'application/pdf' });

    await sendSubmission({ ...SUBMISSION, files: [file] }, deps);

    const init = deps.fetch.mock.calls[0]?.[1];
    const body = init?.body as FormData;
    expect(init?.headers).toBeUndefined();
    expect(JSON.parse(String(body.get('json')))).toMatchObject({ name: 'Ada Lovelace' });
    expect((body.get('attachments') as File).name).toBe('role.pdf');
  });

  it('returns the server’s refusal and asks for a new bot check', async () => {
    const deps = services(async () =>
      errorResponse(422, 'invalid_input', 'x', { fields: ['email'] }),
    );

    expect(await sendSubmission(SUBMISSION, deps)).toMatchObject({
      code: 'invalid_input',
      fields: ['email'],
    });
    expect(deps.botCheck.reset).toHaveBeenCalledOnce();
  });

  it('fails without a request when the bot check does not finish', async () => {
    const deps = services(async () => Response.json({ ok: true }));
    deps.botCheck.token.mockRejectedValue(new Error('blocked'));

    expect(await sendSubmission(SUBMISSION, deps)).toEqual({ code: 'failed', fields: [] });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it('fails when the network does', async () => {
    const deps = services(() => Promise.reject(new TypeError('offline')));

    expect(await sendSubmission(SUBMISSION, deps)).toEqual({ code: 'failed', fields: [] });
    expect(deps.botCheck.reset).toHaveBeenCalledOnce();
  });
});
