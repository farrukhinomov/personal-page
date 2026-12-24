import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestIntroCall, type IntroCallServices } from './intro-call';

const SLOT = '2026-10-29T16:00:00.000Z';
const REQUEST = {
  start: '2026-10-29T17:00:00.000+01:00',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  timeZone: 'Europe/Berlin',
  language: 'de',
  company: 'Analytical Engines',
  reason: 'A senior .NET role.',
  link: '',
};

function services(overrides: Partial<IntroCallServices> = {}) {
  return {
    slots: vi.fn<IntroCallServices['slots']>().mockResolvedValue([SLOT]),
    book: vi.fn<IntroCallServices['book']>().mockResolvedValue({ kind: 'requested' }),
    count: vi.fn<IntroCallServices['count']>().mockResolvedValue(undefined),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('requestIntroCall', () => {
  it.each([
    ['form', 'A senior .NET role.', 'booking:form'],
    [
      'assistant',
      'A senior .NET role.\n\nAngefragt über einen KI-Assistenten (MCP).',
      'booking:assistant',
    ],
  ] as const)('books and counts a request from the %s', async (channel, reason, metric) => {
    const deps = services();

    expect(await requestIntroCall(REQUEST, channel, deps)).toBe('requested');

    expect(deps.book).toHaveBeenCalledWith(expect.objectContaining({ start: SLOT, reason }));
    expect(vi.mocked(deps.count).mock.calls).toEqual([[metric]]);
  });

  it('neither books nor counts a Slot that is no longer free', async () => {
    const deps = services({ slots: vi.fn().mockResolvedValue([]) });

    expect(await requestIntroCall(REQUEST, 'form', deps)).toBe('slot_unavailable');

    expect(deps.book).not.toHaveBeenCalled();
    expect(deps.count).not.toHaveBeenCalled();
  });

  it('calls a Slot taken when Cal.com refuses it and no longer offers it', async () => {
    const slots = vi.fn().mockResolvedValueOnce([SLOT]).mockResolvedValueOnce([]);
    const deps = services({
      slots,
      book: vi.fn().mockResolvedValue({ kind: 'refused', status: 400 }),
    });

    expect(await requestIntroCall(REQUEST, 'form', deps)).toBe('slot_unavailable');

    expect(deps.count).not.toHaveBeenCalled();
  });

  it('counts a failure when Cal.com refuses a Slot it still offers', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const deps = services({ book: vi.fn().mockResolvedValue({ kind: 'refused', status: 400 }) });

    expect(await requestIntroCall(REQUEST, 'form', deps)).toBe('failed');

    expect(log).toHaveBeenCalledOnce();
    expect(vi.mocked(deps.count).mock.calls).toEqual([['booking:failed']]);
  });

  it('logs and counts a failure of Cal.com, instead of throwing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const deps = services({ slots: vi.fn().mockRejectedValue(new Error('Cal.com down')) });

    expect(await requestIntroCall(REQUEST, 'assistant', deps)).toBe('failed');

    expect(log).toHaveBeenCalledOnce();
    expect(vi.mocked(deps.count).mock.calls).toEqual([['booking:failed']]);
  });
});
