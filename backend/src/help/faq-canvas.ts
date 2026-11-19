/**
 * Writes the website FAQ as the Taiyaki FAQ Slack canvas, in the canvas's
 * own format: for each question a bold line starting with a plain ">" (the
 * character, not a quote block) and the answer as paragraphs underneath,
 * with an empty paragraph between questions, under the canvas's own title:
 *
 *   # faq :yay-mimi:          <- the canvas's, never written by us
 *
 *   > **how long will the in-person event be & what are the dates?**
 *
 *   TBD, at least three days - estimated late january
 *
 *   (empty paragraph)
 *
 *   > **are there going to be need-based stipends?**
 *   ...
 *
 * The title isn't written: Slack keeps a canvas's top heading when the
 * canvas is replaced, so writing it too would show it twice.
 *
 * The website is the source; the canvas is rewritten from it.
 */

export type FaqEntry = { question: string; answer: string };

const HEADING = /^#{1,6}\s/;

/**
 * The canvas without its title: every heading line at the very top. That's
 * the part we write, so it's what's compared to decide whether to write.
 * (This also drops a title written twice by an earlier version.)
 */
export function canvasBody(markdown: string | null | undefined): string {
  const lines = (markdown || '').replace(/\r/g, '').split('\n');
  let i = 0;
  while (
    i < lines.length &&
    (!lines[i].trim() || HEADING.test(lines[i].trim()))
  )
    i++;
  return lines.slice(i).join('\n');
}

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
const EMPTY_PARAGRAPH = ' ';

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

/**
 * Two renders match when they differ only in blank lines and spacing. The
 * literal "\>" isn't treated as the same as a quote ">", so a canvas still
 * in the old indented-quote style gets rewritten. (If Slack hands the
 * literal back in a different spelling, the cost is just an extra write
 * after a change; nothing writes on a timer.)
 */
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
