export function sampleStats(now = new Date()) {
  const end = now.toISOString().slice(0, 10);
  const endStamp = Date.parse(end);
  const days = Array.from({ length: 365 }, (_, index) => {
    const date = new Date(endStamp - (364 - index) * 86_400_000).toISOString().slice(0, 10);
    const level = index > 359 ? 3 : index % 9 < 4 ? index % 4 + 1 : 0;
    return { date, count: level * 2, level };
  });
  return {
    version: 1, login: 'neel-parmar-21', generatedAt: now.toISOString(),
    start: days[0].date, end, days, contributions: days.reduce((sum, day) => sum + day.count, 0),
    repositories: 7, current: 5, longest: 5,
    languages: [['JavaScript', 6100], ['HTML', 2200], ['CSS', 1100], ['Python', 600]],
  };
}
