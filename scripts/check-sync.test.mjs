import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-sync.mjs', import.meta.url));
const url = 'https://yoavmorami.com/';
const home = '<link rel="canonical" href="' + url + '">' +
  '<meta property="og:url" content="' + url + '">' +
  '<link rel="alternate" type="application/rss+xml" title="RSS" href="' + url + 'rss.xml">';

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'site-compare-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const a = join(root, 'github'), b = join(root, 'sites');
  for (const dir of ['content', 'static', 'src', 'dist']) mkdirSync(join(a, dir), {recursive:true});
  for (const name of ['package.json', 'package-lock.json', 'build.mjs', 'config.js',
    'content/about.md', 'src/style.scss', 'dist/404.html', 'dist/site.css', 'dist/photo.jpg']) {
    writeFileSync(join(a, name), name);
  }
  writeFileSync(join(a, 'dist/index.html'), home);
  writeFileSync(join(a, 'dist/sitemap.xml'), '<urlset><url><loc>' + url + '</loc></url></urlset>');
  writeFileSync(join(a, 'dist/rss.xml'), '<rss><channel><link>' + url + '</link></channel></rss>');
  cpSync(a, b, {recursive:true});
  mkdirSync(join(b, '.openai'));
  writeFileSync(join(b, '.openai/hosting.json'), '{}');
  const run = (...args) => spawnSync(process.execPath, [script, a, b, ...args], {encoding:'utf8'});
  return {a, b, run};
}

test('matching releases ignore hosting metadata', t => {
  const {run} = setup(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

test('reports changed source, including in source-only mode', t => {
  const {b,run} = setup(t);
  writeFileSync(join(b, 'content/about.md'), 'different');
  for (const result of [run(),run('--source-only')]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Different: content\/about.md/);
  }
});

test('reports extra, missing and changed binary output together', t => {
  const {b,run} = setup(t);
  writeFileSync(join(b, 'dist/photo.jpg'), Buffer.from([0,255,1]));
  rmSync(join(b, 'dist/site.css'));
  writeFileSync(join(b, 'dist/stale.html'), 'stale');
  assert.equal(run('--source-only').status, 0);
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Different: dist\/photo.jpg/);
  assert.match(result.stderr, /Sites only: dist\/stale.html/);
  assert.match(result.stderr, /GitHub only: dist\/site.css/);
});

for (const [file,value] of [['index.html', home.replace(url, 'https://www.yoavmorami.com/')],
  ['sitemap.xml','<urlset/>'], ['rss.xml','<rss/>']]) {
  test('rejects identical but incorrect ' + file, t => {
    const {a,b,run} = setup(t);
    for (const root of [a,b]) writeFileSync(join(root, 'dist', file), value);
    assert.equal(run().status, 1);
  });
}

test('rejects incorrect Open Graph and RSS discovery metadata', t => {
  const {a, b, run} = setup(t);
  for (const tag of ['og:url', 'application/rss+xml']) {
    for (const root of [a, b]) writeFileSync(join(root, 'dist/index.html'), home.replace(tag, 'invalid'));
    assert.match(run().stderr, /metadata URL/);
  }
});

test('checks each published post against its feed link and GUID', t => {
  const {a, b, run} = setup(t);
  const post = url + 'posts/example/';
  for (const root of [a, b]) {
    mkdirSync(join(root, 'dist/posts/example'), {recursive:true});
    writeFileSync(join(root, 'dist/posts/example/index.html'),
      home.replaceAll(url, post).replace(post + 'rss.xml', url + 'rss.xml'));
    writeFileSync(join(root, 'dist/sitemap.xml'),
      '<urlset><url><loc>' + url + '</loc></url><url><loc>' + post + '</loc></url></urlset>');
  }
  assert.match(run().stderr, /item count/);
  for (const guid of [post, url]) {
    for (const root of [a, b]) writeFileSync(join(root, 'dist/rss.xml'),
      '<rss><channel><link>' + url + '</link><item><link>' + post +
      '</link><guid>' + guid + '</guid></item></channel></rss>');
    assert.equal(run().status, guid === post ? 0 : 1);
  }
});
