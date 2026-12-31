import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Button } from '../src/components/ui';

it('renders link buttons used by Settings without a Slot error', () => {
  const html = renderToStaticMarkup(
    createElement(
      Button,
      { asChild: true },
      createElement('a', { href: '/api/backup' }, 'Download backup'),
    ),
  );
  expect(html).toContain('href="/api/backup"');
  expect(html).toContain('button-secondary');
  expect(html).toContain('Download backup');
});
it('keeps a busy indicator inside the slotted element', () => {
  const html = renderToStaticMarkup(
    createElement(
      Button,
      { asChild: true, busy: true },
      createElement('a', { href: '/file' }, 'Download'),
    ),
  );
  expect(html).toMatch(/<a[^>]*>.*<svg.*Download<\/a>/);
});
