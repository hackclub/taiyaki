import { HuddleRoomService } from './huddle-room.service';

describe('HuddleRoomService', () => {
  it('looks further back for a live huddle only on the first search', async () => {
    const service = new HuddleRoomService();
    let calls = 0;
    // Endless pages with no huddle in them.
    (service as any).call = async () => {
      calls++;
      return {
        messages: [],
        has_more: true,
        response_metadata: { next_cursor: 'more' },
      };
    };

    await service.fetch('C1');
    expect(calls).toBe(30);

    calls = 0;
    await service.fetch('C1');
    expect(calls).toBe(5);
  });
});
