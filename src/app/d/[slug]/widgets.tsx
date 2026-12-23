import Link from "next/link";
import type { HoursData } from "@/lib/hours-data";
import type { PublicDashboardSummary } from "@/lib/public-dashboard";
import type { PartitionedReleases } from "@/lib/releases";
import type { ReportLinkRecord } from "@/lib/report-links";
import type { StatusData } from "@/lib/status-data";
import type { WidgetDefinition, WidgetKey } from "@/lib/widgets";
import { HoursWidget } from "./hours-widget";
import { ReleasesWidget } from "./releases-widget";
import { ReportsWidget } from "./reports-widget";
import { StatusWidget } from "./status-widget";

export function DashboardIdentity({ dashboard }: { dashboard: PublicDashboardSummary }) {
  return (
    <header className="flex items-center gap-[14px] border-b border-line pb-6">
      {dashboard.logoUrl ? (
        // biome-ignore lint/performance/noImgElement: logo URLs point at arbitrary admin-entered hosts, so next/image optimisation cannot be configured per host.
        <img
          src={dashboard.logoUrl}
          alt={`${dashboard.name} logo`}
          className="h-12 w-12 shrink-0 object-contain"
        />
      ) : null}
      <div>
        <h1 className="text-[22px] leading-[1.25] font-semibold tracking-[-0.01em]">{dashboard.name}</h1>
        <p className="text-muted">{dashboard.clientName}</p>
      </div>
    </header>
  );
}

export function WidgetTabs({
  dashboardPath,
  widgets,
  selectedKey,
}: {
  /** `/` on the dashboard's own domain, otherwise `/d/[slug]`. */
  dashboardPath: string;
  widgets: readonly WidgetDefinition[];
  selectedKey: WidgetKey | null;
}) {
  return (
    <nav aria-label="Widgets" className="grid auto-cols-fr grid-flow-col gap-2 border-b border-line py-4">
      {widgets.map((widget) => {
        const selected = widget.key === selectedKey;
        return (
          <Link
            key={widget.key}
            href={`${dashboardPath}?widget=${widget.key}`}
            aria-current={selected ? "page" : undefined}
            className={`rounded-full px-4 py-[9px] text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              selected ? "bg-ink text-white" : "text-muted hover:bg-subtle"
            }`}
          >
            {widget.tabLabel}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The content of one switched-on widget. RD-11 builds Hours, RD-12 builds Status, RD-13 builds
 * Releases and RD-14 builds Reports, leaving the page's access, header, tab order and selection
 * alone.
 */
function WidgetContent({
  widgetKey,
  hoursData,
  statusData,
  releasesData,
  reportLinksData,
}: {
  widgetKey: WidgetKey;
  hoursData: HoursData | null;
  statusData: StatusData | null;
  releasesData: PartitionedReleases | null;
  reportLinksData: ReportLinkRecord[] | null;
}) {
  switch (widgetKey) {
    case "hours":
      return hoursData ? <HoursWidget data={hoursData} /> : null;
    case "status":
      return statusData ? <StatusWidget data={statusData} /> : null;
    case "releases":
      return releasesData ? <ReleasesWidget data={releasesData} /> : null;
    case "reports":
      return reportLinksData ? <ReportsWidget links={reportLinksData} /> : null;
  }
}

export function PublicWidget({
  widget,
  hoursData,
  statusData,
  releasesData,
  reportLinksData,
}: {
  widget: WidgetDefinition;
  hoursData: HoursData | null;
  statusData: StatusData | null;
  releasesData: PartitionedReleases | null;
  reportLinksData: ReportLinkRecord[] | null;
}) {
  return (
    <section className="pt-7">
      <h2 className="text-xl leading-[1.3] font-semibold tracking-[-0.01em]">{widget.heading}</h2>
      <WidgetContent
        widgetKey={widget.key}
        hoursData={hoursData}
        statusData={statusData}
        releasesData={releasesData}
        reportLinksData={reportLinksData}
      />
    </section>
  );
}
