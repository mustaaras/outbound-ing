import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { DynamicBackground } from "@/components/dynamic-background";
import { ThemeToggle } from "@/components/theme-toggle";
import { CHANGELOG_ENTRIES, type ChangelogTag } from "@/lib/changelog";
import { buildChangelogJsonLd, safeJsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Changelog — Product Updates",
  description:
    "Public release notes, new features, improvements, and fixes for outbound.ing.",
  alternates: {
    canonical: "/changelog",
  },
  openGraph: {
    title: "Changelog — Product Updates | outbound.ing",
    description:
      "Public release notes, new features, improvements, and fixes for outbound.ing.",
    url: "/changelog",
  },
};

function tagStyles(tag: ChangelogTag): string {
  if (tag === "New") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (tag === "Improved") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400";
  }
  return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400";
}

export default function ChangelogPage() {
  return (
    <div className="relative isolate min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(buildChangelogJsonLd()) }}
      />
      <DynamicBackground variant="subtle" />
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/85 backdrop-blur dark:border-white/10 dark:bg-[#09090b]/85">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandLogo size="sm" />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to home
        </Link>

        <h1 className="mt-6 text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
          Changelog
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Product updates, improvements, and fixes shipped to outbound.ing.
        </p>

        <div className="mt-10 space-y-6">
          {CHANGELOG_ENTRIES.map((entry) => (
            <article
              key={entry.version}
              className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-[#111115]"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-800 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200">
                  {entry.version}
                </span>
                <span className="font-mono text-xs text-zinc-500">
                  {entry.date}
                </span>
              </div>
              <h2 className="mt-3 text-lg font-semibold text-zinc-900 dark:text-white">
                {entry.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {entry.summary}
              </p>
              <ul className="mt-4 space-y-2.5 border-t border-zinc-200 pt-4 text-sm text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                {entry.changes.map((change, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex w-[68px] shrink-0 justify-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tagStyles(
                        change.tag
                      )}`}
                    >
                      {change.tag}
                    </span>
                    <span className="leading-relaxed">{change.text}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
