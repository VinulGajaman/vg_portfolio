/** Tech Stack marquee tiles and the full skills index (DESIGN.md §3.4). */

export type StackTile = {
  name: string;
  /** Media slot id of the white monochrome logo SVG (§5.2). */
  logo: `logo-${string}`;
};

/** 20 tiles, in §3.4 order. */
export const stackTiles: StackTile[] = [
  { name: "NestJS", logo: "logo-nestjs" },
  { name: "Spring Boot", logo: "logo-springboot" },
  { name: "Java", logo: "logo-java" },
  { name: "Next.js", logo: "logo-nextjs" },
  { name: "React", logo: "logo-react" },
  { name: "React Native", logo: "logo-react-native" },
  { name: "Kotlin", logo: "logo-kotlin" },
  { name: "Jetpack Compose", logo: "logo-jetpack-compose" },
  { name: "TypeScript", logo: "logo-typescript" },
  { name: "PostgreSQL", logo: "logo-postgresql" },
  { name: "MySQL", logo: "logo-mysql" },
  { name: "TimescaleDB", logo: "logo-timescaledb" },
  { name: "MongoDB", logo: "logo-mongodb" },
  { name: "Firebase", logo: "logo-firebase" },
  { name: "Docker", logo: "logo-docker" },
  { name: "Kubernetes", logo: "logo-kubernetes" },
  { name: "Azure", logo: "logo-azure" },
  { name: "GitHub Actions", logo: "logo-github-actions" },
  { name: "OpenAI", logo: "logo-openai" },
  { name: "Socket.io", logo: "logo-socketio" },
];

export type SkillGroup = { label: string; items: string[] };

/** The complete skills list, in 9 groups, as the owner of the site gave it. */
export const skillGroups: SkillGroup[] = [
  { label: "Languages", items: ["Java", "Kotlin", "TypeScript", "JavaScript", "SQL"] },
  {
    label: "Frontend & Mobile",
    items: ["React.js", "Next.js", "React Native", "Jetpack Compose", "Tailwind CSS", "Material UI", "HTML5", "CSS3"],
  },
  {
    label: "Cloud & DevOps",
    items: ["AWS", "Microsoft Azure", "Docker", "Kubernetes", "CI/CD", "GitHub Actions", "Nginx", "Git"],
  },
  {
    label: "Backend",
    items: ["Spring Boot", "NestJS", "Node.js", "REST APIs", "gRPC", "WebSockets", "OAuth2", "JWT", "Resilience4j"],
  },
  {
    label: "Databases & Caching",
    items: ["PostgreSQL", "MySQL", "MongoDB", "Redis", "TimescaleDB", "pgvector", "SQLite", "Firebase Firestore"],
  },
  {
    label: "AI Engineering",
    items: ["Agentic AI", "LLM Integration", "RAG", "MCP", "Prompt Engineering", "Spring AI"],
  },
  { label: "Architecture", items: ["Microservices", "Event-Driven Architecture", "System Design", "Apache Kafka"] },
  {
    label: "Blockchain",
    items: ["Ethereum and Bitcoin Wallet Integration", "HD Wallets (BIP-32/39/44)", "Web3j", "ethers.js", "DEX Swap Integration"],
  },
  { label: "Testing & Monitoring", items: ["Unit Testing", "Playwright", "Prometheus", "Grafana"] },
];

export const stack = {
  eyebrow: "Tech Stack",
  centre: "Tools I Build With",
} as const;
