/** A picture of the real app, or a recording with its first picture. */
export type Shot = {
  src: string;
  video?: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
};

/** The four projects in the order the road passes them. */
export type Project = {
  slug: string;
  name: string;
  /** Which scene of the film belongs to it. */
  stop: 1 | 2 | 3 | 4;
  kind: string;
  when: string;
  /** Shown with its scene on the home page. */
  summary: string;
  /** The same in one breath, for phones. */
  brief: string;
  /** What it is made of, for the page that shows everything at a glance. */
  facts: string;
  /** For search results and shared links. */
  about: string;
  /** Left out while the repository has nothing in it. */
  source?: string;
  demo?: string;
  shots?: Shot[];
  built: string[];
  why: string;
  hard: string;
  learned: string;
  tech: string[];
};

export const projects: Project[] = [
  {
    slug: 'fatal-chase',
    name: 'FatalChase',
    stop: 1,
    kind: 'A 3D survival driving game',
    when: 'February to April 2026',
    summary:
      'A 3D driving game where the police hunt you down and you try to stay alive. I built it in Unity 6 with C#, from the chase AI to the car physics.',
    brief: 'The police hunt you down, you try to stay alive. A 3D driving game in Unity 6 and C#.',
    facts:
      'A 3D driving game in Unity 6 and C#. The police follow your trail, speed up when they fall behind and back out when they get stuck.',
    about:
      'A Unity 6 driving game with police cars that chase you, physics-based handling and spatial audio. How it was built, what was hard and the source code.',
    source: 'https://github.com/Arman-Fathabadi/FatalChase',
    built: [
      'Police cars that chase you and react to how you drive.',
      'Physics-based car handling with boost and collisions you can feel.',
      'The full game loop in C#, with timed objectives.',
      'Spatial audio, and a first version that runs on Windows and macOS.',
    ],
    why: 'I made FatalChase as a student at the Metropolitan Game Studio. I wanted a game about the feeling of speed and the tension of being followed.',
    hard: 'The police had to be fast enough to scare you and slow enough to escape, even when you boost. Each police car follows the trail you leave, speeds up when it falls too far behind, and backs out when it gets stuck.',
    learned: 'How to structure a larger C# project in Unity, keep many game states in order, and make 3D physics run well on mid-range computers.',
    tech: ['Unity 6', 'C#', '3D physics'],
  },
  {
    slug: 'scientific-calculator',
    name: 'Scientific Calculator',
    stop: 2,
    kind: 'A graphing calculator in Java',
    when: 'January to February 2026',
    summary:
      'My calculator does sums, trigonometry, matrices and graphs in one window, all in plain Java. This one draws in 3D: type a function of x and y, and the paper takes its shape.',
    brief: 'Sums, matrices and graphs in plain Java. This one draws in 3D.',
    facts:
      'A graphing calculator in plain Java with its own expression parser, sums with 15 digits, matrices and 80 passing parser tests.',
    about:
      'A Java graphing calculator with its own expression parser, a keypad that works in decimal and 80 passing parser tests. Try it live or read how it was built.',
    source: 'https://github.com/Arman-Fathabadi/Scientific-Calculator',
    demo: 'https://scientific-calculator-one-ebon.vercel.app',
    shots: [
      {
        src: '/shots/calculator.webp',
        video: '/shots/calculator.mp4',
        width: 1180,
        height: 1000,
        alt: 'Recording of the graph window: x * sin(x) is typed and plotted, then zoomed out and dragged. A second function, 2sin(x) + sin(5x) / 2, replaces it.',
        caption: 'The graph window. The grid finds new steps as you zoom.',
      },
      {
        src: '/shots/calculator-window.webp',
        width: 900,
        height: 1289,
        alt: 'The main window with number keys, functions, matrices, complex numbers and unit conversion. The display shows 0.1+0.2=0.3.',
        caption: 'The main window, with 0.1 + 0.2 exactly 0.3.',
      },
    ],
    built: [
      'Keypad sums on BigDecimal with 15 digits, so 0.1 + 0.2 is exactly 0.3. Logarithms, powers and graphs use ordinary doubles, which are fast enough to redraw while you zoom.',
      'A parser for nested expressions, built on the shunting-yard algorithm.',
      '80 tests for the parser, from nested brackets to typing mistakes. All of them pass.',
      'Graphs drawn with Graphics2D, with a grid that adapts as you zoom.',
    ],
    why: 'In my calculus courses, ordinary calculators lost precision on long calculations. I wanted one that puts accuracy first.',
    hard: 'The parser has to get deeply nested brackets and the order of operations right, and still be fast enough to redraw a graph while you change it.',
    learned: 'Data structures and algorithms in practice, and how to draw an interface from scratch with Java’s Graphics2D.',
    tech: ['Java', 'Graphics2D', 'Algorithms'],
  },
  {
    slug: 'preptime',
    name: 'PrepTime',
    stop: 3,
    kind: 'A study planner that writes your schedule',
    when: 'December 2025 to now',
    summary:
      'Fill in one good week, and PrepTime plans the next three. A Python service learns the pattern of your week, and a Next.js calendar shows the plan.',
    brief: 'Fill in one good week, and PrepTime plans the next three. In Python and Next.js.',
    facts:
      'A study planner in Next.js and TypeScript. A FastAPI service in Python learns one good week and plans the next three.',
    about:
      'A study planner that learns the pattern of one good week and plans the next three, built with Next.js and FastAPI. Try it live or read how it was built.',
    source: 'https://github.com/Arman-Fathabadi/Preptime-updated',
    demo: 'https://preptime-demo.vercel.app',
    shots: [
      {
        src: '/shots/preptime.webp',
        video: '/shots/preptime.mp4',
        width: 1440,
        height: 900,
        alt: 'Recording of PrepTime: a sample week fills the calendar, “Plan three weeks” is pressed, and the month view shows all of December planned.',
        caption: 'One sample week goes in, three planned weeks come out.',
      },
      {
        src: '/shots/preptime-phone.webp',
        width: 660,
        height: 1320,
        alt: 'PrepTime on a phone: Monday with workout, breakfast, deep work, lunch and meetings one below the other.',
        caption: 'On a phone, one day at a time.',
      },
    ],
    built: [
      'A planner that takes one week as its pattern and fills the next three with the same rhythm.',
      'A calendar that stays quick with more than 50 tasks on it.',
      'A FastAPI service in Python that finds your working hours, breaks and best times of day in that week.',
      'A focus timer that follows the task’s own times, so it is still right after you reload the page.',
    ],
    why: 'Students lose time deciding what to work on next. PrepTime makes that plan for them and keeps it in one place with their tasks and timer.',
    hard: 'The schedule arrives from a separate Python service while the calendar keeps changing. The two had to stay in step without redrawing the whole page each time.',
    learned: 'How to lead the architecture of a project, build one calendar in Next.js that works by day, week, month and year, and run a Python service next to it.',
    tech: ['Next.js', 'TypeScript', 'Python', 'FastAPI'],
  },
  {
    slug: 'budget-wizer',
    name: 'Budget Wizer',
    stop: 4,
    kind: 'A shared budget app',
    when: 'March 2026 to now',
    summary:
      'My family needed one budget that everyone could update. The app syncs expenses between phones in under a second, imports CSV files and sorts each transaction into a category.',
    brief: 'One budget for my whole family, synced between phones in under a second. In React Native and Firebase.',
    facts:
      'A budget app for families in React Native and Firebase that syncs between phones in under a second.',
    about:
      'A shared budget app for families, built with React Native, Firebase, Python and SQL. How it syncs in under a second and what was hard.',
    built: [
      'Expenses that sync between people in under a second, with React Native and Firebase.',
      'A CSV importer in Python with strict checks, which cut typing in data by 80%.',
      'A category engine on SQL, which cut time spent budgeting by 30%.',
      'A dashboard that shows where the money goes.',
    ],
    why: 'My family tracked expenses on different platforms, and the spreadsheets we shared were always behind. I wanted one budget that is up to date for everyone.',
    hard: 'Several people can change the same budget at once. The app shows your change right away and then settles it with everyone else’s through Firebase listeners.',
    learned: 'How to model data without fixed tables, build one app for iOS and Android with React Native, and manage state that changes in real time.',
    tech: ['React Native', 'Firebase', 'Python', 'SQL'],
  },
];
