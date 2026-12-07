import type from '../design/geist-mono-outlines.json' with { type: 'json' };
import colors from '../design/palette.json' with { type: 'json' };
import typography from '../design/typography.json' with { type: 'json' };

const { background, text, secondary, separator } = colors;
const format = new Intl.NumberFormat('en-US');
const dayMs = 86_400_000;
const { detail, body: bodySize, emphasis, metric } = typography;
const detailSize = detail - 2;
const figureSize = metric - 2;
const legendStart = 280;
const legendLeading = 34;
const legendColumns = 3;
const percentFormat = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function outline(value, x, y, size, fill = text, weight = 400, align = 'left', maxWidth = Infinity) {
  const glyphs = type.weights[weight];
  const glyph = (char) => glyphs[char] ?? glyphs['?'];
  const width = [...value].reduce((sum, char) => sum + glyph(char)[0], 0);
  const scale = Math.min(size / type.unitsPerEm, maxWidth / width);
  const alignment = { left: 0, center: 0.5, right: 1 }[align];
  let offset = x / scale - width * alignment;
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
  return canvas(rule(16) + outline('GitHub statistics unavailable.', 54, 76, emphasis - 2, text, 500)
    + outline('Contribution snake follows below.', 54, 117, bodySize - 2, secondary) + rule(150),
  'GitHub statistics are temporarily unavailable. The contribution snake appears below.', 192);
}

function metrics(stats, motion) {
  const labels = ['contributions', 'public repos', 'current streak', 'longest streak'];
  const values = [stats.contributions, stats.repositories, `${stats.current}d`, `${stats.longest}d`];
  let result = rule(16) + rule(130);
  if (motion) {
    result += '<defs><linearGradient id="metric-sheen" spreadMethod="reflect"><stop stop-color="#FFF" stop-opacity="0"/><stop offset=".48" stop-color="#FFF" stop-opacity=".95"/><stop offset=".64" stop-color="#FFF" stop-opacity="0"/><stop offset="1" stop-color="#FFF" stop-opacity="0"/><animateTransform attributeName="gradientTransform" type="translate" values="-1 0;1 0;-1 0" dur="6.2s" repeatCount="indefinite"/></linearGradient></defs>';
  }
  for (let index = 0; index < labels.length; index++) {
    const left = 54 + 198 * index;
    const count = typeof values[index] === 'number' ? format.format(values[index]) : values[index];
    if (index > 0) result += `<path d="M${left} 34V112" stroke="${separator}"/>`;
    const countWidth = 146;
    result += outline(count, left + 99, 76, figureSize, text, 700, 'center', countWidth);
    result += outline(labels[index], left + 99, 107, detailSize, secondary, 500, 'center', 174);
    if (motion) {
      const box = `x="${left}" y="31" width="198" height="58"`;
      result += `<mask id="metric-${index}" maskUnits="userSpaceOnUse" ${box}>${outline(count, left + 99, 76, figureSize, '#FFF', 700, 'center', countWidth)}</mask><rect ${box} fill="url(#metric-sheen)" mask="url(#metric-${index})"/>`;
    }
  }
  return result;
}

function weeklyContributions(days, motion) {
  // Align bins to the end of the displayed date range. The oldest week can be partial.
  const weeks = [];
  const padding = (7 - days.length % 7) % 7;
  for (const [index, day] of days.entries()) {
    const bucket = Math.floor((index + padding) / 7);
    const week = weeks[bucket] ??= { start: day.date, end: day.date, count: 0 };
    week.end = day.date;
    week.count += day.count;
  }
  const peak = Math.max(0, ...weeks.map(({ count }) => count));
  const baseline = 327;
  const width = 10.5;
  const spacing = 14.9;
  let bars = '';
  let silhouette = '';
  for (const [index, { start, end, count }] of weeks.entries()) {
    const x = Math.round((57 + index * spacing) * 10) / 10;
    const right = Math.round((x + width) * 10) / 10;
    const height = count && Math.max(2, Math.round(count / peak * 72));
    const y = baseline - height;
    const name = `${start} to ${end}: ${format.format(count)} contributions`;
    const front = `M${x} ${y}H${right}V${baseline}H${x}Z`;
    bars += `<g class="contribution-week" data-count="${count}"><title>${name}</title>`;
    if (height) {
      bars += `<path d="${front}" fill="#53555F"/><path d="M${right} ${y}l4 -4v${height}l-4 4Z" fill="#2B2D35"/>`;
      silhouette += front;
    }
    bars += `<path d="M${x} ${y}l4 -4h${width}l-4 4Z" fill="${height ? '#AEAFB9' : '#27282E'}"/></g>`;
  }
  const sweep = motion && silhouette ? `<defs><clipPath id="week-faces"><path d="${silhouette}"/></clipPath>
    <linearGradient id="week-light" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#E9EAF0" stop-opacity="0"/>
    <stop offset=".49" stop-color="#E9EAF0" stop-opacity=".68"/><stop offset="1" stop-color="#E9EAF0" stop-opacity="0"/></linearGradient></defs>
    <g clip-path="url(#week-faces)"><rect x="-145" y="248" width="145" height="80" fill="url(#week-light)">
    <animate attributeName="x" values="-145;900;900" keyTimes="0;.86;1" dur="6.6s" repeatCount="indefinite"/></rect></g>` : '';
  return `<g class="weekly-contributions" role="img" aria-labelledby="contributions-plot-title">
    <title id="contributions-plot-title">Weekly GitHub contributions, oldest to newest. Peak ${peak}.</title>
    ${outline('weekly contributions', 54, 222, bodySize - 2, secondary, 500)}
    ${outline(`peak ${format.format(peak)} / week`, 846, 222, detailSize, secondary, 400, 'right')}
    <path d="M54 328H846L838 334H54Z" fill="#191A20"/>
    ${bars}${sweep}</g>`;
}

function languages(entries, motion) {
  const scale = [text, '#B4B4BD', '#90909A', '#777781', '#62626D', '#464651'];
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (!total) {
    return { markup: outline('No language bytes reported.', 54, legendStart, detailSize, secondary), bottom: legendStart };
  }
  const leading = entries.slice(0, 5);
  const remaining = total - leading.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (remaining) leading.push(['Other', remaining]);
  let offset = 54;
  let bars = '';
  let legend = '';
  const barY = 242;
  for (const [index, [name, bytes]] of leading.entries()) {
    const portion = bytes / total;
    const width = 792 * portion;
    const y = legendStart + Math.floor(index / legendColumns) * legendLeading;
    const x = 54 + (index % legendColumns) * 264;
    bars += `<rect x="${offset}" y="${barY}" width="${width}" height="7" fill="${scale[index]}"/>`;
    const swatch = `<rect x="${x}" y="${y - 12}" width="12" height="12" rx="2" fill="${scale[index]}"/>`;
    const label = outline(name, x + 20, y, detailSize, text, 400, 'left', 151);
    const share = outline(percentFormat.format(portion), x + 244, y, detailSize, secondary, 400, 'right');
    legend += `<g class="language-entry">${swatch}${label}${share}</g>`;
    offset += width;
  }
  const glint = motion ? `<rect x="54" y="${barY}" width="66" height="3" fill="#FFF" opacity="0"><animate attributeName="x" from="54" to="780" dur="6.2s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;.72;.72;0" keyTimes="0;.16;.8;1" dur="6.2s" repeatCount="indefinite"/></rect>` : '';
  return {
    markup: bars + glint + legend,
    bottom: legendStart + Math.floor((leading.length - 1) / legendColumns) * legendLeading,
  };
}

export function renderActivity(stats, { source = 'live', motion = true, now = new Date() } = {}) {
  const demo = source === 'demo';
  const age = now.getTime() - Date.parse(stats.generatedAt);
  const snapshot = source === 'snapshot';
  const state = demo ? 'PREVIEW SAMPLE DATA' : snapshot
    ? `${age > 36 * dayMs / 24 ? 'stale ' : ''}snapshot · ${stats.generatedAt.slice(0, 10)}`
    : `as of ${stats.generatedAt.slice(0, 10)} UTC`;
  const range = `${stats.start} to ${stats.end} UTC`;
  const language = languages(stats.languages, motion);
  const chartHeight = demo ? 0 : 156;
  const timestampY = language.bottom + chartHeight + 44;
  const body = (demo ? outline(state, 54, 35, detailSize, secondary, 700) : '')
    + `<g transform="translate(0 ${demo ? 36 : 0})">` + metrics(stats, motion)
    + outline(range, 54, 165, detailSize, secondary)
    + rule(190) + (demo ? '' : weeklyContributions(stats.days, motion))
    + `<g transform="translate(0 ${chartHeight})">`
    + (demo ? '' : rule(190)) + outline('repository language bytes', 54, 224, bodySize - 2, secondary, 500)
    + language.markup + '</g>'
    + (demo ? '' : outline(state, 54, timestampY, detailSize, secondary)) + '</g>';
  const chartDescription = demo ? '' : ' Dimensional bars show weekly contribution totals from oldest to newest.';
  const description = `${state}. GitHub contribution period ${range}. ${stats.contributions} contributions, ${stats.repositories} public repositories, ${stats.current}-day current streak, ${stats.longest}-day longest streak.${chartDescription} ${stats.languages.map(([name, bytes]) => `${name}: ${bytes} bytes`).join(', ')}. Streaks use GitHub contribution history. Language bytes cover public owned non-forks.`;
  return canvas(body, description, demo ? language.bottom + 72 : timestampY + 39);
}
