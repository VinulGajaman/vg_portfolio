/**
 * Every project: the ones on the water of the home page first, then the rest of /work.
 * Pictures lie in /public/media: work-<slug>-wide (16:9, the main one), work-<slug>-2, -3 … (16:9) and work-<slug>-p1, -p2 …
 * (a phone screen). `shots` says what is on them. A project without its main picture stands in the plain list of /work;
 * as soon as the file is there it gets its place among the pictures.
 */

export type ProjectResult = {
  /** Full display string, used by SSR, no-JS and reduced motion. */
  display: string;
  label: string;
  /** Optional count-up spec for <Counter>. */
  counter?: { from?: number; to: number; prefix?: string; suffix?: string; decimals?: number };
};

export type Kind = "Website" | "App" | "Game" | "System";

export type Shot = {
  /** What follows "work-<slug>-" in the name of the file. */
  file: string;
  alt: string;
  /** A phone screen instead of a wide picture: width / height. */
  tall?: number;
};

type Entry = {
  slug: string;
  title: string;
  /** The same title as it is set in light over the sea. */
  lines: string[];
  kind: Kind;
  tags: string[];
  /** Under the title on the home page and in the list (≤ 30 words). */
  description: string;
  year: string;
  company?: string;
  stack: string[];
  /** Where it can be seen or used. */
  links?: { label: string; href: string }[];
  /** What the main picture shows. */
  alt?: string;
  shots?: Shot[];
  /** What the short silent film shows: work-<slug>-film.mp4. */
  film?: string;
  caseStudy: {
    role: string;
    summary: string;
    overview: string;
    challenge?: string;
    built: string[];
    results?: ProjectResult[];
    resultsNote?: string;
  };
};

export type Project = Entry & { index: string };

const entries: Entry[] = [
  {
    slug: "jova-wallet",
    title: "Jova Wallet",
    lines: ["Jova Wallet"],
    kind: "App",
    tags: ["Android", "Web3", "Backend"],
    description:
      "Non-custodial wallet for Bitcoin and 7 EVM chains, with on-device key derivation and signing, salted PIN lockout and staking APIs.",
    year: "2026",
    company: "Coding Legends",
    stack: ["Kotlin", "Jetpack Compose", "Web3j", "NestJS"],
    links: [
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.vph.jova&hl=en" },
      { label: "App Store", href: "https://apps.apple.com/us/app/jova-wallet/id6777187176" },
    ],
    alt: "Three phones with Jova Wallet: the welcome screen, the main wallet and the trending tokens",
    shots: [
      { file: "p1", alt: "The welcome screen of Jova Wallet", tall: 780 / 1603 },
      { file: "p2", alt: "The main wallet with its balance and tokens", tall: 780 / 1603 },
      { file: "p3", alt: "Trending tokens with their price charts", tall: 780 / 1603 },
      { file: "p4", alt: "Sending ETH", tall: 780 / 1603 },
    ],
    caseStudy: {
      role: "Mobile & Backend Engineer",
      summary:
        "A non-custodial wallet for Bitcoin and 7 EVM chains, with keys derived and used only on the device.",
      overview:
        "An Android wallet and its NestJS backend. Users hold their own keys: the app derives keys and signs on the device, and the backend serves token data, prices and staking.",
      challenge:
        "Keep seed phrases and private keys secure on a phone, support many chains from one seed, and keep price and chart data fast without a custodial server.",
      built: [
        "BIP39/32/44 key derivation",
        "A salted PIN with progressive lockout",
        "Root detection",
        "On-device EVM signing",
        "AES-GCM seed encryption via Android Keystore, with biometric/PIN unlock",
        "A backend with CoinGecko token-registry sync, cached price and OHLC chart pipelines, and staking APIs built from the contract ABI",
        "JWT/Passport auth built from scratch, admin token and market management, a 1inch-powered swap service, and unsigned-transaction building for client-side signing",
      ],
      results: [
        {
          display: "7 + 1",
          label: "Bitcoin + 7 EVM chains in one non-custodial wallet",
          counter: { from: 0, to: 7, suffix: " + 1" },
        },
      ],
      resultsNote: "Android (Kotlin) and iOS/Android (React Native) clients.",
    },
  },  {
    slug: "voidrush",
    title: "VOIDRUSH",
    lines: ["VOIDRUSH"],
    kind: "Game",
    tags: ["WebGPU", "Three.js", "Blender"],
    description:
      "First-person parkour without an end: rooftops, a supercar, a wingsuit, a forest and a rally bike in one run, in the browser or on Windows.",
    year: "2026",
    stack: ["Three.js (WebGPU)", "TypeScript", "Blender", "Cloudflare Workers", "Electron"],
    links: [
      { label: "Play in the browser", href: "https://voidrush.vinul.workers.dev/" },
      { label: "Source code", href: "https://github.com/VinulGajaman/voidrush" },
    ],
    film: "A run through VOIDRUSH: rooftops, the supercar, the forest and the wingsuit",
    alt: "A jump between two rooftops in VOIDRUSH, the city in the morning haze",
    shots: [
      { file: "2", alt: "At the wheel of the supercar, the city at night in the rain" },
      { file: "3", alt: "On the rally bike through the forest" },
      { file: "4", alt: "A wingsuit flight between towers at night" },
      { file: "5", alt: "The forest path with fallen trees" },
    ],
    caseStudy: {
      role: "Everything: design, code, models and sound",
      summary: "A first-person parkour runner without an end, from the rooftops to the forest in one breath.",
      overview:
        "You run over rooftops, drive a supercar through the rain, fly a wingsuit between towers and ride a rally bike through a forest, all in one run. It plays in the browser, free and without an account, and there is a Windows version of the same game.",
      challenge:
        "A game with this much light, speed and detail has to start from a web page. The whole browser version loads in about 50 MB.",
      built: [
        "First-person movement: running, jumping, climbing, sliding, swinging and flying",
        "An endless world that changes from city to forest while you move",
        "A supercar, a rally bike and a wingsuit, each with its own controls",
        "Rendering with WebGPU in Three.js",
        "Models and animations made with Blender scripts",
        "A leaderboard on a Cloudflare Worker with a database",
        "The Windows version with Electron, and automated tests",
      ],
    },
  },
  {
    slug: "mechacad",
    title: "MechaCAD Solutions",
    lines: ["MechaCAD Solutions"],
    kind: "Website",
    tags: ["Next.js", "3D", "SEO"],
    description:
      "Website of a Sri Lankan engineering consultancy: 3D scanning, reverse engineering, CAD and automation, explained step by step on 51 fast pages.",
    year: "2026",
    stack: ["Next.js 16", "React 19", "Tailwind CSS", "GSAP", "React Three Fiber"],
    links: [{ label: "Visit the website", href: "https://mechacadsolutions.com/" }],
    alt: "The first screen of the MechaCAD website: a gauge wheel in a workshop and the words Design, Build, Automate",
    shots: [
      { file: "2", alt: "Projects on the MechaCAD website: a scanned car part and a V6 engine model" },
      { file: "3", alt: "Six services, each with its own way of working" },
      { file: "4", alt: "The page with all parts that were made" },
      { file: "p1", alt: "The MechaCAD website on a phone", tall: 780 / 1688 },
      { file: "p2", alt: "Projects on a phone", tall: 780 / 1688 },
    ],
    caseStudy: {
      role: "Design and development",
      summary: "A website that shows how an engineering workshop thinks: from a broken part to a finished one.",
      overview:
        "MechaCAD Solutions scans, redraws and remakes mechanical parts and builds automation. The website walks through each service step by step, shows finished parts, and leads to a quote by form, phone or WhatsApp.",
      challenge:
        "Technical work has to be clear to someone who only has a broken part in their hand, and easy to find on Google.",
      built: [
        "51 pages, all generated ahead of time",
        "A page for each service and each finished part",
        "Quote requests by form and WhatsApp",
        "Structured data, a sitemap and automatic SEO checks on every page",
        "Automatic checks that every text meets the WCAG AA contrast rules",
        "Scroll animation with GSAP and 3D with React Three Fiber",
      ],
    },
  },
  {
    slug: "offline-expense-platform",
    title: "Sitebook",
    lines: ["Sitebook"],
    kind: "App",
    tags: ["React Native", "Offline-first", "Backend"],
    description:
      "Expense ledger for construction crews without coverage: instant offline writes, maker-checker approvals, and uploads cut from ~20 minutes to seconds.",
    year: "2026",
    company: "Coding Legends",
    stack: ["React Native (Expo)", "NestJS", "PostgreSQL", "PowerSync", "SQLite"],
    links: [{ label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.codinglegends.sitebook&hl=en" }],
    alt: "Three phones with Sitebook on sunlit concrete: the project list, a project budget and a new expense",
    shots: [
      { file: "p1", alt: "Sitebook: every site in one ledger", tall: 900 / 1612 },
      { file: "p2", alt: "Sitebook: the budget of a project against what was spent", tall: 900 / 1612 },
      { file: "p3", alt: "Sitebook: an expense with a photo of its bill", tall: 900 / 1612 },
    ],
    caseStudy: {
      role: "Full-Stack Engineer",
      summary:
        "Local-first expense and bill tracking for construction teams working without reliable coverage.",
      overview:
        "Every write commits instantly to local SQLite and syncs on reconnect via PowerSync. A server-side approval state machine enforces maker-checker controls on every money-moving action.",
      challenge:
        "Site crews often have no signal, but expenses, bills and photos still need to be recorded and approved safely. Photo uploads were taking far too long.",
      built: [
        "Instant offline writes on SQLite",
        "PowerSync sync on reconnect",
        "A maker-checker approval state machine on the server",
        "The diagnosis and fix of a head-of-line blocking bug in the photo-upload queue",
      ],
      results: [
        // No counter: a count-down to "~0 min" would misstate "seconds".
        { display: "~20 min → secs", label: "Photo-upload time" },
      ],
    },
  },  {
    slug: "mnky-mob",
    title: "MNKY MOB",
    lines: ["MNKY MOB"],
    kind: "Website",
    tags: ["Online shop", "WhatsApp", "Motion"],
    description:
      "Online shop for a streetwear label, loud and red. Pick a tee, size and colour, and the whole order goes to the shop on WhatsApp.",
    year: "2026",
    stack: ["Vite", "JavaScript", "GSAP", "Lenis"],
    links: [{ label: "Visit the website", href: "https://mnkymob.com/" }],
    alt: "The first screen of the MNKY MOB shop: a black monkey in a cap on bright red",
    shots: [
      { file: "2", alt: "The collection with prices" },
      { file: "3", alt: "The parts of a tee, explained while you scroll" },
      { file: "4", alt: "The street issue lookbook" },
      { file: "p1", alt: "The shop on a phone", tall: 780 / 1688 },
      { file: "p2", alt: "The collection on a phone", tall: 780 / 1688 },
    ],
    caseStudy: {
      role: "Design and development",
      summary: "A shop with the attitude of the label: big type, one red, and a tee that turns up everywhere.",
      overview:
        "MNKY MOB sells heavyweight tees. The page tells the story of the label, shows the collection, takes a tee apart to explain its fabric, print and fit, and sends the finished order to WhatsApp. There is no payment step to get lost in.",
      built: [
        "A bag with sizes, colours and quantities",
        "Orders written out and sent to WhatsApp",
        "A link for every single product",
        "A colour filter over the whole collection",
        "Scroll scenes with GSAP, ScrollTrigger and SplitText",
      ],
    },
  },
  {
    slug: "jova-chain",
    title: "Jova Chain",
    lines: ["Jova Chain"],
    kind: "Website",
    tags: ["Next.js", "Web3", "Motion"],
    description:
      "Website of the Jova Chain blockchain, the home of Jova Wallet: an Ethereum Layer 2 for creators, brands and communities.",
    year: "2026",
    company: "Coding Legends",
    stack: ["Next.js", "React"],
    links: [{ label: "Visit the website", href: "https://www.jovachain.io/" }],
    alt: "The Jova Chain website: Jova Social on a laptop",
    shots: [
      { file: "2", alt: "The wallet tour: one wallet, every chain you use" },
      { file: "3", alt: "The first screen of the Jova Chain website: The blockchain for creators, brands and communities" },
      { file: "4", alt: "The products of the Jova ecosystem" },
      { file: "p1", alt: "The Jova Chain website on a phone", tall: 780 / 1688 },
      { file: "p2", alt: "The wallet tour on a phone", tall: 780 / 1688 },
    ],
    caseStudy: {
      role: "Web development",
      summary: "The website of the Jova Chain blockchain, with Jova Wallet and Jova Social on the same page.",
      overview:
        "Jova Chain is the blockchain, Jova Wallet is its app. The website explains both to people who create, not only to people who trade. While you scroll, a phone goes through the wallet and a laptop through the social network, screen by screen.",
      built: [
        "A tour of Jova Wallet that changes the phone's screen while you scroll",
        "The same for Jova Social on a laptop",
        "The token, the road map and the most frequent questions",
        "Links to both app stores and to the social network",
      ],
    },
  },
  {
    slug: "aasl-access-control",
    title: "AASL Airport Access Control Platform",
    lines: ["AASL Airport Access", "Control Platform"],
    kind: "System",
    tags: ["Real-time", "Backend", "Web"],
    description:
      "Real-time UHF RFID and facial-recognition access control for airport personnel, cutting scan-to-display latency from ~2s to ~50–200ms.",
    year: "2026",
    company: "Coding Legends",
    stack: ["NestJS", "Next.js", "Socket.io", "TimescaleDB"],
    caseStudy: {
      role: "Backend & Web Engineer",
      summary:
        "A real-time access-control platform for airports, combining UHF RFID tracking and facial recognition to authorize personnel movement.",
      overview:
        "Built for Airport and Aviation Sri Lanka (AASL). The platform authorizes personnel movement against an external permit authority, using UHF RFID tracking and facial recognition, and shows every scan on a live monitoring console.",
      challenge:
        "UHF readers stream binary frames over persistent TCP connections. Every scan has to be authorized and reach the security console almost instantly. The system must survive restarts without losing state, and access must fail closed.",
      built: [
        "The RFID backend in NestJS over persistent TCP to UHF readers (binary protocol)",
        "A Socket.io gateway for live updates",
        "An in-memory O(1) authorization engine with full restart durability",
        "Movement detection from antenna pairings (in/out direction)",
        "A 3-tier TimescaleDB data lifecycle",
        "Streaming CSV exports",
        "Fail-closed RBAC",
        "A rebuilt live monitoring console in Next.js",
      ],
      results: [
        {
          display: "~2s → 50ms",
          label: "Scan-to-display latency (~50–200ms)",
          counter: { from: 2000, to: 50, prefix: "~2s → ", suffix: "ms" },
        },
      ],
    },
  },  {
    slug: "fodo",
    title: "FODO",
    lines: ["FODO"],
    kind: "Website",
    tags: ["Online shop", "WhatsApp", "Motion"],
    description:
      "Online shop for streetwear made in Ceylon. Pick a piece, colour and size, fill the bag, and send the order to WhatsApp.",
    year: "2026",
    stack: ["Next.js 16", "React 19", "Tailwind CSS", "Motion", "Lenis"],
    links: [{ label: "Visit the website", href: "https://fodo-official.vercel.app/" }],
    alt: "The first screen of the FODO shop: four people in FODO tees and the words Wear the movement",
    shots: [
      { file: "2", alt: "The collection with all its colours" },
      { file: "3", alt: "The lookbook" },
      { file: "4", alt: "The unboxing offer" },
      { file: "p1", alt: "The shop on a phone", tall: 780 / 1688 },
      { file: "p2", alt: "The collection on a phone", tall: 780 / 1688 },
    ],
    caseStudy: {
      role: "Design and development",
      summary: "A one-page shop that feels like the label's own feed: people first, product second.",
      overview:
        "The page opens with the people who wear FODO, goes on to the collection with every colour of every piece, a sideways lookbook and the packing room, and ends with an order that is sent to WhatsApp.",
      built: [
        "A bag with colour, size and quantity",
        "Orders with delivery details sent to WhatsApp",
        "Photos that change with the chosen colour",
        "A lookbook that moves sideways while you scroll",
        "All products, prices and sizes in one simple file",
      ],
    },
  },
  {
    slug: "corso",
    title: "CORSO",
    lines: ["CORSO"],
    kind: "Website",
    tags: ["Online shop", "WhatsApp", "Motion"],
    description:
      "Online shop for limited oversized drops from Colombo, with film clips of each campaign and orders over WhatsApp.",
    year: "2026",
    stack: ["Vite", "React 19", "TypeScript", "Tailwind CSS", "Motion", "Zustand"],
    links: [{ label: "Visit the website", href: "https://corso-clothing.vercel.app/" }],
    alt: "The first screen of the CORSO shop: the name in huge letters over a photo of a white shirt",
    shots: [
      { file: "2", alt: "The collection" },
      { file: "3", alt: "The street issue campaign" },
      { file: "4", alt: "The opening photo while it grows" },
      { file: "p1", alt: "The shop on a phone", tall: 780 / 1688 },
      { file: "p2", alt: "The collection on a phone", tall: 780 / 1688 },
    ],
    caseStudy: {
      role: "Design and development",
      summary: "One word as wide as the screen, then the clothes.",
      overview:
        "CORSO releases small drops. The shop gives each campaign its own film and page, keeps the bag even after the window is closed, and hands the order over on WhatsApp.",
      built: [
        "A bag that is still there on the next visit",
        "Orders written out and sent to WhatsApp",
        "Campaign films that load only when they are seen",
        "Filters for tees, shirts, polos and full sleeves",
        "A static site that can be hosted anywhere",
      ],
    },
  },
  {
    slug: "vellaro",
    title: "Vellaro",
    lines: ["Vellaro"],
    kind: "Website",
    tags: ["Online shop", "WhatsApp", "Motion"],
    description:
      "Online shop for heavy oversized tees from Kurunegala. Two tees in the bag bring free delivery, and the order goes out on WhatsApp.",
    year: "2026",
    stack: ["Vite", "React 19", "Tailwind CSS", "Motion", "Lenis"],
    links: [{ label: "Visit the website", href: "https://vellaro-lk.vercel.app/" }],
    alt: "The first screen of the Vellaro shop: two people in printed tees before the word Everyday",
    shots: [
      { file: "2", alt: "The drop with its filters" },
      { file: "3", alt: "The lookbook" },
      { file: "4", alt: "More prints of the collection" },
      { file: "p1", alt: "The shop on a phone", tall: 780 / 1688 },
      { file: "p2", alt: "The drop on a phone", tall: 780 / 1688 },
    ],
    caseStudy: {
      role: "Design and development",
      summary: "A light, friendly shop for a tee that is worn every day.",
      overview:
        "Shoppers look through the prints, choose colours and sizes, and see at once when the second tee has earned them free delivery. The whole bag goes to WhatsApp as one message.",
      built: [
        "A bag that knows when delivery is free",
        "Orders written out and sent to WhatsApp",
        "Colours and photos for every print",
        "Filters by kind of print",
        "A lookbook with moving pictures",
      ],
    },
  },
  {
    slug: "techsalary-lk",
    title: "TechSalary LK",
    lines: ["TechSalary LK"],
    kind: "System",
    tags: ["Cloud-native", "Kubernetes", "CI/CD"],
    description:
      "Salary-transparency platform built as 7 containerised microservices on Azure AKS, with a BFF gateway and zero-downtime rolling deploys.",
    year: "2026",
    company: "Independent",
    stack: ["Docker", "Kubernetes (Azure AKS)", "GitHub Actions", "Jest"],
    caseStudy: {
      role: "Cloud & Backend Engineer",
      summary:
        "A salary-transparency web app built as 7 containerised microservices on Azure Kubernetes Service.",
      overview:
        "A Backend-for-Frontend gateway handles JWT auth and routing in front of 7 services. A community approval workflow publishes submissions after 3 upvotes, and published submissions feed search and aggregate statistics.",
      challenge: "Run many small services reliably and deploy them without downtime.",
      built: [
        "7 containerised microservices",
        "A BFF gateway with JWT auth",
        "The 3-upvote approval workflow",
        "Full CI/CD in GitHub Actions: parallel Jest tests, Docker builds to Azure Container Registry, and kubectl rolling updates",
      ],
      results: [
        { display: "Zero-downtime", label: "Rolling deploys" },
        { display: "7", label: "Services on AKS", counter: { from: 0, to: 7 } },
      ],
    },
  },  {
    slug: "uhf-rfid-scanner",
    title: "Android UHF RFID Handheld Scanner",
    lines: ["Android UHF RFID", "Handheld Scanner"],
    kind: "App",
    tags: ["Android", "Hardware", "IoT"],
    description:
      "Native Android app reading UHF tag EPC data over serial in real time, with ML Kit QR ticket and member verification.",
    year: "2026",
    company: "Coding Legends",
    stack: ["Kotlin", "Jetpack Compose", "Retrofit", "ML Kit"],
    caseStudy: {
      role: "Android Engineer",
      summary: "A native Android app for handheld UHF RFID devices, built for AASL.",
      overview:
        "The app interfaces with the UHFRManager hardware SDK over a serial port to read tag EPC data in real time, uploads scans to a REST API, and verifies tickets and members through ML Kit QR scanning.",
      challenge:
        "Talk to scanner hardware directly, read tags continuously without dropping scans, and verify people in the field.",
      built: [
        "UHFRManager SDK integration over serial",
        "Real-time EPC reads",
        "Scan upload to a REST API",
        "ML Kit QR ticket and member verification",
        "JWT authentication with token refresh",
        "Configurable backend URLs",
      ],
      results: [
        {
          display: "Real-time",
          label: "Ticket and member verification on handheld devices",
        },
      ],
    },
  },  {
    slug: "ai-chatbot-backend",
    title: "AI Chatbot Backend",
    lines: ["AI Chatbot", "Backend"],
    kind: "System",
    tags: ["AI", "RAG", "Backend"],
    description:
      "Spring AI chatbot using retrieval-augmented generation over a product PDF knowledge base, exposed through REST endpoints.",
    year: "2025",
    company: "DMS Software Technologies",
    stack: ["Spring AI", "OpenAI API", "RAG"],
    caseStudy: {
      role: "Software Engineer Intern",
      summary:
        "A chatbot backend using Spring AI with retrieval-augmented generation over a product PDF knowledge base.",
      overview:
        "REST endpoints expose domain-specific AI support, grounded in the company's own product documentation.",
      challenge:
        "Answer product questions accurately from internal documents instead of general model knowledge.",
      built: [
        "A Spring AI service",
        "A RAG pipeline over a PDF knowledge base",
        "REST endpoints for domain-specific support",
      ],
      results: [
        { display: "100+", label: "Daily queries handled", counter: { from: 0, to: 100, suffix: "+" } },
        { display: "50%", label: "Fewer manual support tickets", counter: { from: 0, to: 50, suffix: "%" } },
      ],
      resultsNote: "Measured on the deployed OpenAI + RAG support chatbot at DMS.",
    },
  },
];

export const projects: Project[] = entries.map((p, i) => ({ ...p, index: String(i + 1).padStart(2, "0") }));

/** The six that stand on the water of the home page. */
export const featured = projects.slice(0, 6);

export const projectSlugs = projects.map((p) => p.slug);

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}

/** Wrap-around neighbours for Prev/Next pills (§4.1). */
export function getNeighbours(slug: string): { prev: Project; next: Project } {
  const i = projects.findIndex((p) => p.slug === slug);
  const n = projects.length;
  return { prev: projects[(i - 1 + n) % n], next: projects[(i + 1) % n] };
}

export const work = {
  eyebrow: "Selected Work",
  title: ["SYSTEMS BUILT", "FOR PRODUCTION"],
  counter: `${projects.length} Projects`,
  viewAll: "View All Works",
  /** The page with all of them. */
  all: {
    title: "All work",
    everything: "Everything",
    plural: { Website: "Websites", App: "Apps", Game: "Games", System: "Systems" },
    /** Over the ones without pictures. */
    more: "Behind the scenes",
  },
  /** Under the last row of pictures in the water. */
  hint: { mouse: "Move over the pictures to look closer. Click one to open it.", touch: "Swipe to see them all. Tap one to open it." },
} as const;
