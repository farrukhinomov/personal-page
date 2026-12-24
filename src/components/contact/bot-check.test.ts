import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botCheck, type StartWidget } from './bot-check';

/** A widget the test drives by hand. */
function fakeWidget() {
  const reset = vi.fn();
  let events: Parameters<StartWidget>[0] | undefined;
  const start = vi.fn<StartWidget>((given) => {
    events = given;
    return Promise.resolve({ reset });
  });
  return {
    start,
    reset,
    solve: (token: string) => events?.onToken(token),
    expire: () => events?.onExpired(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('botCheck', () => {
  it('starts the widget once and hands its token to a waiting submit', async () => {
    const widget = fakeWidget();
    const check = botCheck(widget.start);

    check.load();
    const token = check.token();
    widget.solve('t1');

    expect(await token).toBe('t1');
    expect(await check.token()).toBe('t1');
    expect(widget.start).toHaveBeenCalledOnce();
  });

  it('asks for a new token after a reset or once the old one expired', async () => {
    const widget = fakeWidget();
    const check = botCheck(widget.start);
    check.load();
    widget.solve('t1');
    await check.token();

    check.reset();
    expect(widget.reset).toHaveBeenCalledOnce();
    const second = check.token();
    widget.solve('t2');
    expect(await second).toBe('t2');

    widget.expire();
    const third = check.token();
    widget.solve('t3');
    expect(await third).toBe('t3');
  });

  it('fails at once when the widget cannot start, and starts it anew on the next try', async () => {
    const widget = fakeWidget();
    widget.start.mockRejectedValueOnce(new Error('blocked'));
    const check = botCheck(widget.start);

    await expect(check.token()).rejects.toThrow('blocked');

    const retry = check.token();
    widget.solve('t1');
    expect(await retry).toBe('t1');
    expect(widget.start).toHaveBeenCalledTimes(2);
  });

  it('gives up when the check never finishes', async () => {
    const check = botCheck(fakeWidget().start, 1000);

    const token = expect(check.token()).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(1000);
    await token;
  });
});
