import { marked } from 'marked';
import DOMPurify from 'dompurify';

/**
 * A citation in a reply: "(DOC2 | page 14)", "[DOC2 | pages 3-4; DOC3 | p. 7]" or with Arabic
 * words and digits ("DOC2 | صفحة ١٤").
 */
const CITATION =
  /DOC\s?([0-9٠-٩]+)\s*\|\s*(?:pages?|pp?\.|الصفحات|الصفحة|صفحات|صفحة|ص\.?)?\s*([0-9٠-٩]+(?:\s*[-–,،]\s*[0-9٠-٩]+)*)/gi;
/** Stands in for a citation while the text around it is tidied. */
const MARK = '\u0001';
/** One citation, alone or in brackets with others: "(M)", "[M; M]". */
const CITED = `(?:[(\\[]\\s*${MARK}(?:\\s*[;,،]\\s*${MARK})*\\s*[)\\]]|${MARK})`;
/** Citations one after another ("[M], [M] and [M]"), with the space before them. */
const CITED_RUN = new RegExp(`[ \\t]*${CITED}(?:\\s*(?:[;,،]|and|و)\\s*${CITED})*`, 'g');
/** A citation the stream is still writing, at the end of the text: "(DOC2 | pa", "[D". */
const PARTIAL_CITATION =
  /[ \t]*(?:[(\[]\s*(?:D(?:OC?)?)?|[(\[]?\s*\bDOC\s?[0-9٠-٩]*(?:\s*\|[^)\]\n]*)?)$/i;

/** A page an answer cites: its document's tag, the first page, and the pages as written. */
export interface CitedPage {
  ref: string;
  page: number;
  pages: string;
}

/**
 * An answer as sanitised HTML: Markdown, without its citations and the brackets around them.
 * The answer lists the cited files and pages under it instead (Sources). While a reply streams,
 * a citation still being written is left out too. Everything goes through DOMPurify last, so
 * reopened conversations render the same.
 */
export function renderAnswer(text: string, streaming = false): string {
  if (!text) return '';
  // "  \n" is a Markdown line break, which would add a blank line after every list item.
  let markdown = withoutCitations(text.replace(/ {2,}\n/g, '\n'));
  if (streaming) markdown = markdown.replace(PARTIAL_CITATION, '');
  let html: string;
  try {
    html = marked.parse(markdown, { async: false, gfm: true, breaks: true }) as string;
  } catch {
    html = escape(markdown);
  }
  return DOMPurify.sanitize(html);
}

/** The text without its citations: 'sets it (DOC2 | page 14).' reads 'sets it.' */
export function withoutCitations(text: string): string {
  const marked = text.replace(CITATION, MARK);
  if (marked === text) return text;
  return marked
    .replace(CITED_RUN, '')
    .replaceAll(MARK, '')
    .replace(/[ \t]+([.,;:!?،؛])/g, '$1')
    .replace(/(\S)[ \t]{2,}(?=\S)/g, '$1 ');
}

/** The pages a text cites, in order, each once. */
export function citedPages(text: string): CitedPage[] {
  const out: CitedPage[] = [];
  for (const match of (text ?? '').matchAll(CITATION)) {
    const ref = `DOC${latinDigits(match[1])}`;
    const pages = latinDigits(match[2]).replace(/\s+/g, '');
    const page = parseInt(pages, 10) || 1;
    if (!out.some((cited) => cited.ref === ref && cited.page === page)) {
      out.push({ ref, page, pages });
    }
  }
  return out;
}

function latinDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

function escape(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}
