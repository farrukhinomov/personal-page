import { afterEach, describe, expect, it, vi } from 'vitest';
import { profile } from '@/data/profile';
import { deliverMessage, type MessageDelivery } from './message-delivery';

const MESSAGE = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: '',
  topic: 'job',
  message: 'We would like to talk about a senior .NET role.',
  locale: 'en',
} as const;

function services(overrides: Partial<MessageDelivery> = {}) {
  return {
    send: vi.fn<MessageDelivery['send']>().mockResolvedValue(undefined),
    count: vi.fn<MessageDelivery['count']>().mockResolvedValue(undefined),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('deliverMessage', () => {
  it.each([
    ['form', 'Eingang: Kontaktformular', 'message:form'],
    ['assistant', 'Eingang: KI-Assistent (MCP)', 'message:assistant'],
  ] as const)('emails Farrukh and counts a Message from the %s', async (channel, line, metric) => {
    const deps = services();

    expect(await deliverMessage(MESSAGE, channel, deps)).toBe('sent');

    expect(deps.send).toHaveBeenCalledOnce();
    const email = vi.mocked(deps.send).mock.calls[0]?.[0];
    expect(email?.to).toBe(profile.email);
    expect(email?.text).toContain(line);
    expect(vi.mocked(deps.count).mock.calls).toEqual([[metric]]);
  });

  it('logs and counts a Message that could not be sent, instead of throwing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const deps = services({ send: vi.fn().mockRejectedValue(new Error('Resend down')) });

    expect(await deliverMessage(MESSAGE, 'assistant', deps)).toBe('failed');

    expect(log).toHaveBeenCalledOnce();
    expect(vi.mocked(deps.count).mock.calls).toEqual([['message:failed']]);
  });
});
