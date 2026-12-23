import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getDashboardById } from "@/lib/dashboards";
import { easternDateOnly } from "@/lib/eastern-date";
import { requireAdminSession } from "@/lib/session";
import { getWeeklyData } from "@/lib/weekly-data";
import {
  addWeeks,
  mondayOf,
  monthLabel,
  monthOfWeek,
  quarterLabel,
  quarterOfWeek,
  resolveWeekParam,
  weekLabel,
} from "@/lib/weeks";
import { toWeeklyDataFormValues } from "./state";
import { WeeklyDataForm } from "./weekly-data-form";

// Rendered per request so builds work without DATABASE_URL and saved values show immediately.
export const dynamic = "force-dynamic";

const linkButtonClass =
  "rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100";

function weekHref(dashboardId: string, week: string): string {
  return `/admin/dashboards/${dashboardId}/data?week=${week}`;
}

export default async function DashboardDataPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ week?: string | string[] }>;
}) {
  await requireAdminSession();
  const { id } = await params;
  const dashboard = await getDashboardById(id);
  if (!dashboard) notFound();

  const query = await searchParams;
  const now = new Date();
  const rawWeek = query.week;
  const week = resolveWeekParam(rawWeek, now);
  if (rawWeek !== week) redirect(weekHref(dashboard.id, week));

  const currentWeek = mondayOf(easternDateOnly(now));
  const previousWeek = addWeeks(week, -1);
  const nextWeek = addWeeks(week, 1);
  const data = await getWeeklyData(dashboard.id, week);
  const initialValues = toWeeklyDataFormValues(data);
  const month = monthOfWeek(week);
  const quarter = quarterOfWeek(week);

  return (
    <div className="space-y-8">
      <div>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-gray-600">
          <Link href="/admin/dashboards" className="text-gray-700 underline hover:text-gray-900">
            Dashboards
          </Link>
          <span aria-hidden="true">/</span>
          <Link
            href={`/admin/dashboards/${dashboard.id}`}
            className="text-gray-700 underline hover:text-gray-900"
          >
            {dashboard.name}
          </Link>
          <span aria-hidden="true">/</span>
          <span>Weekly data</span>
        </nav>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Weekly data</h1>
            <p className="mt-1 text-sm text-gray-600">
              {dashboard.name} · {dashboard.clientName} · /d/{dashboard.slug}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/admin/dashboards/${dashboard.id}`} className={linkButtonClass}>
              Settings
            </Link>
          </div>
        </div>
      </div>

      <section className="rounded border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-medium text-gray-900">Week</h2>
            <p className="mt-1 text-sm text-gray-600">{weekLabel(week)}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={weekHref(dashboard.id, previousWeek)} className={linkButtonClass}>
              Previous week
            </Link>
            <Link href={weekHref(dashboard.id, currentWeek)} className={linkButtonClass}>
              This week
            </Link>
            <Link href={weekHref(dashboard.id, nextWeek)} className={linkButtonClass}>
              Next week
            </Link>
          </div>
        </div>
      </section>

      <WeeklyDataForm
        key={`${dashboard.id}:${week}`}
        dashboardId={dashboard.id}
        week={week}
        monthLabel={monthLabel(month)}
        quarterLabel={quarterLabel(quarter)}
        initialValues={initialValues}
      />
    </div>
  );
}
