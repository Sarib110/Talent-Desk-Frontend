import { Pipe, PipeTransform } from '@angular/core';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

@Pipe({
  name: 'markdown',
  standalone: true,
})
export class MarkdownPipe implements PipeTransform {
  transform(value: string | undefined | null): string {
    if (!value) return '';
    const normalized = value.replace(/ {2,}\n/g, '\n');
    const html = marked.parse(normalized, { async: false }) as string;
    return DOMPurify.sanitize(html);
  }
}
