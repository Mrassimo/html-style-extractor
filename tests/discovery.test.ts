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
const { discoverImportantPages } = await vite.ssrLoadModule('/services/pageDiscoveryService.ts');
const url = 'https://example.org/';
const original = globalThis.DOMParser;
after(() => { globalThis.DOMParser = original; });
globalThis.DOMParser = class {
  parseFromString(title: string) { return { title, querySelectorAll: () => [] }; }
} as unknown as typeof DOMParser;

for (const scenario of ['same', 'failure', 'different', 'manual', 'redirect', 'unreadable']) {
  test(scenario, async t => {
    const requests: string[] = [];
    const pages = scenario === 'manual' ? [url, url + 'about']
      : [scenario === 'different' ? 'example.org/' : url];
    t.mock.method(globalThis, 'fetch', async (input: string) => {
      if (input.startsWith('/api/screenshot')) return new Response(null, { status: 503 });
      requests.push(input);
      const response = new Response('page ' + requests.length);
      if (requests.length === 1) {
        if (scenario === 'failure') return new Response(null, { status: 503 });
        if (scenario === 'redirect') Object.defineProperty(response, 'redirected', { value: true });
        if (scenario === 'unreadable') await response.text();
      }
      return response;
    });
    const result = await extractAllStyles(pages);
    const expected = scenario === 'same' || scenario === 'manual' ? 1 : 2;
    assert.equal(requests.length, expected);
    assert.equal(result.pageTitle, 'page ' + expected);
    if (scenario === 'different') assert.notEqual(requests[0], requests[1]);
    if (scenario === 'same') {
      assert.equal((await extractAllStyles(pages)).pageTitle, 'page 2');
      assert.deepEqual(await discoverImportantPages(url), [url]);
    }
  });
}
