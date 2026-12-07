import type from '../design/geist-mono-outlines.json' with { type: 'json' };
import colors from '../design/palette.json' with { type: 'json' };
import typography from '../design/typography.json' with { type: 'json' };

const { background, text, secondary, separator } = colors;
const format = new Intl.NumberFormat('en-US');
const dayMs = 86_400_000;
const { detail, body: bodySize, emphasis, metric } = typography;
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
  return canvas(rule(23) + outline('GitHub statistics unavailable.', 54, 80, emphasis, text, 500)
    + outline('Contribution snake follows below.', 54, 121, bodySize, secondary) + rule(154),
  'GitHub statistics are temporarily unavailable. The contribution snake appears below.', 192);
}

function metrics(stats, motion) {
  const labels = ['contributions', 'public repos', 'current streak', 'longest streak'];
  const values = [stats.contributions, stats.repositories, `${stats.current}d`, `${stats.longest}d`];
  let result = rule(23) + rule(133);
  if (motion) {
    result += '<defs><linearGradient id="metric-sheen" spreadMethod="reflect"><stop stop-color="#FFF" stop-opacity="0"/><stop offset=".48" stop-color="#FFF" stop-opacity=".8"/><stop offset=".64" stop-color="#FFF" stop-opacity="0"/><stop offset="1" stop-color="#FFF" stop-opacity="0"/><animateTransform attributeName="gradientTransform" type="translate" values="-1 0;1 0;-1 0" dur="9s" repeatCount="indefinite"/></linearGradient></defs>';
  }
  for (let index = 0; index < labels.length; index++) {
    const left = 54 + 198 * index;
    const count = typeof values[index] === 'number' ? format.format(values[index]) : values[index];
    if (index > 0) result += `<path d="M${left} 36V120" stroke="${separator}"/>`;
    const countWidth = 146;
    result += outline(count, left + 99, 83, metric, text, 700, true, countWidth);
    result += outline(labels[index], left + 99, 113, detail, secondary, 500, true, 182);
    if (motion) {
      const box = `x="${left}" y="36" width="198" height="59"`;
      result += `<mask id="metric-${index}" maskUnits="userSpaceOnUse" ${box}>${outline(count, left + 99, 83, metric, '#FFF', 700, true, countWidth)}</mask><rect ${box} fill="url(#metric-sheen)" mask="url(#metric-${index})"/>`;
    }
  }
  return result;
}

function languages(entries, motion) {
  const scale = [text, '#B4B4BD', '#90909A', '#777781', '#62626D', '#464651'];
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (!total) return outline('No language bytes reported.', 54, 283, detail, secondary);
  const leading = entries.slice(0, 5);
  const remaining = total - leading.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (remaining) leading.push(['Other', remaining]);
  let offset = 54;
  let content = '';
  const barY = 250;
  for (const [index, [name, bytes]] of leading.entries()) {
    const portion = bytes / total;
    const width = 792 * portion;
    const y = 294 + Math.floor(index / 3) * 36;
    const x = 54 + (index % 3) * 264;
    const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(portion);
    content += `<rect x="${offset}" y="${barY}" width="${width}" height="7" fill="${scale[index]}"/>`;
    content += `<rect x="${x}" y="${y - 14}" width="14" height="14" rx="2" fill="${scale[index]}"/>`;
    content += outline(`${name} ${percent}`, x + 23, y, detail, text, 400, false, 230);
    offset += width;
  }
  const glint = motion ? `<rect x="54" y="${barY}" width="66" height="2" fill="#FFF" opacity="0"><animate attributeName="x" from="54" to="780" dur="8.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;.6;.6;0" keyTimes="0;.16;.8;1" dur="8.6s" repeatCount="indefinite"/></rect>` : '';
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
  const body = (demo ? outline(state, 54, 35, detail, secondary, 700) : '')
    + `<g transform="translate(0 ${demo ? 36 : 0})">` + metrics(stats, motion)
    + outline(range, 54, 171, detail, secondary)
    + rule(198) + outline('repository language bytes', 54, 233, bodySize, secondary, 500)
    + languages(stats.languages, motion)
    + (demo ? '' : outline(state, 54, 373, detail, secondary)) + '</g>';
  const description = `${state}. GitHub contribution period ${range}. ${stats.contributions} contributions, ${stats.repositories} public repositories, ${stats.current}-day current streak, ${stats.longest}-day longest streak. ${stats.languages.map(([name, bytes]) => `${name}: ${bytes} bytes`).join(', ')}. Streaks use GitHub contribution history. Language bytes cover public owned non-forks.`;
  return canvas(body, description, demo ? 407 : 422);
}
