import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  envFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { extractAllStyles } = await vite.ssrLoadModule('/services/extractorService.ts');
const urls = ['/', '/about', '/contact', '/pricing'].map(path => 'https://example.org' + path);

for (const pages of [urls.slice(0, 1), urls]) {
  test(`failed HTML skips all screenshots for ${pages.length} supplied URL(s)`, async t => {
    const calls = t.mock.method(globalThis, 'fetch', async () =>
      new Response(null, { status: 503, statusText: 'Unavailable' }));
    await assert.rejects(extractAllStyles(pages), {
      message: 'Failed to fetch URL: Unavailable (status: 503)',
    });
    const screenshots = calls.mock.calls.filter(call => String(call.arguments[0]).startsWith('/api/screenshot'));
    assert.equal(screenshots.length, 0);
  });
}

test('successful HTML retains manual screenshot order', async t => {
  const original = globalThis.DOMParser;
  t.after(() => { globalThis.DOMParser = original; });
  globalThis.DOMParser = class {
    parseFromString() { return { querySelectorAll: () => [] }; }
  } as unknown as typeof DOMParser;
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.startsWith('/api/screenshot')
      ? new Response('image', { headers: { 'Content-Type': 'image/png' } })
      : new Response('<html></html>'));
  const result = await extractAllStyles(urls);
  for (const screenshot of result.screenshots) URL.revokeObjectURL(screenshot.url);
  assert.deepEqual(result.screenshots.map(({ label }) => label),
    urls.map(url => 'Full Page: ' + new URL(url).pathname));
});
