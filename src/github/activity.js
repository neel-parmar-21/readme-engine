export const login = 'neel-parmar-21';
export const snapshotVersion = 1;
const dayMs = 86_400_000;
const dayKey = (stamp) => new Date(stamp).toISOString().slice(0, 10);
const iso = (stamp) => new Date(stamp).toISOString();
const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

const calendarFields = `contributionCalendar {
  weeks { contributionDays { date contributionCount contributionLevel } }
}`;
const repositoryFields = `totalCount pageInfo { endCursor hasNextPage }
  nodes { id isFork languages(first: 25) {
    pageInfo { endCursor hasNextPage } edges { size node { name } }
  } }`;
const initialQuery = `query Activity($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    createdAt
    contributionsCollection(from: $from, to: $to) { contributionYears ${calendarFields} }
    repositories(first: 35, privacy: PUBLIC, ownerAffiliations: [OWNER]) { ${repositoryFields} }
  }
}`;
const calendarQuery = `query EarlierDays($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) { contributionsCollection(from: $from, to: $to) { ${calendarFields} } }
}`;
const repositoryQuery = `query MoreRepositories($login: String!, $after: String!) {
  user(login: $login) {
    repositories(first: 35, after: $after, privacy: PUBLIC, ownerAffiliations: [OWNER]) {
      ${repositoryFields}
    }
  }
}`;
const languageQuery = `query MoreLanguages($id: ID!, $after: String!) {
  node(id: $id) { ... on Repository {
    languages(first: 50, after: $after) {
      pageInfo { endCursor hasNextPage } edges { size node { name } }
    }
  } }
}`;

async function graphql(token, query, variables, signal) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json',
      accept: 'application/vnd.github+json', 'user-agent': `${login}-profile-activity` },
    body: JSON.stringify({ query, variables }),
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!response.ok) throw new Error(`GitHub GraphQL returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.errors?.length || !result.data) throw new Error('GitHub GraphQL returned incomplete data.');
  return result.data;
}

function collectedDays(collection, first, last) {
  const days = new Map();
  for (const week of collection.contributionCalendar.weeks) {
    for (const { date, contributionCount: count, contributionLevel } of week.contributionDays) {
      if (date < dayKey(first) || date > dayKey(last)) continue;
      const level = levels.indexOf(contributionLevel);
      if (!Number.isSafeInteger(count) || count < 0 || level < 0 || days.has(date)) {
        throw new Error('GitHub returned an invalid contribution day.');
      }
      days.set(date, { date, count, level });
    }
  }
  const ordered = [];
  for (let stamp = first; stamp <= last; stamp += dayMs) {
    const entry = days.get(dayKey(stamp));
    if (!entry) throw new Error('GitHub returned an incomplete contribution calendar.');
    ordered.push(entry);
  }
  return ordered;
}

export function streaks(days) {
  let run = 0;
  let longest = 0;
  let current = 0;
  for (const [index, { count }] of days.entries()) {
    run = count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (index === days.length - 2 || (index === days.length - 1 && run > 0)) current = run;
  }
  return { current, longest };
}

function nextCursor(page, seen) {
  if (!page.hasNextPage) return null;
  const cursor = page.endCursor;
  if (typeof cursor !== 'string' || !cursor || seen.has(cursor)) {
    throw new Error('Invalid GitHub pagination cursor.');
  }
  seen.add(cursor);
  return cursor;
}

async function languageTotals(token, initial, signal) {
  const bytes = new Map();
  const repositoryCursors = new Set();
  let repositories = initial;
  for (;;) {
    for (const repo of repositories.nodes) {
      if (repo.isFork) continue;
      let page = repo.languages;
      const languageCursors = new Set();
      for (;;) {
        for (const { size, node } of page.edges) {
          if (!Number.isSafeInteger(size) || size < 0 || typeof node.name !== 'string') {
            throw new Error('GitHub returned an invalid language size.');
          }
          bytes.set(node.name, (bytes.get(node.name) ?? 0) + size);
        }
        const after = nextCursor(page.pageInfo, languageCursors);
        if (!after) break;
        const { node } = await graphql(token, languageQuery, { id: repo.id, after }, signal);
        page = node.languages;
      }
    }
    const after = nextCursor(repositories.pageInfo, repositoryCursors);
    if (!after) break;
    const { user } = await graphql(token, repositoryQuery, { login, after }, signal);
    repositories = user.repositories;
  }
  return [...bytes].filter(([, size]) => size > 0)
    .sort(([nameA, a], [nameB, b]) => b - a || nameA.localeCompare(nameB, 'en-US'));
}

export async function fetchActivity(token, now = new Date()) {
  if (!token) throw new Error('A GitHub read token is required.');
  const signal = AbortSignal.timeout(18_000);
  const last = Date.parse(`${dayKey(now)}T00:00:00Z`);
  const first = last - 364 * dayMs;
  const { user } = await graphql(token, initialQuery, { login, from: iso(first), to: now.toISOString() }, signal);
  const recent = collectedDays(user.contributionsCollection, first, last);
  const years = user.contributionsCollection.contributionYears;
  const firstYear = Math.min(new Date(user.createdAt).getUTCFullYear(), ...years);
  const cutoff = Date.UTC(firstYear, 0, 1);
  if (!Number.isFinite(cutoff) || firstYear < 2007 || cutoff > last) {
    throw new Error('GitHub returned an invalid contribution history range.');
  }

  // Fetch non-overlapping windows. The streak scan joins them in date order.
  const history = [];
  for (let end = first - dayMs; end >= cutoff; end -= 365 * dayMs) {
    const start = Math.max(cutoff, end - 364 * dayMs);
    const { user: earlier } = await graphql(token, calendarQuery, {
      login, from: iso(start), to: iso(end + dayMs - 1),
    }, signal);
    history.unshift(collectedDays(earlier.contributionsCollection, start, end));
  }
  const { totalCount } = user.repositories;
  if (!Number.isSafeInteger(totalCount) || totalCount < 0) throw new Error('Invalid repository count.');
  const result = {
    version: snapshotVersion, login, generatedAt: now.toISOString(),
    start: dayKey(first), end: dayKey(last), days: recent,
    contributions: recent.reduce((sum, entry) => sum + entry.count, 0),
    repositories: totalCount, ...streaks([...history.flat(), ...recent]),
    languages: await languageTotals(token, user.repositories, signal),
  };
  return validateSnapshot(result, now);
}

function metric(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function validateSnapshot(data, now = new Date()) {
  const invalid = () => { throw new Error('Invalid statistics snapshot.'); };
  if (!data || data.version !== snapshotVersion || data.login !== login) invalid();
  const stamp = Date.parse(data.generatedAt);
  if (!Number.isFinite(stamp) || iso(stamp) !== data.generatedAt || stamp > now.getTime() + 300_000) invalid();
  const end = Date.parse(`${dayKey(stamp)}T00:00:00.000Z`);
  const start = end - 364 * dayMs;
  if (data.start !== dayKey(start) || data.end !== dayKey(end) ||
      !Array.isArray(data.days) || data.days.length !== 365) invalid();
  for (const [index, day] of data.days.entries()) {
    if (!day || day.date !== dayKey(start + index * dayMs) ||
        !metric(day.count) || !metric(day.level) || day.level > 4 ||
        (day.level === 0) !== (day.count === 0)) invalid();
  }
  if (![data.contributions, data.repositories, data.current, data.longest].every(metric) ||
      data.contributions !== data.days.reduce((total, day) => total + day.count, 0) ||
      data.current > data.longest || data.longest > (end - Date.UTC(2007, 0, 1)) / dayMs + 1) invalid();
  const visible = streaks(data.days);
  if (data.current < visible.current || data.longest < visible.longest ||
      (visible.current < 364 && data.current !== visible.current)) invalid();
  if (!Array.isArray(data.languages) || data.languages.length > 500) invalid();
  const names = new Set();
  let previousSize = Infinity;
  let totalSize = 0;
  for (const entry of data.languages) {
    if (!Array.isArray(entry) || entry.length !== 2) invalid();
    const [name, size] = entry;
    if (typeof name !== 'string' || !name || name.length > 100 || names.has(name) ||
        !metric(size) || size === 0 || size > previousSize) invalid();
    totalSize += size;
    names.add(name);
    previousSize = size;
  }
  if (!metric(totalSize)) invalid();
  return data;
}
