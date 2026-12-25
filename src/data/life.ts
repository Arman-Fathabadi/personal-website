/** Experience and skills, for the home page and the page that shows everything at a glance. */
type Job = { role: string; place: string; when: string; did: string[]; more?: { href: string; text: string } };

const thesis: Job[] = [
  {
    role: 'Computer science thesis',
    place: 'Toronto Metropolitan University',
    when: '2026 to 2027',
    did: ['Test how many steps a quantum algorithm can take before its errors cost more than the steps gain, in simulations with Python and Qiskit.'],
    more: { href: '/thesis/', text: 'Try the puzzle behind it' },
  },
];

export const jobs: Job[] = [
  ...(process.env.THESIS ? thesis : []),
  {
    role: 'Dev team member and contributor',
    place: 'Student clubs, Toronto Metropolitan University',
    when: 'September 2023 to now',
    did: [
      'Build interactive prototypes and core gameplay in C# with the Metropolitan Game Studio.',
      'Solve problems with the TMU Algorithms and Coding Club and contribute to its technical workshops.',
    ],
  },
  {
    role: 'Technical Operations Coordinator',
    place: 'Carefree Lodge, long-term care home',
    when: 'June 2022 to August 2024',
    did: [
      'Built an asset tracking system with Python and SQL that made inventory 20% more accurate.',
      'Kept audio and video running for more than 200 residents, with 99% uptime.',
      'Brought the internal site up to WCAG 2.1 accessibility standards and cut complaints by 30%.',
    ],
  },
];

export const skills = [
  ['Languages', 'Python, Java, JavaScript and TypeScript, C and C++, C#'],
  ['Frameworks', 'React, Next.js, React Native, Node.js and Express, FastAPI, Zustand'],
  ['Tools', 'Git and GitHub, Docker, AWS, Linux, Unity 6, Unreal Engine, Arduino'],
  ['Data and design', 'SQL, Firebase, REST APIs, MVC, client-server'],
];
