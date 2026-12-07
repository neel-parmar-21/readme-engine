import { rename, writeFile } from 'node:fs/promises';
import { fetchActivity, validateSnapshot } from '../src/github/activity.js';

const target = process.argv[2] ?? 'stats.json';

try {
  const snapshot = validateSnapshot(await fetchActivity(process.env.GH_READ_TOKEN));
  const temporary = `${target}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, { mode: 0o644 });
  await rename(temporary, target);
  console.log(`Wrote validated GitHub statistics to ${target}.`);
} catch {
  console.error('Snapshot refresh failed. Check GitHub authentication and availability.');
  process.exitCode = 1;
}
