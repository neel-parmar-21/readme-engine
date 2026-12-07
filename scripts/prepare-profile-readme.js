import { writeFile } from 'node:fs/promises';
import { profileMarkup } from '../src/design/composition.js';
import { unavailableSvg } from '../src/github/render.js';

const [engine, outputFile] = process.argv.slice(2);
const snake = 'https://raw.githubusercontent.com/neel-parmar-21/neel-parmar-21/output';
const svgNames = ['hero', 'introduction', 'toolkit', 'interests', 'progress', 'timeline', 'philosophy', 'footer', 'footer-status'];

async function verifySvg(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/svg+xml') ||
      !(await response.text()).trimStart().match(/^(?:<\?xml[^>]*>\s*)?<svg\b/)) {
    throw new Error(`Expected an SVG image at ${url}.`);
  }
  return response.headers.get('x-stats-source');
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
  for (const name of svgNames) {
    await Promise.all([verifySvg(`${assets}/${name}.svg`), verifySvg(`${assets}/static/${name}.svg`)]);
  }
  const [statsSource, staticSource] = await Promise.all([
    verifySvg(stats),
    verifySvg(statsStatic),
    ...['github', 'linkedin', 'email'].map((name) => verifySvg(`${assets}/contacts/${name}.svg`)),
    ...['github', 'linkedin', 'email'].map((name) => verifySvg(`${assets}/static/contacts/${name}.svg`)),
    verifySvg(`${snake}/github-contribution-grid-snake.svg`),
    verifySvg(`${snake}/github-contribution-grid-snake-static.svg`),
  ]);
  if (![statsSource, staticSource].every((source) => ['live', 'snapshot'].includes(source))) {
    throw new Error('The deployment needs live or validated snapshot statistics.');
  }
  await writeFile(outputFile, profileMarkup({ assets, stats, statsStatic, snake }));
}

try {
  await prepare();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
