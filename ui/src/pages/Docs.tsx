import { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "@/lib/router";
import { ArrowLeft, ChevronRight, Search, X } from "lucide-react";
import { cn } from "../lib/utils";
import { useTheme } from "../context/ThemeContext";
import { getDocsNav, getDocPage, getAllDocPages } from "../lib/docs-content";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

const DEFAULT_PAGE = "start/what-is-arkvo";

export function Docs() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const docsNav = getDocsNav(lang);
  const currentSlug = searchParams.get("page") ?? DEFAULT_PAGE;
  const page = getDocPage(currentSlug, lang);
  const contentRef = useRef<HTMLDivElement>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [expandedTabs, setExpandedTabs] = useState<Set<string>>(() => {
    // Expand the tab that contains the current page
    const initial = new Set<string>();
    for (const section of docsNav) {
      for (const group of section.groups) {
        if (group.pages.includes(currentSlug)) {
          initial.add(section.tab);
        }
      }
    }
    if (initial.size === 0) initial.add(docsNav[0].tab);
    return initial;
  });

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    { slug: string; title: string; snippet: string }[]
  >([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const q = searchQuery.toLowerCase();
    const results = getAllDocPages(lang)
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.body.toLowerCase().includes(q)
      )
      .slice(0, 20)
      .map((p) => {
        let snippet = "";
        const bodyLower = p.body.toLowerCase();
        const idx = bodyLower.indexOf(q);
        if (idx >= 0) {
          const start = Math.max(0, idx - 60);
          const end = Math.min(p.body.length, idx + q.length + 60);
          snippet =
            (start > 0 ? "..." : "") +
            p.body.slice(start, end).replace(/\n/g, " ") +
            (end < p.body.length ? "..." : "");
        }
        return { slug: p.slug, title: p.title, snippet };
      });
    setSearchResults(results);
  }, [searchQuery]);

  // Scroll to top when page changes
  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [currentSlug]);

  function navigateTo(slug: string) {
    setSearchParams({ page: slug });
    setSearchQuery("");
    // Expand the tab containing this page
    for (const section of docsNav) {
      for (const group of section.groups) {
        if (group.pages.includes(slug)) {
          setExpandedTabs((prev) => new Set(prev).add(section.tab));
        }
      }
    }
  }

  function toggleTab(tab: string) {
    setExpandedTabs((prev) => {
      const next = new Set(prev);
      if (next.has(tab)) next.delete(tab);
      else next.add(tab);
      return next;
    });
  }

  // Find prev/next pages for navigation
  const allSlugs = docsNav.flatMap((s) => s.groups.flatMap((g) => g.pages));
  const currentIndex = allSlugs.indexOf(currentSlug);
  const prevSlug = currentIndex > 0 ? allSlugs[currentIndex - 1] : null;
  const nextSlug = currentIndex < allSlugs.length - 1 ? allSlugs[currentIndex + 1] : null;
  const prevPage = prevSlug ? getDocPage(prevSlug, lang) : null;
  const nextPage = nextSlug ? getDocPage(nextSlug, lang) : null;

  return (
    <div className="flex h-dvh bg-background text-foreground overflow-hidden">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-background shrink-0 transition-[width] duration-150",
          sidebarOpen ? "w-72" : "w-0"
        )}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t("docs.back")}</span>
          </button>
          <span className="text-sm font-semibold ml-auto">{t("docs.title")}</span>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-border">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={t("docs.searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md border border-border bg-muted/30 py-1.5 pl-8 pr-8 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Search results or nav */}
        <nav className="flex-1 overflow-y-auto py-2">
          {searchQuery.trim() ? (
            <div className="px-2">
              {searchResults.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground">{t("docs.noResults")}</p>
              ) : (
                searchResults.map((r) => (
                  <button
                    key={r.slug}
                    onClick={() => navigateTo(r.slug)}
                    className="w-full text-left rounded-md px-3 py-2 hover:bg-accent transition-colors"
                  >
                    <div className="text-sm font-medium">{r.title}</div>
                    {r.snippet && (
                      <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {r.snippet}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          ) : (
            docsNav.map((section) => (
              <div key={section.tab} className="mb-1">
                <button
                  onClick={() => toggleTab(section.tab)}
                  className="flex w-full items-center gap-1.5 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ChevronRight
                    className={cn(
                      "h-3 w-3 transition-transform",
                      expandedTabs.has(section.tab) && "rotate-90"
                    )}
                  />
                  {section.tab}
                </button>
                {expandedTabs.has(section.tab) &&
                  section.groups.map((group) => (
                    <div key={group.group} className="mb-1">
                      {section.groups.length > 1 && (
                        <div className="px-4 pl-7 py-1 text-[11px] font-medium text-muted-foreground/70 uppercase tracking-wider">
                          {group.group}
                        </div>
                      )}
                      {group.pages.map((slug) => {
                        const p = getDocPage(slug, lang);
                        return (
                          <button
                            key={slug}
                            onClick={() => navigateTo(slug)}
                            className={cn(
                              "block w-full text-left px-4 pl-7 py-1.5 text-[13px] transition-colors",
                              currentSlug === slug
                                ? "bg-accent text-foreground font-medium"
                                : "text-foreground/70 hover:bg-accent/50 hover:text-foreground"
                            )}
                          >
                            {p?.title ?? slug}
                          </button>
                        );
                      })}
                    </div>
                  ))}
              </div>
            ))
          )}
        </nav>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="flex items-center gap-3 px-6 py-3 border-b border-border shrink-0">
          {!sidebarOpen && (
            <button
              onClick={() => setSidebarOpen(true)}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              {t("docs.menu")}
            </button>
          )}
          {sidebarOpen && (
            <button
              onClick={() => setSidebarOpen(false)}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              {t("docs.hideSidebar")}
            </button>
          )}
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {docsNav.map((section) =>
              section.groups.map((group) =>
                group.pages.includes(currentSlug) ? (
                  <span key={section.tab + group.group} className="flex items-center gap-1.5">
                    <span>{section.tab}</span>
                    {section.groups.length > 1 && (
                      <>
                        <ChevronRight className="h-3 w-3" />
                        <span>{group.group}</span>
                      </>
                    )}
                    <ChevronRight className="h-3 w-3" />
                    <span className="text-foreground font-medium">{page?.title}</span>
                  </span>
                ) : null
              )
            )}
          </div>
        </header>

        {/* Content */}
        <div ref={contentRef} className="flex-1 overflow-y-auto">
          <article className="max-w-3xl mx-auto px-6 py-8">
            {page ? (
              <>
                <h1 className="text-2xl font-bold mb-2">{page.title}</h1>
                {page.summary && (
                  <p className="text-base text-muted-foreground mb-6">{page.summary}</p>
                )}
                <div
                  className={cn(
                    "prose prose-sm max-w-none",
                    "prose-headings:font-semibold prose-headings:text-foreground",
                    "prose-h2:text-lg prose-h2:mt-8 prose-h2:mb-3",
                    "prose-h3:text-base prose-h3:mt-6 prose-h3:mb-2",
                    "prose-p:leading-relaxed prose-p:my-3",
                    "prose-li:leading-relaxed",
                    "prose-pre:bg-muted/50 prose-pre:border prose-pre:border-border prose-pre:rounded-lg",
                    "prose-code:text-[13px] prose-code:before:content-none prose-code:after:content-none",
                    "prose-table:my-4 prose-th:px-3 prose-th:py-2 prose-td:px-3 prose-td:py-2",
                    "prose-a:text-primary prose-a:no-underline hover:prose-a:underline",
                    "prose-strong:text-foreground",
                    "prose-blockquote:border-l-primary/50 prose-blockquote:text-muted-foreground",
                    "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
                    theme === "command" && "prose-invert"
                  )}
                >
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      // Strip Mintlify-specific <Card> components — render as links
                      // @ts-expect-error -- custom element not in JSX types
                      Card: ({ title, href, children }: { title?: string; href?: string; children?: React.ReactNode }) => {
                        if (href) {
                          const slug = href.replace(/^\//, "");
                          return (
                            <button
                              onClick={() => navigateTo(slug)}
                              className="block w-full text-left my-4 rounded-lg border border-border p-4 hover:bg-accent/50 transition-colors"
                            >
                              <div className="font-medium">{title}</div>
                              {children && (
                                <div className="text-sm text-muted-foreground mt-1">
                                  {children}
                                </div>
                              )}
                            </button>
                          );
                        }
                        return <div className="my-4 rounded-lg border border-border p-4">{children}</div>;
                      },
                      // Internal doc links
                      a: ({ href, children }) => {
                        if (href?.startsWith("/") && !href.startsWith("/api/")) {
                          const slug = href.replace(/^\//, "");
                          if (getDocPage(slug, lang)) {
                            return (
                              <button
                                onClick={() => navigateTo(slug)}
                                className="text-primary hover:underline"
                              >
                                {children}
                              </button>
                            );
                          }
                        }
                        return (
                          <a href={href} rel="noreferrer" target="_blank">
                            {children}
                          </a>
                        );
                      },
                    }}
                  >
                    {page.body}
                  </Markdown>
                </div>

                {/* Prev / Next navigation */}
                <div className="flex items-stretch gap-4 mt-12 pt-6 border-t border-border">
                  {prevPage ? (
                    <button
                      onClick={() => navigateTo(prevSlug!)}
                      className="flex-1 text-left rounded-lg border border-border p-4 hover:bg-accent/50 transition-colors"
                    >
                      <div className="text-xs text-muted-foreground mb-1">{t("docs.previous")}</div>
                      <div className="text-sm font-medium">{prevPage.title}</div>
                    </button>
                  ) : (
                    <div className="flex-1" />
                  )}
                  {nextPage ? (
                    <button
                      onClick={() => navigateTo(nextSlug!)}
                      className="flex-1 text-right rounded-lg border border-border p-4 hover:bg-accent/50 transition-colors"
                    >
                      <div className="text-xs text-muted-foreground mb-1">{t("docs.next")}</div>
                      <div className="text-sm font-medium">{nextPage.title}</div>
                    </button>
                  ) : (
                    <div className="flex-1" />
                  )}
                </div>
              </>
            ) : (
              <div className="py-12 text-center">
                <h2 className="text-lg font-semibold mb-2">{t("docs.pageNotFound")}</h2>
                <p className="text-sm text-muted-foreground mb-4">
                  {t("docs.pageNotFoundDesc", { slug: currentSlug })}
                </p>
                <button
                  onClick={() => navigateTo(DEFAULT_PAGE)}
                  className="text-sm text-primary hover:underline"
                >
                  {t("docs.goToIntro")}
                </button>
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
