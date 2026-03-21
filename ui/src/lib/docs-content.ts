/**
 * Documentation content imported at build time via Vite's import.meta.glob.
 * Markdown files from docs/en/ and docs/zh-CN/ are bundled as raw strings.
 * The consumer picks a locale and gets the matching pages + navigation.
 */

const rawModules = import.meta.glob("../../../docs/**/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

/** Strip YAML frontmatter and extract title */
function parseFrontmatter(raw: string): { title: string; summary: string; body: string } {
  const match = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/.exec(raw);
  if (!match) return { title: "", summary: "", body: raw };

  const frontmatter = match[1];
  const body = match[2];
  const titleMatch = /^title:\s*(.+)$/m.exec(frontmatter);
  const summaryMatch = /^summary:\s*(.+)$/m.exec(frontmatter);

  return {
    title: titleMatch?.[1]?.trim() ?? "",
    summary: summaryMatch?.[1]?.trim() ?? "",
    body: body.trim(),
  };
}

export interface DocPage {
  slug: string;
  title: string;
  summary: string;
  body: string;
}

/**
 * Normalise the glob key to a locale-prefixed slug.
 * e.g. "../../../docs/en/start/quickstart.md" → "en/start/quickstart"
 */
function toSlug(key: string): string {
  return key
    .replace(/^.*\/docs\//, "")
    .replace(/\.md$/, "");
}

// Build a per-locale page map: locale → (slug → DocPage)
// Slugs stored WITHOUT the locale prefix so nav references stay clean.
const localePages = new Map<string, Map<string, DocPage>>();

for (const [key, raw] of Object.entries(rawModules)) {
  const fullSlug = toSlug(key); // e.g. "en/start/quickstart"
  const slashIdx = fullSlug.indexOf("/");
  if (slashIdx < 0) continue; // skip files not under a locale dir
  const locale = fullSlug.slice(0, slashIdx); // "en" or "zh-CN"
  const slug = fullSlug.slice(slashIdx + 1); // "start/quickstart"
  const { title, summary, body } = parseFrontmatter(raw);

  let map = localePages.get(locale);
  if (!map) {
    map = new Map();
    localePages.set(locale, map);
  }
  map.set(slug, { slug, title, summary, body });
}

function resolveLocale(lang: string): string {
  if (localePages.has(lang)) return lang;
  if (lang.startsWith("zh")) return "zh-CN";
  return "en";
}

export function getDocPage(slug: string, lang = "en"): DocPage | undefined {
  const locale = resolveLocale(lang);
  return localePages.get(locale)?.get(slug);
}

export function getAllDocPages(lang = "en"): DocPage[] {
  const locale = resolveLocale(lang);
  return Array.from(localePages.get(locale)?.values() ?? []);
}

// ── Navigation ─────────────────────────────────────────────────────

export interface NavSection {
  tab: string;
  groups: { group: string; pages: string[] }[];
}

const navEn: NavSection[] = [
  {
    tab: "Get Started",
    groups: [
      {
        group: "Introduction",
        pages: [
          "start/what-is-arkvo",
          "start/quickstart",
          "start/core-concepts",
        ],
      },
    ],
  },
  {
    tab: "User Guide",
    groups: [
      {
        group: "Daily Use",
        pages: [
          "guide/dashboard",
          "guide/company",
          "guide/goals",
          "guide/projects",
          "guide/tasks",
          "guide/agents",
          "guide/how-agents-work",
          "guide/costs",
          "guide/activity",
        ],
      },
    ],
  },
  {
    tab: "FAQ",
    groups: [
      {
        group: "Common Questions",
        pages: [
          "faq/installation",
          "faq/agent-issues",
          "faq/data-and-backup",
        ],
      },
    ],
  },
];

const navZhCN: NavSection[] = [
  {
    tab: "入门",
    groups: [
      {
        group: "介绍",
        pages: [
          "start/what-is-arkvo",
          "start/quickstart",
          "start/core-concepts",
        ],
      },
    ],
  },
  {
    tab: "使用指南",
    groups: [
      {
        group: "日常使用",
        pages: [
          "guide/dashboard",
          "guide/company",
          "guide/goals",
          "guide/projects",
          "guide/tasks",
          "guide/agents",
          "guide/how-agents-work",
          "guide/costs",
          "guide/activity",
        ],
      },
    ],
  },
  {
    tab: "常见问题",
    groups: [
      {
        group: "FAQ",
        pages: [
          "faq/installation",
          "faq/agent-issues",
          "faq/data-and-backup",
        ],
      },
    ],
  },
];

const navByLocale: Record<string, NavSection[]> = {
  en: navEn,
  "zh-CN": navZhCN,
};

export function getDocsNav(lang = "en"): NavSection[] {
  const locale = resolveLocale(lang);
  return navByLocale[locale] ?? navEn;
}

/** @deprecated Use getDocsNav(lang) instead */
export const docsNav = navEn;
