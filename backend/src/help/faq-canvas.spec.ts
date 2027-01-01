import {
  canvasTextFor,
  faqToText,
  mergeCanvasEdit,
  parseFaqCanvas,
  parseFaqText,
  renderFaqCanvas,
} from './faq-canvas';

const FAQ = [
  { question: 'How long & when?', answer: 'Five days', hidden: false },
  {
    question: 'How do I 2 * 3 \\ it?',
    answer:
      'Steps:\n1. make games\n- be kind\n>:( no\n**bold** _soft_ [here](https://a.b/c_d_e)',
    hidden: false,
  },
];

describe('FAQ text box', () => {
  it('round-trips, hidden questions and blank lines included', () => {
    const entries = [
      ...FAQ,
      { question: 'Pool?', answer: 'Maybe\n\nAsk later', hidden: true },
    ];
    expect(parseFaqText(faqToText(entries))).toEqual({ entries, problems: [] });
  });

  it('says what is wrong instead of dropping text', () => {
    expect(parseFaqText('').problems).toEqual(['There are no questions']);
    expect(parseFaqText('hi\n> Q\nA').problems[0]).toContain('"hi"');
    expect(parseFaqText('> Q\n\n> R\nA').problems).toEqual([
      '"Q" has no answer',
    ]);
    expect(parseFaqText(`> ${'q'.repeat(301)}\nA`).problems).toHaveLength(1);
  });
});

describe('FAQ canvas', () => {
  it('round-trips through the canvas format', () => {
    const canvas = `# faq :yay-mimi:\n\n${renderFaqCanvas(FAQ)}`;
    expect(parseFaqCanvas(canvas)).toEqual({ entries: FAQ, problems: [] });
  });

  it.each(['\\> **Q?**', '> **Q?**', '>**Q?**', '**> Q?**', '> Q?'])(
    'reads %s as a question',
    (line) => {
      expect(parseFaqCanvas(`${line}\n\nA`).entries).toEqual([
        { question: 'Q?', answer: 'A', hidden: false },
      ]);
    },
  );

  it('turns canvas italics and links into the site’s', () => {
    const { entries } = parseFaqCanvas(
      '> **Q**\n\n*soft* 2 * 3 * 4 **loud** <https://a.b|x> <https://c.d>',
    );
    expect(entries[0].answer).toBe(
      '_soft_ 2 * 3 * 4 **loud** [x](https://a.b) https://c.d',
    );
  });

  it('flags an emptied canvas and a half-typed question', () => {
    expect(parseFaqCanvas('# faq').problems).toHaveLength(1);
    expect(parseFaqCanvas('> **Q**\n\nA\n\n> **R**').problems).toEqual([
      '"R" has no answer',
    ]);
  });
});

describe('mergeCanvasEdit', () => {
  it('keeps untouched wording and hidden questions in place', () => {
    const site = [
      { question: 'A', answer: 'one\n\ntwo', hidden: false },
      { question: 'H', answer: 'secret', hidden: true },
      { question: 'B', answer: 'old', hidden: false },
    ];
    const canvas = parseFaqText(
      canvasTextFor([site[0], { question: 'B', answer: 'new' }]),
    ).entries;
    expect(mergeCanvasEdit(site, canvas)).toEqual([
      site[0],
      site[1],
      { question: 'B', answer: 'new', hidden: false },
    ]);
  });
});
