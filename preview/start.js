import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { profileMarkup } from '../src/design/composition.js';
import { serveStats } from '../api/stats.js';
import { renderActivity } from '../src/github/render.js';
import { sampleStats } from '../tests/fixture.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.argv[2] ?? 4173);
const page = (await readFile(resolve(root, 'preview/index.html'), 'utf8')).replace('<!--PROFILE-->', profileMarkup({
  assets: '/assets', stats: '/api/stats', statsStatic: '/api/stats?motion=off', snake: '/preview/snake',
}));
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
};

const statImages = new Map();

async function statsResponse(url) {
  if (!['', '?motion=off'].includes(url.search)) return new Response('Invalid statistics options.', { status: 400 });
  const existing = statImages.get(url.search);
  if (existing && existing.expires > Date.now()) return existing.response.clone();
  const live = await serveStats(new Request(url), {
    token: process.env.GH_READ_TOKEN, repository: process.env.STATS_SNAPSHOT_REPOSITORY,
  });
  const response = live.headers.get('x-stats-source') !== 'unavailable' ? live
    : new Response(renderActivity(sampleStats(), { source: 'demo', motion: !url.search }), {
      headers: { 'content-type': contentTypes['.svg'], 'x-stats-source': 'preview-sample' },
    });
  statImages.set(url.search, { expires: Date.now() + 60_000, response: response.clone() });
  return response;
}

createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(request.method === 'HEAD' ? undefined : page);
      return;
    }
    if (url.pathname === '/api/stats') {
      const image = await statsResponse(url);
      response.writeHead(image.status, Object.fromEntries(image.headers));
      response.end(request.method === 'HEAD' ? undefined : Buffer.from(await image.arrayBuffer()));
      return;
    }
    const directory = url.pathname.startsWith('/assets/') ? resolve(root, 'public/assets') : resolve(root, 'preview');
    const path = resolve(directory, decodeURIComponent(url.pathname.replace(/^\/(assets|preview)\//, '')));
    const isAsset = url.pathname.startsWith('/assets/') && extname(path) === '.svg';
    const isPreview = ['/preview/styles.css', '/preview/preview.js'].includes(url.pathname)
      || (url.pathname.startsWith('/preview/snake/') && extname(path) === '.svg');
    if ((!isAsset && !isPreview) || !path.startsWith(directory + sep)) {
      response.writeHead(404).end();
      return;
    }
    const file = await readFile(path);
    response.writeHead(200, { 'content-type': contentTypes[extname(path)], 'content-length': file.length });
    response.end(request.method === 'HEAD' ? undefined : file);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`README preview at http://127.0.0.1:${port}`));
