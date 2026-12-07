import type from '../design/geist-mono-outlines.json' with { type: 'json' };
import colors from '../design/palette.json' with { type: 'json' };

const { background, text, secondary, separator } = colors;
const format = new Intl.NumberFormat('en-US');
const dayMs = 86_400_000;
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function outline(value, x, y, size, fill = text, weight = 400, centered = false, maxWidth = Infinity) {
  const glyphs = type.weights[weight];
  const glyph = (char) => glyphs[char] ?? glyphs['?'];
  const width = [...value].reduce((sum, char) => sum + glyph(char)[0], 0);
  const scale = Math.min(size / type.unitsPerEm, maxWidth / width);
  let offset = (x - (centered ? width * scale / 2 : 0)) / scale;
  const lines = [...value].map((char) => {
    const [advance, d] = glyph(char);
    const path = d ? `<path d="${d}" transform="translate(${offset.toFixed(2)})"/>` : '';
    offset += advance;
    return path;
  }).join('');
  return `<g fill="${fill}" transform="translate(0 ${y}) scale(${scale} ${-scale})">${lines}</g>`;
}

function rule(y) {
  return `<path d="M54 ${y}H846" stroke="${separator}"/>`;
}

function canvas(body, description, height) {
  const backdrop = `<rect width="900" height="${height}" fill="${background}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}" role="img" aria-labelledby="title description"><title id="title">GitHub activity</title><desc id="description">${escape(description)}</desc>${backdrop}${body}</svg>\n`;
}

export function unavailableSvg() {
  return canvas(rule(23) + outline('GitHub statistics unavailable.', 54, 86, 34, text, 500)
    + outline('Contribution snake follows below.', 54, 132, 27, secondary) + rule(168),
  'GitHub statistics are temporarily unavailable. The contribution snake appears below.', 207);
}

function metrics(stats, motion) {
  const labels = ['contributions', 'public repos', 'current streak', 'longest streak'];
  const values = [stats.contributions, stats.repositories, `${stats.current}d`, `${stats.longest}d`];
  let result = rule(23) + rule(146);
  if (motion) {
    result += '<defs><linearGradient id="metric-sheen" spreadMethod="reflect"><stop stop-color="#FFF" stop-opacity="0"/><stop offset=".48" stop-color="#FFF" stop-opacity=".8"/><stop offset=".64" stop-color="#FFF" stop-opacity="0"/><stop offset="1" stop-color="#FFF" stop-opacity="0"/><animateTransform attributeName="gradientTransform" type="translate" values="-1 0;1 0;-1 0" dur="9s" repeatCount="indefinite"/></linearGradient></defs>';
  }
  for (let index = 0; index < labels.length; index++) {
    const left = 54 + 198 * index;
    const count = typeof values[index] === 'number' ? format.format(values[index]) : values[index];
    if (index > 0) result += `<path d="M${left} 36V132" stroke="${separator}"/>`;
    result += outline(count, left + 99, 94, 53, text, 700, true, 172);
    result += outline(labels[index], left + 99, 126, 22, secondary, 500, true, 184);
    if (motion) {
      const box = `x="${left}" y="36" width="198" height="64"`;
      result += `<mask id="metric-${index}" maskUnits="userSpaceOnUse" ${box}>${outline(count, left + 99, 94, 53, '#FFF', 700, true, 172)}</mask><rect ${box} fill="url(#metric-sheen)" mask="url(#metric-${index})"/>`;
    }
  }
  return result;
}

function languages(entries, motion) {
  const scale = [text, '#B4B4BD', '#90909A', '#777781', '#62626D', '#464651'];
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (!total) return outline('No language bytes reported.', 54, 311, 24, secondary);
  const leading = entries.slice(0, 5);
  const remaining = total - leading.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (remaining) leading.push(['Other', remaining]);
  let offset = 54;
  let content = '';
  for (const [index, [name, bytes]] of leading.entries()) {
    const portion = bytes / total;
    const width = 792 * portion;
    const y = 325 + Math.floor(index / 3) * 39;
    const x = 54 + (index % 3) * 264;
    const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(portion);
    content += `<rect x="${offset}" y="276" width="${width}" height="7" fill="${scale[index]}"/>`;
    content += `<rect x="${x}" y="${y - 15}" width="14" height="14" rx="2" fill="${scale[index]}"/>`;
    content += outline(`${name} ${percent}`, x + 23, y, 23, text, 400, false, 230);
    offset += width;
  }
  const glint = motion ? '<rect x="54" y="276" width="66" height="2" fill="#FFF" opacity="0"><animate attributeName="x" from="54" to="780" dur="8.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;.6;.6;0" keyTimes="0;.16;.8;1" dur="8.6s" repeatCount="indefinite"/></rect>' : '';
  return content + glint;
}

export function renderActivity(stats, { source = 'live', motion = true, now = new Date() } = {}) {
  const demo = source === 'demo';
  const age = now.getTime() - Date.parse(stats.generatedAt);
  const snapshot = source === 'snapshot';
  const state = demo ? 'PREVIEW SAMPLE DATA' : snapshot
    ? `${age > 36 * dayMs / 24 ? 'stale ' : ''}snapshot · ${stats.generatedAt.slice(0, 10)}`
    : `as of ${stats.generatedAt.slice(0, 10)} UTC`;
  const range = `${stats.start} to ${stats.end} UTC`;
  const body = (demo ? outline(state, 54, 38, 23, secondary, 700) : '')
    + `<g transform="translate(0 ${demo ? 40 : 0})">` + metrics(stats, motion)
    + outline(range, 54, 189, 24, secondary)
    + rule(220) + outline('repository language bytes', 54, 258, 25, secondary, 500)
    + languages(stats.languages, motion)
    + (demo ? '' : outline(state, 54, 413, 22, secondary)) + '</g>';
  const description = `${state}. GitHub contribution period ${range}. ${stats.contributions} contributions, ${stats.repositories} public repositories, ${stats.current}-day current streak, ${stats.longest}-day longest streak. ${stats.languages.map(([name, bytes]) => `${name}: ${bytes} bytes`).join(', ')}. Streaks use GitHub contribution history. Language bytes cover public owned non-forks.`;
  return canvas(body, description, demo ? 452 : 468);
}
