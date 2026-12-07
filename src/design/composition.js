export const contacts = [
  ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/neelparmar21'],
  ['email', 'Email via Gmail', 'https://mail.google.com/mail/?tf=cm&to=neel.parmar.cg%40gmail.com'],
];

const chapters = [
  ['hero', 'Neel Parmar. Where logic meets imagination. Student, developer and design enthusiast. Est. 2026.'],
  ['introduction', 'A little about me. A work in progress. A developer and designer workspace. B.Tech Computer Science Engineering at CodingGita, 2026 to 2030.'],
  ['toolkit', 'My creative toolkit. Dimensional marks for HTML, CSS, JavaScript, Python, Figma, Git, GitHub, and VS Code. UI/UX design.'],
  ['interests', 'Beyond the familiar. Exploring full-stack development, artificial intelligence and machine learning, problem-solving with data structures and algorithms, and app development.'],
  ['progress', 'Traces of progress. Small steps. Consistent progress.'],
  ['timeline', 'The road ahead. Books, an editor, an open book, a briefcase and a graduation cap mark the academic plan: 2026 foundation, 2027 build, 2028 expand, 2029 experience, and 2030 graduate.'],
  ['philosophy', 'The mindset. Learn from a sketch, build a wireframe, improve it after review and create the finished interface. Understand before building. Improve with every commit.'],
  ['footer', 'To be continued. The journey continues. One commit at a time.'],
];

export function profileMarkup({ assets, stats, statsStatic, snake }) {
  const picture = (source, still, alt, width = '100%') => (
    `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${still}"><img width="${width}" src="${source}" alt="${alt}"></picture>`
  );
  const chapterPicture = (asset, alt) => picture(
    `${assets}/${asset}.svg`, `${assets}/static/${asset}.svg`, alt,
  );
  const activity = picture(stats, statsStatic, 'GitHub activity. Weekly contribution chart, total contributions, public repositories, current and longest streaks, and repository language distribution.');
  const snakePicture = picture(`${snake}/github-contribution-grid-snake.svg`,
    `${snake}/github-contribution-grid-snake-static.svg`, 'Animated contribution snake using Neel Parmar’s GitHub contribution grid.');
  const links = contacts.map(([asset, label, href]) => (
    `<a href="${href.replaceAll('&', '&amp;')}">${picture(`${assets}/contacts/${asset}.svg`, `${assets}/static/contacts/${asset}.svg`, label, '50%')}</a>`
  )).join('');
  const additionalPictures = {
    progress: [activity, snakePicture],
    footer: [links, chapterPicture('footer-status', 'Neel Parmar, 2026. Journey in progress.')],
  };
  const sections = chapters.map(([asset, alt]) => {
    const images = [chapterPicture(asset, alt), ...(additionalPictures[asset] ?? [])];
    return `<p align="center">\n${images.join('\n')}\n</p>`;
  });
  return `${sections.join('\n\n')}\n`;
}
