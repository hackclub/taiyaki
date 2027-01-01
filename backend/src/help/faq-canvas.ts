/**
 * The FAQ in its two written forms, and back again.
 *
 * The admin text box: each question on a line starting with "> ", with its
 * answer underneath. "[hidden]" keeps a question off the site and the canvas.
 *
 *   > How long is the event?
 *   Five days
 *
 *   > [hidden] Is there a pool?
 *   Not sure yet
 *
 * The Slack canvas: each question is a bold line starting with a plain ">"
 * (the character, not a quote block), each answer line is a paragraph, and an
 * empty paragraph sits between questions. The canvas's title is never written:
 * Slack keeps the top heading when a canvas is replaced, so writing it would
 * show it twice.
 *
 * Answers use the site's inline markdown (see the frontend's lib/markdown.ts).
 */

export type FaqEntry = { question: string; answer: string; hidden?: boolean };

export type ParsedFaq = {
  entries: FaqEntry[];
  /** why this can't be used as the FAQ yet; empty when it can */
  problems: string[];
};

export const MAX_QUESTION = 300;
export const MAX_ANSWER = 5000;

const HIDDEN = /^\[hidden\]\s*/i;

// ---- Shared ------------------------------------------------------------------

function check(entries: FaqEntry[]): string[] {
  const problems: string[] = [];
  const name = (q: string) => `"${q.length > 60 ? `${q.slice(0, 60)}…` : q}"`;
  for (const { question, answer } of entries) {
    if (question.length > MAX_QUESTION)
      problems.push(
        `${name(question)} is longer than ${MAX_QUESTION} characters`,
      );
    if (!answer) problems.push(`${name(question)} has no answer`);
    else if (answer.length > MAX_ANSWER)
      problems.push(
        `The answer to ${name(question)} is longer than ${MAX_ANSWER} characters`,
      );
  }
  if (entries.length === 0) problems.push('There are no questions');
  return problems;
}

// ---- Text box ----------------------------------------------------------------

export function faqToText(entries: FaqEntry[]): string {
  return entries
    .map(({ question, answer, hidden }) => {
      const q = question.replace(/\s+/g, ' ').trim();
      // "> " would read back as a new question; ">" alone doesn't
      const a = answer
        .replace(/\r/g, '')
        .trim()
        .replace(/^[ \t]*>[ \t]+/gm, '>');
      return `> ${hidden ? '[hidden] ' : ''}${q}\n${a}`;
    })
    .join('\n\n');
}

export function parseFaqText(text: string): ParsedFaq {
  const entries: (FaqEntry & { lines: string[] })[] = [];
  const problems: string[] = [];
  for (const raw of (text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    const question = /^>\s/.test(line) ? line.slice(1).trim() : '';
    if (question) {
      entries.push({
        question: question.replace(HIDDEN, '').trim(),
        answer: '',
        hidden: HIDDEN.test(question),
        lines: [],
      });
    } else if (entries.length > 0) {
      entries[entries.length - 1].lines.push(line);
    } else if (line) {
      problems.push(
        `"${line.slice(0, 60)}" isn't under a question. Start question lines with "> "`,
      );
    }
  }
  const result = entries.map(({ question, hidden, lines }) => ({
    question,
    answer: lines.join('\n').trim(),
    hidden,
  }));
  if (result.some((e) => !e.question)) problems.push('A question is empty');
  return { entries: result, problems: [...problems, ...check(result)] };
}

// ---- Canvas ------------------------------------------------------------------

// A line starting with these would turn into a heading, quote or list on the
// canvas, so it's escaped to stay plain text.
const escapeLineStart = (line: string) =>
  line.replace(/^(\s*)([#>]|[-+*]\s|\d+\.\s)/, '$1\\$2');

// ** inside a question would end its bold early, and a trailing \ would
// escape the closing ** (backslashes first, so they aren't doubled twice)
const escapeQuestion = (q: string) =>
  q.trim().replace(/\\/g, '\\\\').replace(/\*/g, '\\*');

// A paragraph holding just a non-breaking space shows as an empty line;
// a truly empty one would be dropped.
const EMPTY_PARAGRAPH = '\u00a0';

export function renderFaqCanvas(items: FaqEntry[]): string {
  const parts: string[] = [];
  for (const [i, { question, answer }] of items.entries()) {
    if (i > 0) parts.push(EMPTY_PARAGRAPH);
    // "\>" is a literal >, so the line isn't turned into an indented quote
    parts.push(`\\> **${escapeQuestion(question)}**`);
    // each line of the answer is its own paragraph (the site shows them as
    // line breaks)
    const paragraphs = answer
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map(escapeLineStart);
    parts.push(...paragraphs);
  }
  return parts.join('\n\n') + '\n';
}

// \* \_ \> and "\1." (how a line starting "1." is kept from being a list)
const unescape = (s: string) => s.replace(/\\([!-/:-@[-`{-~]|\d+\.)/g, '$1');

// <https://x|label> and <https://x>
const plainLinks = (s: string) =>
  s
    .replace(/<((?:https?:|mailto:)[^|>\s]+)\|([^>]+)>/g, '[$2]($1)')
    .replace(/<((?:https?:|mailto:)[^|>\s]+)>/g, '$1');

/** Takes the ** marks off, leaving escaped characters alone. */
const withoutBold = (s: string) =>
  s.replace(/\\.|\*\*/g, (m) => (m === '**' ? '' : m));

/**
 * The question on a canvas line starting with ">" (typed as a character or as
 * a quote block, bold or not). ">:(" and the like aren't questions.
 */
function canvasQuestion(line: string): string | null {
  const bare = withoutBold(line).trim();
  if (!/^\\?>\s/.test(bare) && !/^\\?>\s*\*\*/.test(line)) return null;
  const text = bare.replace(/^\\?>\s*/, '');
  return unescape(plainLinks(text)).replace(/\s+/g, ' ').trim() || null;
}

function canvasAnswerLine(line: string): string {
  return unescape(
    plainLinks(line)
      .replace(/^\*\s+/, '- ')
      // the site's italics are _like this_
      .replace(
        /(^|[^\\*\w])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![*\w])/g,
        '$1_$2_',
      ),
  );
}

/** Reads the canvas's markdown. Headings (its title) and text above the first question are skipped. */
export function parseFaqCanvas(markdown: string): ParsedFaq {
  const entries: FaqEntry[] = [];
  const lines: string[][] = [];
  for (const raw of (markdown || '').split(/\r?\n/)) {
    const line = raw.trim();
    // a bare ">" is a question nobody has typed yet
    if (!line || /^\\?>$/.test(line) || /^#{1,6}\s/.test(line)) continue;
    const question = canvasQuestion(line);
    if (question) {
      entries.push({ question, answer: '', hidden: false });
      lines.push([]);
    } else if (lines.length > 0) {
      lines[lines.length - 1].push(canvasAnswerLine(line));
    }
  }
  entries.forEach((e, i) => (e.answer = lines[i].join('\n').trim()));
  return { entries, problems: check(entries) };
}

/** What the canvas should read as right after these questions are written to it. */
export const canvasTextFor = (items: FaqEntry[]) =>
  faqToText(parseFaqCanvas(renderFaqCanvas(items)).entries);

// ---- Bringing canvas edits back -----------------------------------------------

/**
 * The website FAQ after a canvas edit. Questions nobody touched on the canvas
 * keep the website's exact text (the canvas drops blank lines inside answers),
 * and hidden questions, which the canvas never shows, stay after the question
 * they followed.
 */
export function mergeCanvasEdit(
  site: FaqEntry[],
  canvas: FaqEntry[],
): FaqEntry[] {
  const untouched = new Map<string, FaqEntry>();
  for (const e of site) if (!e.hidden) untouched.set(canvasTextFor([e]), e);
  const merged = canvas.map((e) => untouched.get(faqToText([e])) ?? e);

  site.forEach((entry, i) => {
    if (!entry.hidden) return;
    const before = site[i - 1];
    const at = before
      ? merged.findIndex(
          (m) =>
            m.question === before.question && !!m.hidden === !!before.hidden,
        )
      : -1;
    if (!before) merged.unshift(entry);
    else if (at === -1) merged.push(entry);
    else merged.splice(at + 1, 0, entry);
  });
  return merged;
}
