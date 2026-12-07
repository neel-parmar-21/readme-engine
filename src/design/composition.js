export const contacts = [
  ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/neelparmar21'],
  ['email', 'Email via Gmail', 'https://mail.google.com/mail/?tf=cm&to=neel.parmar.cg%40gmail.com'],
];

const chapters = [
  ['hero', 'Neel Parmar. Where logic meets imagination. Student, developer and design enthusiast. Est. 2026.'],
  ['introduction', 'A little about me. A work in progress. Exploring technology, logic and design. B.Tech Computer Science Engineering at CodingGita, 2026 to 2030.'],
  ['toolkit', 'My creative toolkit. HTML, CSS, JavaScript, Python, Figma, Git, GitHub, and VS Code. UI/UX design.'],
  ['interests', 'Beyond the familiar. Exploring full-stack development, artificial intelligence and machine learning, problem-solving with data structures and algorithms, and app development.'],
  ['progress', 'Traces of progress. Small steps. Consistent progress.'],
  ['timeline', 'The road ahead. Academic plan: 2026 foundation, 2027 build, 2028 expand, 2029 experience, and 2030 graduate.'],
  ['philosophy', 'The mindset. Learn. Build. Improve. Create. Understand before building. Improve with every commit.'],
  ['footer', 'To be continued. The journey continues. One commit at a time.'],
  ['footer-status', 'Neel Parmar, 2026. Journey in progress.'],
];

export function profileMarkup({ assets, stats, statsStatic, snake }) {
  const picture = (source, still, alt, width = '100%') => (
    `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${still}"><img width="${width}" src="${source}" alt="${alt}"></picture>`
  );
  const images = chapters.map(([asset, alt]) => picture(
    `${assets}/${asset}.svg`, `${assets}/static/${asset}.svg`, alt,
  ));
  const activity = picture(stats, statsStatic, 'GitHub activity. Contributions, public repositories, current and longest streaks, and repository language distribution.');
  const snakePicture = picture(`${snake}/github-contribution-grid-snake.svg`,
    `${snake}/github-contribution-grid-snake-static.svg`, 'Animated contribution snake using Neel Parmar’s GitHub contribution grid.');
  const links = contacts.map(([asset, label, href]) => (
    `<a href="${href.replaceAll('&', '&amp;')}">${picture(`${assets}/contacts/${asset}.svg`, `${assets}/static/contacts/${asset}.svg`, label, '33%')}</a>`
  )).join('&nbsp;&nbsp;');
  images.splice(8, 0, links);
  images.splice(5, 0, activity, snakePicture);
  return `<p align="center">\n${images.join('\n')}\n</p>\n`;
}
