import { textIncludes, unique } from "./text";

export const TECH_SKILLS = [
  "JavaScript", "TypeScript", "React", "Next.js", "Vue", "Angular", "Node.js",
  "Express", "HTML", "CSS", "Tailwind", "Redux", "GraphQL", "REST", "Python",
  "Django", "Flask", "FastAPI", "Pandas", "NumPy", "Java", "Spring", "Kotlin",
  "C#", "C++", ".NET", "Go", "Rust", "Ruby", "Rails", "PHP", "Laravel", "Swift",
  "SQL", "PostgreSQL", "MySQL", "SQLite", "MongoDB", "Redis", "Prisma", "Docker",
  "Kubernetes", "AWS", "GCP", "Azure", "Terraform", "Linux", "Git", "CI/CD",
  "GitHub Actions", "Jest", "Playwright", "Selenium", "Figma", "TensorFlow",
  "PyTorch", "Spark", "Hadoop", "Airflow", "dbt", "Snowflake", "BigQuery",
  "Kafka", "RabbitMQ", "Elasticsearch", "Nginx", "Webpack", "Vite", "Svelte",
  "React Native", "Flutter", "Android", "iOS", "Scala", "Elixir", "Haskell",
  "MATLAB", "Tableau", "Power BI", "Looker", "Excel", "Salesforce",
  "SAP", "Jira", "Confluence", "Agile", "Scrum", "Microservices", "gRPC",
  "OAuth", "JWT", "SAML", "Cypress", "Storybook", "WebSockets", "WebRTC",
  "Three.js", "D3", "Sass", "Bootstrap", "Material UI", "Shadcn", "tRPC",
  "NestJS", "Fastify", "Hono", "Deno", "Bun", "Supabase", "Firebase",
  "DynamoDB", "Cassandra", "Neo4j", "Pinecone", "LangChain", "OpenAI",
  "LLM", "RAG", "NLP", "Computer Vision", "MLOps", "Pandas", "scikit-learn",
  "XGBoost", "Hugging Face", "CUDA", "Bash", "PowerShell", "Ansible",
  "Jenkins", "CircleCI", "Datadog", "Prometheus", "Grafana", "Sentry",
  "New Relic", "Splunk", "Wireshark", "TCP/IP", "DNS", "HTTP", "Webpack",
  "esbuild", "Rollup", "pnpm", "npm", "Yarn", "Monorepo", "Turborepo",
  "SOLID", "TDD", "Unit Testing", "Integration Testing", "System Design",
  "Distributed Systems", "Data Structures", "Algorithms", "OOP",
];

export const SOFT_SKILLS = [
  "Communication", "Leadership", "Teamwork", "Problem Solving", "Mentoring",
  "Collaboration", "Stakeholder Management", "Presentation", "Negotiation",
  "Adaptability", "Time Management", "Critical Thinking", "Writing",
  "Customer Service", "Conflict Resolution", "Coaching",
];

const ALIASES: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  node: "nodejs",
  nodejs: "nodejs",
  reactjs: "react",
  postgres: "postgresql",
  golang: "go",
  k8s: "kubernetes",
  dotnet: ".net",
  csharp: "c#",
  cpp: "c++",
  sklearn: "scikit-learn",
  powerbi: "power bi",
  reactnative: "react native",
  nextjs: "next.js",
  vuejs: "vue",
  ci: "ci/cd",
};

export function canonicalSkill(value: string): string {
  const compact = value.toLowerCase().replace(/[^a-z0-9+#./]+/g, "");
  const spaced = value.toLowerCase().replace(/[^a-z0-9+#./]+/g, " ").trim();
  return ALIASES[compact] ?? ALIASES[spaced.replace(/\s+/g, "")] ?? spaced;
}

export function skillsMatch(left: string, right: string): boolean {
  const a = canonicalSkill(left);
  const b = canonicalSkill(right);
  if (!a || !b) return false;
  return a === b;
}

export function skillCategory(name: string): "technical" | "soft" {
  return SOFT_SKILLS.some((skill) => skillsMatch(skill, name)) ? "soft" : "technical";
}

function appears(haystack: string, skill: string): boolean {
  return textIncludes(haystack, skill);
}

export function extractSkillNames(text: string): string[] {
  const found: string[] = [];
  for (const skill of [...TECH_SKILLS, ...SOFT_SKILLS]) {
    if (appears(text, skill)) found.push(skill);
  }
  return unique(found);
}

export function sameSkillFamily(left: string, right: string): boolean {
  const families = [
    ["javascript", "typescript", "node.js", "react", "vue", "angular", "next.js", "express"],
    ["python", "django", "flask", "fastapi", "pandas", "numpy"],
    ["java", "spring", "kotlin"],
    ["c#", ".net"],
    ["aws", "gcp", "azure", "docker", "kubernetes", "terraform"],
    ["sql", "postgresql", "mysql", "sqlite"],
    ["react native", "flutter", "android", "ios"],
  ];
  return families.some(
    (family) =>
      family.some((item) => skillsMatch(item, left)) &&
      family.some((item) => skillsMatch(item, right)) &&
      !skillsMatch(left, right),
  );
}
