import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import config from '../config.js';

const inputs = ['build.mjs', 'config.js', 'package.json', 'package-lock.json', 'content', 'src', 'static'];
const origin = config.url;

function snapshot(root, paths) {
  const files = new Map();
  function visit(path) {
    const entry = lstatSync(path);
    if (entry.isDirectory()) {
      for (const name of readdirSync(path).sort()) visit(join(path, name));
    } else if (entry.isFile()) {
      const key = relative(root, path).split(sep).join('/');
      files.set(key, createHash('sha256').update(readFileSync(path)).digest('hex'));
    } else {
      throw Error('Unexpected link or special file at ' + path);
    }
  }
  for (const name of paths) visit(join(root, name));
  return files;
}

function compare(left, right) {
  const differences = [];
  for (const name of new Set([...left.keys(), ...right.keys()])) {
    if (!left.has(name)) differences.push('Sites only: ' + name);
    else if (!right.has(name)) differences.push('GitHub only: ' + name);
    else if (left.get(name) !== right.get(name)) differences.push('Different: ' + name);
  }
  if (differences.length) throw Error(differences.join('\n'));
}

function checkUrls(root, files) {
  const read = name => readFileSync(join(root, name), 'utf8');
  const sitemap = read('dist/sitemap.xml');
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  const routes = [];
  for (const file of files.keys()) {
    if (!file.endsWith('/index.html')) continue;
    const url = origin + file.slice('dist'.length, -'index.html'.length);
    const html = read(file);
    const tags = [
      [/<link rel="canonical" href="([^"]+)">/g, url],
      [/<meta property="og:url" content="([^"]+)">/g, url],
      [/<link rel="alternate" type="application\/rss\+xml" [^>]*href="([^"]+)">/g, origin + '/rss.xml']
    ];
    for (const [pattern, expected] of tags) {
      const found = [...html.matchAll(pattern)];
      if (found.length !== 1 || found[0][1] !== expected) {
        throw Error('Expected one metadata URL ' + expected + ' in ' + file);
      }
    }
    routes.push(url);
  }
  if (!routes.includes(origin + '/') || routes.sort().join('\n') !== urls.sort().join('\n')) {
    throw Error('Sitemap and generated page URLs differ');
  }
  const feed = read('dist/rss.xml');
  const posts = routes.filter(url => url.startsWith(origin + '/posts/'));
  const [channel, ...items] = feed.split('<item>');
  if (!channel.includes('<link>' + origin + '/</link>') || items.length !== posts.length) {
    throw Error('RSS channel or item count differs from generated pages');
  }
  const remaining = new Set(posts);
  for (const item of items) {
    const link = item.match(/<link>(.*?)<\/link>/)?.[1];
    const guid = item.match(/<guid>(.*?)<\/guid>/)?.[1];
    if (link !== guid || !remaining.delete(link)) throw Error('Invalid or duplicate RSS item URL');
  }
  for (const file of ['dist/404.html', 'dist/site.css', 'dist/photo.jpg']) {
    if (!files.has(file)) throw Error('Missing ' + file);
  }
}

try {
  const [github, sites, mode, ...extra] = process.argv.slice(2);
  if (!github || !sites || extra.length || (mode && mode !== '--source-only')) {
    throw Error('Usage: node scripts/check-sync.mjs GITHUB_ROOT SITES_ROOT [--source-only]');
  }
  const a = realpathSync(github), b = realpathSync(sites);
  if (a === b) throw Error('Provide two separate checkouts');
  const source = snapshot(a, inputs);
  compare(source, snapshot(b, inputs));
  console.log('Matching source files:', source.size);
  if (mode === '--source-only') {
    console.log('Output not checked');
  } else {
    const output = snapshot(a, ['dist']);
    compare(output, snapshot(b, ['dist']));
    checkUrls(a, output);
    console.log('Matching output files:', output.size, 'with consistent canonical URLs');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
