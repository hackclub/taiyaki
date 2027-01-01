/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- in-memory stand-ins */
import { FaqCanvasSyncService } from './faq-canvas-sync.service';
import { renderFaqCanvas } from './faq-canvas';

type Row = {
  faqItemId: number;
  question: string;
  answer: string;
  isActive: boolean;
  sortOrder: number;
};

/** The service over an in-memory database and a pretend canvas. */
function setup() {
  process.env.SLACK_FAQ_CANVAS_ID = 'F1';
  let rows: Row[] = [
    { faqItemId: 1, question: 'A', answer: 'a', isActive: true, sortOrder: 0 },
    { faqItemId: 2, question: 'B', answer: 'b', isActive: true, sortOrder: 1 },
  ];
  let nextId = 3;
  let base: { siteText: string; canvasText: string } | null = null;
  const canvas = {
    content: `# faq\n\n${renderFaqCanvas(rows)}`,
    error: '',
    writes: 0,
  };
  const prisma: any = {
    faqItem: {
      findMany: async () =>
        rows.map((r) => ({ ...r })).sort((x, y) => x.sortOrder - y.sortOrder),
      create: async ({ data }: any) =>
        rows.push({ faqItemId: nextId++, ...data }),
      update: async ({ where, data }: any) =>
        Object.assign(
          rows.find((r) => r.faqItemId === where.faqItemId),
          data,
        ),
      deleteMany: async ({ where }: any) =>
        (rows = rows.filter((r) => !where.faqItemId.in.includes(r.faqItemId))),
    },
    faqCanvasSync: {
      findUnique: async () => base,
      upsert: async ({ update }: any) => (base = update),
    },
    $transaction: async (fn: any) => fn(prisma),
  };
  const slack: any = {
    getCanvasMarkdown: async () =>
      canvas.error ? { error: canvas.error } : { content: canvas.content },
    replaceCanvasMarkdown: async (_id: string, markdown: string) => {
      canvas.writes++;
      canvas.content = `# faq\n\n${markdown}`;
      return { ok: true };
    },
  };
  const service = new FaqCanvasSyncService(prisma, slack);
  return { service, canvas, rows: () => rows };
}

const TEXT = '> A\na\n\n> B\nb';

describe('FaqCanvasSyncService', () => {
  const now = jest.spyOn(Date, 'now');
  let clock = 1_000_000;
  const later = () => now.mockReturnValue((clock += 60_000));
  beforeEach(later);
  afterAll(() => now.mockRestore());

  it('writes a website save to the canvas', async () => {
    const { service, canvas, rows } = setup();
    const doc = await service.save('> A\nnew\n\n> B\nb', TEXT);
    expect(doc.canvas.lastError).toBeNull();
    expect(canvas.content).toContain('\\> **A**\n\nnew');
    expect(rows().map((r) => r.faqItemId)).toEqual([1, 2]);
    later();
    await service.poll();
    expect(canvas.writes).toBe(1);
  });

  it('takes a canvas edit once it has settled, without writing back', async () => {
    const { service, canvas } = setup();
    await service.poll();
    canvas.content = canvas.content.replace('\n\na\n', '\n\nedited\n');
    await service.poll();
    expect((await service.getDoc()).text).toBe(TEXT);
    await service.poll();
    expect((await service.getDoc()).text).toBe('> A\nedited\n\n> B\nb');
    expect(canvas.writes).toBe(0);
  });

  it('refuses a save made over a newer canvas edit', async () => {
    const { service, canvas } = setup();
    await service.poll();
    canvas.content = canvas.content.replace('\n\na\n', '\n\nedited\n');
    await expect(service.save('> A\nmine', TEXT)).rejects.toThrow('changed');
    expect((await service.getDoc()).text).toContain('edited');
  });

  it('never empties the site from an emptied or half-typed canvas', async () => {
    const { service, canvas } = setup();
    await service.poll();
    for (const content of ['# faq', `${canvas.content}\n\n> **C**`]) {
      canvas.content = content;
      await service.poll();
      await service.poll();
      const doc = await service.getDoc();
      expect(doc.text).toBe(TEXT);
      expect(doc.canvas.lastError).toBeTruthy();
    }
  });

  it.each(['website', 'canvas'] as const)(
    'waits for a pick when both changed, then keeps the %s',
    async (keep) => {
      const { service, canvas } = setup();
      await service.poll();
      // Slack is down during the save, and the canvas is edited meanwhile
      canvas.error = 'ratelimited';
      await service.save('> A\nsite\n\n> B\nb', TEXT);
      canvas.error = '';
      canvas.content = canvas.content.replace('\n\na\n', '\n\ncanvas\n');
      await service.poll();
      let doc = await service.getDoc();
      expect(doc.text).toContain('site');
      expect(doc.canvas.conflictText).toContain('canvas');
      expect(canvas.writes).toBe(0);

      doc = await service.sync(keep);
      expect(doc.canvas.conflictText).toBeNull();
      const word = keep === 'website' ? 'site' : 'canvas';
      expect(doc.text).toContain(word);
      expect(canvas.content).toContain(`\n\n${word}\n`);
    },
  );

  it('asks rather than guesses when there is no record of the last match', async () => {
    const { service, canvas } = setup();
    canvas.content = canvas.content.replace('\n\na\n', '\n\nedited\n');
    await service.poll();
    const doc = await service.getDoc();
    expect(doc.text).toBe(TEXT);
    expect(doc.canvas.conflictText).toContain('edited');
  });
});
