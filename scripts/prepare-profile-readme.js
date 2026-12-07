import { lookup } from 'node:dns';
import { writeFile } from 'node:fs/promises';
import { Agent, get } from 'node:https';
import { setTimeout as delay } from 'node:timers/promises';
import { contacts, profileMarkup } from '../src/design/composition.js';
import { unavailableSvg } from '../src/github/render.js';

const [engine, outputFile] = process.argv.slice(2);
const snake = 'https://raw.githubusercontent.com/neel-parmar-21/neel-parmar-21/output';
const svgNames = [
  'hero', 'introduction', 'toolkit', 'interests', 'progress', 'timeline', 'philosophy', 'footer', 'footer-status',
  ...contacts.map(([asset]) => `contacts/${asset}`),
];
const REQUEST_TIMEOUT_MS = 30_000;
const RETRY_DELAYS_MS = [1_000, 2_000];
const CONCURRENCY = 2;
const ADDRESS_ORDERS = ['verbatim', 'ipv4first', 'ipv6first'];
const TRANSIENT_CODES = new Set([
  'ABORT_ERR', 'EAI_AGAIN', 'ENOTFOUND', 'ETIMEDOUT', 'EAFNOSUPPORT', 'EADDRNOTAVAIL', 'ENETDOWN', 'ENETUNREACH',
  'EHOSTDOWN', 'EHOSTUNREACH', 'ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'EPIPE',
  'ERR_STREAM_PREMATURE_CLOSE',
]);

async function verifySvg({ url, stats }, agent, order) {
  // The deadline starts before DNS lookup and also bounds the response body.
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await new Promise((resolve, reject) => {
    get(url, {
      agent,
      signal,
      headers: { 'accept-encoding': 'identity' },
      autoSelectFamily: true,
      autoSelectFamilyAttemptTimeout: 500,
      lookup: (hostname, options, callback) => lookup(hostname, { ...options, order }, callback),
    }, resolve).once('error', reject);
  });
  const status = response.statusCode;
  if (status < 200 || status >= 300) {
    response.destroy();
    throw Object.assign(new Error(`Expected an SVG image. HTTP ${status}.`), { status });
  }
  if (!response.headers['content-type']?.startsWith('image/svg+xml')) {
    response.destroy();
    throw new Error(`Expected image/svg+xml. Received ${response.headers['content-type'] ?? 'no content type'}.`);
  }
  response.setEncoding('utf8');
  let body = '';
  for await (const chunk of response) body += chunk;
  if (!/^(?:<\?xml[^>]*>\s*)?<svg\b/.test(body.trimStart())) {
    throw new Error('The response body is not an SVG image.');
  }
  if (stats && !['live', 'snapshot'].includes(response.headers['x-stats-source'])) {
    throw new Error('The statistics endpoint did not return live or validated snapshot data.');
  }
}

function isTransient(error) {
  return TRANSIENT_CODES.has(error.code) ||
    [408, 429, 500, 502, 503, 504].includes(error.status) ||
    (error instanceof AggregateError && error.errors.some(isTransient));
}

function describeError(error) {
  if (error.code === 'ABORT_ERR') return '30-second request deadline exceeded.';
  return [error.code, error.message].filter(Boolean).join(' ');
}

async function verifyWithRetries(endpoint, agent, position) {
  for (const [index, order] of ADDRESS_ORDERS.entries()) {
    console.log(`${position} ${endpoint.url} (attempt ${index + 1}/${ADDRESS_ORDERS.length})`);
    try {
      await verifySvg(endpoint, agent, order);
      console.log(`${position} OK ${endpoint.url}`);
      return;
    } catch (error) {
      const wait = RETRY_DELAYS_MS[index];
      if (wait === undefined || !isTransient(error)) throw error;
      console.log(`${position} Retry in ${wait / 1_000}s: ${describeError(error)}`);
      await delay(wait);
    }
  }
}

async function verifyAll(endpoints) {
  const agent = new Agent({ keepAlive: true, maxSockets: CONCURRENCY, maxFreeSockets: CONCURRENCY });
  const failures = [];
  let next = 0;
  async function worker() {
    while (next < endpoints.length) {
      const index = next++;
      const endpoint = endpoints[index];
      const position = `[${index + 1}/${endpoints.length}]`;
      try {
        await verifyWithRetries(endpoint, agent, position);
      } catch (error) {
        const reason = describeError(error);
        failures.push({ index, url: endpoint.url, reason });
        console.error(`${position} FAILED ${endpoint.url}: ${reason}`);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    agent.destroy();
  }
  if (failures.length) {
    const details = failures.sort((a, b) => a.index - b.index)
      .map(({ url, reason }) => `- ${url}: ${reason}`).join('\n');
    throw new Error(`Verified ${endpoints.length - failures.length}/${endpoints.length} endpoints. Failed URLs:\n${details}`);
  }
}

async function prepare() {
  if (!outputFile) throw new Error('Usage: node scripts/prepare-profile-readme.js <https-origin|--draft> <output-file>');
  if (engine === '--draft') {
    const previewRoot = '../neel-readme-engine';
    await writeFile(new URL('../preview/stats-unavailable.svg', import.meta.url), unavailableSvg());
    const markup = profileMarkup({
      assets: `${previewRoot}/public/assets`, stats: `${previewRoot}/preview/stats-unavailable.svg`,
      statsStatic: `${previewRoot}/preview/stats-unavailable.svg`, snake: `${previewRoot}/preview/snake`,
    });
    await writeFile(outputFile, `<!-- Local review draft. Generate the publication version after deployment. -->\n${markup}`);
    return;
  }
  const url = new URL(engine);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use the verified HTTPS deployment origin.');
  }
  const assets = `${url.origin}/assets`;
  const stats = `${url.origin}/api/stats`;
  const statsStatic = `${stats}?motion=off`;
  await verifyAll([
    ...svgNames.flatMap((name) => [
      { url: `${assets}/${name}.svg` },
      { url: `${assets}/static/${name}.svg` },
    ]),
    { url: stats, stats: true },
    { url: statsStatic, stats: true },
    ...['', '-dark', '-static', '-dark-static'].map((suffix) => ({
      url: `${snake}/github-contribution-grid-snake${suffix}.svg`,
    })),
  ]);
  await writeFile(outputFile, profileMarkup({ assets, stats, statsStatic, snake }));
  console.log(`Wrote ${outputFile}`);
}

try {
  await prepare();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
