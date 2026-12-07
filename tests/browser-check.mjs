// Run against a separate Chromium process with remote debugging enabled.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const [preview = 'http://127.0.0.1:4173', debuggerOrigin = 'http://127.0.0.1:9337', screenshots] = process.argv.slice(2);
const targets = await (await fetch(`${debuggerOrigin}/json/list`)).json();
const page = targets.find(({ type, url }) => type === 'page' && url === 'about:blank')
  ?? targets.find(({ type }) => type === 'page');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener('message', ({ data }) => {
  const { id, result, error } = JSON.parse(data);
  if (!pending.has(id)) return;
  const { resolve, reject } = pending.get(id);
  pending.delete(id);
  if (error) reject(new Error(error.message));
  else resolve(result);
});

function command(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const data = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (data.exceptionDetails) throw new Error(data.exceptionDetails.exception?.description ?? data.exceptionDetails.text);
  return data.result.value;
}

async function navigate(url) {
  await command('Page.navigate', { url });
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`).catch(() => false)) return;
    await setTimeout(50);
  }
  throw new Error(`Browser load timed out: ${url}`);
}

async function capture(clip) {
  const { data } = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
  return data;
}

async function shinePixels(before, after, regions) {
  return evaluate(`(async () => {
    const pixels = async (base64) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height);
    };
    const [first, last] = await Promise.all(${JSON.stringify([before, after])}.map(pixels));
    return ${JSON.stringify(regions)}.map(({ x, y, width, height }) => {
      let count = 0;
      for (let row = y; row < y + height; row++) {
        for (let column = x; column < x + width; column++) {
          const index = (row * first.width + column) * 4;
          if (first.data[index] > 115 && last.data[index] - first.data[index] >= 35) count++;
        }
      }
      return count;
    });
  })()`);
}

try {
  if (screenshots) await mkdir(screenshots, { recursive: true });
  for (const width of [320, 390, 391, 768, 1440]) {
    await command('Emulation.setDeviceMetricsOverride', {
      width, height: 960, deviceScaleFactor: 1, mobile: false,
    });
    for (const [theme, motion] of [['light', 'no-preference'], ['dark', 'reduce']]) {
      await command('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: motion },
      ] });
      await navigate(`${preview}/?qa=${width}-${theme}`);
      const actual = await evaluate(`(async () => {
        const images = [...document.querySelectorAll('.readme img')];
        await Promise.all(images.map(image => image.decode()));
        const contacts = [...document.querySelectorAll('.readme a img')];
        const [linkedin, email] = contacts.map(image => image.getBoundingClientRect());
        const sections = [...document.querySelectorAll('.readme p')];
        const bounds = sections.map(section => section.getBoundingClientRect());
        const panel = bounds.at(-1);
        return {
          images: images.map(image => image.currentSrc),
          sectionImageCounts: sections.map(section => section.querySelectorAll('img').length),
          sectionGaps: bounds.slice(1).map((section, index) => section.top - bounds[index].bottom),
          links: [...document.querySelectorAll('.readme a')].map(link => link.href),
          toolkitIncludesGitHub: !!images.find(image => image.currentSrc.endsWith('/toolkit.svg'))?.alt.includes('GitHub'),
          contactGap: Math.abs(email.left - linkedin.right),
          sameRow: linkedin.top === email.top,
          equalWidth: linkedin.width === email.width,
          fullWidth: Math.abs(linkedin.left - panel.left) < 1 && Math.abs(email.right - panel.right) < 1,
          contactArtworkWidths: contacts.map(image => image.naturalWidth),
          broken: images.filter(image => !image.naturalWidth || !image.alt).length,
          overflow: document.documentElement.scrollWidth > innerWidth,
          disclosure: !!document.querySelector('.readme details'),
          background: getComputedStyle(document.body).backgroundColor,
        };
      })()`);
      assert.equal(actual.images.length, 13);
      assert.deepEqual(actual.sectionImageCounts, [1, 1, 1, 1, 3, 1, 1, 4]);
      assert.ok(actual.sectionGaps.every(gap => Math.abs(gap - 16) < 1));
      assert.equal(actual.images.filter((url) => url.includes('/preview/snake/')).length, 1);
      assert.equal(actual.images.filter((url) => url.includes('/assets/static/')).length, motion === 'reduce' ? 11 : 0);
      assert.equal(actual.images.find((url) => url.includes('/api/stats')).endsWith('?motion=off'), motion === 'reduce');
      assert.equal(actual.broken, 0);
      assert.equal(actual.overflow, false);
      assert.equal(actual.disclosure, false);
      assert.deepEqual(actual.links, ['https://www.linkedin.com/in/neelparmar21', 'https://mail.google.com/mail/?tf=cm&to=neel.parmar.cg%40gmail.com']);
      assert.ok(actual.toolkitIncludesGitHub);
      assert.ok(actual.sameRow && actual.equalWidth && actual.fullWidth && actual.contactGap < 1);
      assert.deepEqual(actual.contactArtworkWidths, [450, 450]);
      assert.equal(actual.background, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(13, 17, 23)');
      console.log(`PASS ${width}px ${theme} ${motion}: eight spaced sections, one snake, two full-width contact panels`);
      if (screenshots && ((width === 390 && theme === 'light') || (width === 1440 && theme === 'dark'))) {
        const height = await evaluate('document.documentElement.scrollHeight');
        const image = await capture({ x: 0, y: 0, width, height, scale: 1 });
        await writeFile(join(screenshots, width === 390 ? 'mobile.png' : 'desktop.png'), Buffer.from(image, 'base64'));
      }
    }
  }

  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await navigate(`${preview}/`);
  const controls = await evaluate(`(() => {
    const width = document.getElementById('viewport');
    const theme = document.getElementById('theme');
    width.value = '390px';
    width.dispatchEvent(new Event('change'));
    theme.value = 'dark';
    theme.dispatchEvent(new Event('change'));
    const first = document.querySelector('.readme a');
    first.focus();
    return [document.querySelector('.viewport').clientWidth, document.documentElement.dataset.theme, document.activeElement === first];
  })()`);
  assert.deepEqual(controls, [390, 'dark', true]);

  await navigate(`${preview}/?qa=embedded-motion`);
  const hero = await evaluate(`(() => {
    const image = document.querySelector('.readme img');
    const { left, top, width, height } = image.getBoundingClientRect();
    return { x: left, y: top, width, height, scale: 1 };
  })()`);
  const firstFrame = await capture(hero);
  await setTimeout(1150);
  assert.notEqual(await capture(hero), firstFrame, 'Motion must render inside an image element.');

  await navigate(`${preview}/assets/timeline.svg`);
  const timeline = await evaluate(`(() => {
    const root = document.documentElement;
    const node = root.querySelector('#track-clip').parentNode.parentNode.querySelector('g[clip-path] circle[cx="86"]');
    const milestones = [...root.querySelectorAll('circle[r="7"]')];
    root.pauseAnimations();
    return [0, .07, .285, .5, .715, .93, 1].map(portion => {
      root.setCurrentTime(7.4 * portion);
      const positions = [node.getBoundingClientRect().left, Number(getComputedStyle(milestones[Math.min(4, Math.max(0, Math.round((portion - .07) / .215)))]).opacity)];
      return positions;
    });
  })()`);
  assert.ok(timeline[5][0] - timeline[1][0] > 680, 'The light must travel along the connecting line.');
  assert.ok(Math.abs(timeline[6][0] - timeline[0][0]) < 1, 'The line highlight must wrap.');
  assert.ok(timeline.slice(1, 6).every(([, opacity]) => opacity > .9), 'Milestone pulses must track the traveling node.');
  console.log('PASS preview controls, embedded hero motion, and timeline travel, wrap, and all five synchronized pulses');

  for (const asset of [
    '/assets/footer-status.svg', '/assets/contacts/linkedin.svg',
    '/assets/contacts/email.svg', '/api/stats', '/preview/snake/github-contribution-grid-snake.svg',
  ]) {
    await navigate(`${preview}${asset}`);
    assert.equal(await evaluate(`document.documentElement.querySelector(':scope > rect')?.getAttribute('fill') === '#09090A' &&
      !document.documentElement.querySelector('svg')`), true, asset);
  }

  for (const suffix of ['', '?motion=off']) {
    await navigate(`${preview}/api/stats${suffix}`);
    const legend = await evaluate(`(() => {
      const entries = [...document.querySelectorAll('.language-entry')];
      return {
        count: entries.length,
        weeks: document.querySelectorAll('.contribution-week').length,
        includesWeeklySweep: !!document.querySelector('#week-light'),
        hasMotion: !!document.querySelector('animate, animateTransform'),
        aligned: entries.every(entry => {
          const [swatch, label, share] = [...entry.children].map(node => node.getBoundingClientRect());
          return swatch.right < label.left && label.right < share.left
            && label.top < share.bottom && share.top < label.bottom;
        }),
      };
    })()`);
    assert.ok(legend.count > 0 && legend.count <= 6 && legend.aligned);
    assert.equal(legend.hasMotion, !suffix);
    if (legend.weeks) {
      assert.equal(legend.weeks, 53);
      assert.equal(legend.includesWeeklySweep, !suffix);
    }
  }
  console.log('PASS language markers, labels and percentages are separated in both statistics modes');

  for (const [asset, selector, count] of [
    ['introduction', '#workspace-scene', 1],
    ['toolkit', '.toolkit-mark', 8],
    ['timeline', '.milestone-art', 5],
    ['philosophy', '.mindset-icon', 4],
  ]) {
    for (const variant of ['', 'static/']) {
      await navigate(`${preview}/assets/${variant}${asset}.svg`);
      const drawings = await evaluate(`(() => {
        const root = document.documentElement;
        return [...root.querySelectorAll(${JSON.stringify(selector)})].map(drawing => {
          const image = root.getBoundingClientRect();
          const bounds = drawing.getBoundingClientRect();
          return {
            motion: !!drawing.querySelector('animate, animateTransform'),
            visible: bounds.width > 5 && bounds.height > 5 && bounds.left >= image.left
              && bounds.top >= image.top && bounds.right <= image.right && bounds.bottom <= image.bottom,
          };
        });
      })()`);
      assert.equal(drawings.length, count, `${asset} illustration count`);
      assert.ok(drawings.every(drawing => drawing.visible && drawing.motion === !variant), `${asset} ${variant} illustration bounds and motion`);
    }
  }
  console.log('PASS all dimensional drawings fit and have motion-free equivalents');

  await navigate(`${preview}/assets/toolkit.svg`);
  const toolkit = await evaluate(`(() => {
    const root = document.documentElement;
    const marks = [...root.querySelectorAll('.toolkit-mark')];
    const labels = [...root.querySelectorAll('.toolkit-label')].map(node => node.getBoundingClientRect());
    const baseline = marks.map(node => node.parentNode.getCTM().e);
    root.pauseAnimations();
    const poses = [0, 1.15, 2.3, 3.45, 4.6].map(time => {
      root.setCurrentTime(time);
      return marks.map(node => ({ top: node.getBoundingClientRect().top, tilt: node.querySelector('g').getCTM().b }));
    });
    return {
      aligned: baseline.every((x, index) => x === baseline[index % 4]),
      rowGap: Math.min(...poses.flatMap(pose => pose.slice(4).map(({ top }) => top)))
        - Math.max(...labels.slice(0, 4).map(({ bottom }) => bottom)),
      lift: poses[0][0].top - poses[2][0].top,
      tilt: Math.abs(poses[0][0].tilt - poses[2][0].tilt),
    };
  })()`);
  assert.ok(toolkit.aligned && toolkit.rowGap > 15, 'The toolkit rows must align and leave space for the second row to move.');
  assert.ok(toolkit.lift > 17 && toolkit.tilt > .2, 'Toolkit marks must visibly lift and tilt.');
  console.log('PASS toolkit columns align and logo motion clears the labels');

  for (const variant of ['', 'static/']) {
    await navigate(`${preview}/assets/${variant}interests.svg`);
    const interests = await evaluate(`({
      labels: [...document.querySelectorAll('.interest-label')].filter(label => label.getBoundingClientRect().width > 0)
        .map(label => label.getAttribute('aria-label')),
      icons: [...document.querySelectorAll('.interest-label')].map(entry => {
        const [icon, label] = entry.children;
        const mark = icon.getBoundingClientRect();
        const text = label.getBoundingClientRect();
        return {
          path: icon.querySelector('path').getAttribute('d'),
          spaced: icon.matches('.interest-icon') && mark.width > 10 && text.left - mark.right > 12
            && mark.top < text.bottom && text.top < mark.bottom && text.right < 900,
          motion: !!icon.querySelector('animate'),
        };
      }),
      illustrations: !!document.querySelector('image, polygon, polyline, ellipse, .interest-scene'),
    })`);
    assert.deepEqual(interests.labels, ['full-stack', 'artificial intelligence', 'problem-solving', 'app development']);
    assert.equal(new Set(interests.icons.map(icon => icon.path)).size, 4);
    assert.ok(interests.icons.every(icon => icon.spaced && icon.motion === !variant));
    assert.equal(interests.illustrations, false);

    for (const contact of ['linkedin', 'email']) {
      await navigate(`${preview}/assets/${variant}contacts/${contact}.svg`);
      const icon = await evaluate(`(() => {
        const mark = document.querySelector('.contact-icon');
        return { visible: mark.getBoundingClientRect().width >= 20, motion: !!mark.querySelector('animateTransform') };
      })()`);
      assert.deepEqual(icon, { visible: true, motion: !variant });
    }
  }
  console.log('PASS interest and contact icons render in each variant');

  await navigate(`${preview}/assets/hero.svg`);
  assert.equal(await evaluate(`!!document.querySelector('#code-face') &&
    !document.querySelector('pattern, #halo, [d^="M826 109"]')`), true);

  async function frame(second, clip) {
    await evaluate(`document.documentElement.pauseAnimations(); document.documentElement.setCurrentTime(${second})`);
    return capture({ ...clip, scale: 1 });
  }

  const heroHeight = await evaluate('document.documentElement.viewBox.baseVal.height');
  const background = { x: 0, y: heroHeight - 22, width: 900, height: 16 };
  const beforeBackground = await frame(0, background);
  const afterBackground = await frame(5.78, background);
  assert.equal(beforeBackground, afterBackground, 'The graphite background must remain still.');

  for (const section of ['hero', 'introduction', 'toolkit', 'interests', 'progress', 'timeline', 'philosophy', 'footer']) {
    await navigate(`${preview}/assets/${section}.svg`);
    const sweepDuration = section === 'hero' ? 4.8 : 4;
    const artwork = await evaluate(`(() => {
      const root = document.documentElement;
      root.pauseAnimations();
      return {
        flat: root.querySelector(':scope > rect')?.getAttribute('fill') === '#09090A' && !root.querySelector('svg'),
        halo: !!root.querySelector('filter'),
        regions: [...root.querySelectorAll('.heading-shine')].map(node => {
          const { left, top, right, bottom } = node.getBoundingClientRect();
          const gradient = root.querySelector(node.getAttribute('fill').slice(4, -1));
          const animation = gradient.querySelector('animateTransform');
          root.setCurrentTime(0);
          const initial = gradient.gradientTransform.animVal.getItem(0).matrix.e;
          root.setCurrentTime(.72);
          const displacement = Math.abs(gradient.gradientTransform.animVal.getItem(0).matrix.e - initial);
          return { x: Math.floor(left), y: Math.floor(top), right: Math.ceil(right),
            bottom: Math.ceil(bottom), displacement,
            animated: animation?.getAttribute('repeatCount') === 'indefinite' && Number.parseFloat(animation.getAttribute('dur')) === ${sweepDuration} };
        }),
      };
    })()`);
    assert.equal(artwork.flat, true);
    assert.equal(artwork.halo, false);
    const sequential = section === 'philosophy';
    assert.equal(artwork.regions.length, sequential ? 4 : 2);
    assert.ok(artwork.regions.every(({ animated, displacement, y }) => animated && displacement > .25 && y > 52),
      `${section} reflections must move at medium speed and be limited to main heading lines.`);

    const x = Math.min(...artwork.regions.map((region) => region.x));
    const y = Math.min(...artwork.regions.map((region) => region.y));
    const clip = { x, y, width: Math.max(...artwork.regions.map((region) => region.right)) - x,
      height: Math.max(...artwork.regions.map((region) => region.bottom)) - y };
    const regions = artwork.regions.map((region) => ({
      x: region.x - x, y: region.y - y, width: region.right - region.x, height: region.bottom - region.y,
    }));
    await evaluate(`document.querySelectorAll('.heading-shine').forEach(node => node.style.visibility = 'hidden')`);
    const baseline = await frame(0, clip);
    await evaluate(`document.querySelectorAll('.heading-shine').forEach(node => node.style.removeProperty('visibility'))`);
    const counts = [];
    if (sequential) {
      for (const [index, region] of regions.entries()) {
        const peak = await frame((4 - index) % 4 * sweepDuration / 4, clip);
        counts.push(...await shinePixels(baseline, peak, [region]));
      }
    } else {
      counts.push(...await shinePixels(baseline, await frame(0, clip), regions));
    }
    assert.ok(counts.every((count) => count > 350), `${section} needs a visible shine on every heading line: ${counts}`);
    console.log(`PASS ${section} shine raises brightness by at least 35 levels on ${counts.join(', ')} pixels per line or word`);
  }
  console.log('PASS clean sculpture backdrop and identical background pixels across animation frames');
} finally {
  socket.close();
}
