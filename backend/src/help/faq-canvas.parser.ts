/**
 * Turns the Taiyaki FAQ Slack canvas (markdown from canvases.getContent) into
 * question/answer pairs.
 *
 * The canvas is laid out as a title, then for each question a quote line
 * holding the question in bold, followed by the answer as plain paragraphs:
 *
 *   # faq :yay-mimi:
 *
 *   > *how long will the in-person event be & what are the dates?*
 *
 *   TBD, at least three days - estimated late january
 *
 * Any quote line starts a new question (the bold may sit inside or outside
 * the `>`). Every non-empty line after it, up to the next quote line, is the
 * answer. Headings are skipped, and a question with no answer is dropped.
 *
 * Answers are converted to the site's inline markdown (see the frontend's
 * lib/markdown.ts): `**bold**`, `_italic_`, `[text](url)` and line breaks.
 */

export type FaqPair = { question: string; answer: string };

// Markdown escapes Slack may add (\-, \*, \_, \/ ...)
const unescape = (s: string) =>
  s.replace(/\\([\\`*_{}[\]()#+\-.!>/|~])/g, '$1');

// Slack-style links: <https://x|label> and <https://x>
const slackLinks = (s: string) =>
  s
    .replace(/<((?:https?:|mailto:)[^|>\s]+)\|([^>]+)>/g, '[$2]($1)')
    .replace(/<((?:https?:|mailto:)[^|>\s]+)>/g, '$1');

/** A quote line, with the bold or italic marks around it allowed either side of the `>`. */
function questionText(line: string): string | null {
  const t = line.trim();
  if (!/^[*_\s]*>/.test(t)) return null;
  const text = t
    .replace(/^[*_\s>]+/, '')
    .replace(/[*_\s]+$/, '')
    .trim();
  return text ? unescape(slackLinks(text)) : null;
}

/**
 * Bold in Slack is a single `*`; the site's renderer wants `**`. Existing
 * `**bold**` is kept as it is.
 */
function answerText(lines: string[]): string {
  return lines
    .map((line) => {
      const linked = slackLinks(line.trim());
      // protect existing **bold** (with a private-use placeholder) while
      // single *bold* is doubled
      const marked = linked
        .replace(/\*\*([^*\n]+)\*\*/g, '$1')
        .replace(/(^|[^\w*])\*([^*\n]+?)\*(?![\w*])/g, '$1**$2**')
        .replace(/([^]+)/g, '**$1**');
      return unescape(marked);
    })
    .join('\n');
}

export function parseFaqCanvas(markdown: string): FaqPair[] {
  const pairs: FaqPair[] = [];
  let current: { question: string; lines: string[] } | null = null;

  const finish = () => {
    if (!current) return;
    const answer = answerText(current.lines).trim();
    if (answer) pairs.push({ question: current.question, answer });
    current = null;
  };

  for (const raw of (markdown || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const question = questionText(line);
    if (question) {
      finish();
      current = { question, lines: [] };
      continue;
    }
    // the title and any other headings
    if (/^#{1,6}\s/.test(line)) continue;
    if (current) current.lines.push(line);
  }
  finish();

  return pairs;
}
