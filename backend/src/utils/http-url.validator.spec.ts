import { validateSync } from 'class-validator';
import { IsHttpUrl } from './http-url.validator';

class Link {
  @IsHttpUrl()
  url: string;
}

function accepts(url: string): boolean {
  const link = new Link();
  link.url = url;
  return validateSync(link).length === 0;
}

describe('IsHttpUrl', () => {
  it('accepts http and https links', () => {
    expect(accepts('https://hana.itch.io/mochi-dash')).toBe(true);
    expect(accepts('http://example.com/demo?level=2#start')).toBe(true);
    expect(accepts('https://github.com/hana/mochi-dash')).toBe(true);
  });

  it('rejects a javascript: URL hidden behind a control character', () => {
    // A bare @IsUrl() reads "javascript:'" as a username and password.
    const payload = "\u0001javascript:'@example.com/';alert(document.domain)";
    expect(new URL(payload).protocol).toBe('javascript:');
    expect(accepts(payload)).toBe(false);
  });

  it('rejects other schemes', () => {
    expect(accepts('javascript:alert(1)')).toBe(false);
    expect(accepts('javascript://example.com/%0aalert(1)')).toBe(false);
    expect(accepts('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(accepts('ftp://example.com/file')).toBe(false);
  });

  it('rejects links with no scheme', () => {
    expect(accepts('example.com')).toBe(false);
    expect(accepts('//example.com/demo')).toBe(false);
  });

  it('rejects leading whitespace or control characters before the scheme', () => {
    expect(accepts(' https://example.com')).toBe(false);
    expect(accepts('\u0001https://example.com')).toBe(false);
  });
});
