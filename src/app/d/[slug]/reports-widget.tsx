import { formatReportDate, type ReportLinkRecord, sortReportLinksNewestFirst } from "@/lib/report-links";

const EMPTY_MESSAGE = "No report links yet.";

function DocumentIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
      aria-hidden="true"
    >
      <rect x="5" y="3.5" width="14" height="17" rx="3" />
      <path d="M9 9h6M9 13h4" />
    </svg>
  );
}

/**
 * Public Reports & Documentation widget: one card per link with its report date, newest first.
 * Links open in a new tab and are not marked as external.
 */
export function ReportsWidget({ links }: { links: ReportLinkRecord[] }) {
  const sortedLinks = sortReportLinksNewestFirst(links);

  if (sortedLinks.length === 0) {
    return <p className="mt-5 text-muted">{EMPTY_MESSAGE}</p>;
  }

  return (
    <div className="mt-5 grid gap-3.5">
      {sortedLinks.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex items-center gap-4 rounded-xl border border-line px-5 py-[18px]"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-subtle">
            <DocumentIcon />
          </span>
          <span>
            <strong className="block text-[17px] font-semibold group-hover:underline">{link.title}</strong>
            <span className="text-muted">{formatReportDate(link.reportDate)}</span>
          </span>
        </a>
      ))}
    </div>
  );
}
