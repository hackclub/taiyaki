import { Logger } from '@nestjs/common';
import { CrewSlackService } from './crew-slack.service';

const TOKEN = process.env.SLACK_CREW_USER_TOKEN;

const answer = (body: object, init?: ResponseInit) =>
  new Response(JSON.stringify(body), init);
const opened = () => answer({ ok: true, channel: { id: 'G1' } });
const posted = () => answer({ ok: true });
const tooFast = () =>
  answer(
    { ok: false, error: 'ratelimited' },
    { status: 429, headers: { 'Retry-After': '2' } },
  );

describe('CrewSlackService', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  let fih: CrewSlackService;

  beforeEach(() => {
    jest.useFakeTimers();
    process.env.SLACK_CREW_USER_TOKEN = 'xoxp-test';
    // anything a test doesn't answer itself fails, and never leaves the machine
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('not stubbed'));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fih = new CrewSlackService();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    if (TOKEN === undefined) delete process.env.SLACK_CREW_USER_TOKEN;
    else process.env.SLACK_CREW_USER_TOKEN = TOKEN;
  });

  it('gives every request 5 seconds', async () => {
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValueOnce(opened()).mockResolvedValueOnce(posted());
    expect(await fih.postToGroup(['U1', 'U2'], 'hi')).toBe('G1');
    expect(timeout.mock.calls).toEqual([[5000], [5000]]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('says a post failed when Slack takes too long', async () => {
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    expect(await fih.postToGroup(['U1', 'U2'], 'hi')).toBeNull();
    expect(await fih.dm('U1', 'hi')).toBe(false);
  });

  it('waits as long as Slack asks after a 429, then tries again', async () => {
    fetchMock
      .mockResolvedValueOnce(tooFast())
      .mockResolvedValueOnce(opened())
      .mockResolvedValueOnce(posted());
    const sent = fih.dm('U1', 'hi');
    await jest.advanceTimersByTimeAsync(1900);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(200);
    expect(await sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up after two waits', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(tooFast()));
    const sent = fih.dm('U1', 'hi');
    await jest.advanceTimersByTimeAsync(60_000);
    expect(await sent).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('sends nothing without a token', async () => {
    delete process.env.SLACK_CREW_USER_TOKEN;
    expect(fih.enabled).toBe(false);
    expect(await fih.postToGroup(['U1', 'U2'], 'hi')).toBeNull();
    expect(await fih.dm('U1', 'hi')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
