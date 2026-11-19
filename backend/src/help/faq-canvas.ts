/**
 * Writes the website FAQ as the Taiyaki FAQ Slack canvas, in the canvas's
 * own format: its title, then for each question a bold quote line with the
 * answer as paragraphs underneath:
 *
 *   # faq :yay-mimi:
 *
 *   > **how long will the in-person event be & what are the dates?**
 *
 *   TBD, at least three days - estimated late january
 *
 * The website is the source; the canvas is rewritten from it.
 */

export type FaqEntry = { question: string; answer: string };

export const DEFAULT_CANVAS_TITLE = '# faq';

/** The canvas's first heading, kept as it is when the canvas is rewritten. */
export function canvasTitle(markdown: string | null | undefined): string {
  const heading = (markdown || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^#{1,6}\s+\S/.test(l));
  return heading || DEFAULT_CANVAS_TITLE;
}

// A line starting with these would turn into a heading, quote or list on the
// canvas, so it's escaped to stay plain text.
const escapeLineStart = (line: string) =>
  line.replace(/^(\s*)([#>]|[-+*]\s|\d+\.\s)/, '$1\\$2');

// ** inside a question would end its bold early, and a trailing \ would
// escape the closing ** (backslashes first, so they aren't doubled twice)
const escapeQuestion = (q: string) =>
  q.trim().replace(/\\/g, '\\\\').replace(/\*/g, '\\*');

export function renderFaqCanvas(title: string, items: FaqEntry[]): string {
  const parts = [title.trim()];
  for (const { question, answer } of items) {
    parts.push(`> **${escapeQuestion(question)}**`);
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

/** Two renders match when they differ only in spacing (Slack tidies some). */
export const sameCanvas = (a: string, b: string) => {
  const norm = (s: string) =>
    s
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n');
  return norm(a) === norm(b);
};
