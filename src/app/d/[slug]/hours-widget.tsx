"use client";

import { useState } from "react";
import {
  defaultHoursTab,
  defaultPeriodForTab,
  formatBarPercent,
  formatHours,
  formatUtilization,
  type HoursTab,
  periodsForTab,
  splitBarFractions,
  utilization,
  utilizationBarWidth,
} from "@/lib/hours";
import type { HoursData } from "@/lib/hours-data";
import {
  HOURS_LABEL_ADDITIONAL,
  HOURS_LABEL_AVAILABLE,
  HOURS_LABEL_DEVELOPMENT,
  HOURS_LABEL_PURCHASED,
  HOURS_LABEL_REMAINING,
  HOURS_LABEL_STRATEGY,
  HOURS_LABEL_TOTAL,
  HOURS_LABEL_USED,
  HOURS_LABEL_UTILIZATION,
  HOURS_NO_DATA_MESSAGE,
  HOURS_PERIOD_LABEL,
  HOURS_PERIOD_TYPE_LABEL,
  HOURS_RETAINER_HEADING,
  HOURS_TAB_MONTH,
  HOURS_TAB_QUARTER,
  HOURS_TAB_WEEK,
} from "@/lib/hours-messages";
import type { MonthData } from "@/lib/weekly-data";
import { monthLabel, quarterLabel, weekLabel } from "@/lib/weeks";

const PERIOD_TABS: readonly (readonly [HoursTab, string])[] = [
  ["week", HOURS_TAB_WEEK],
  ["month", HOURS_TAB_MONTH],
  ["quarter", HOURS_TAB_QUARTER],
];

function CalendarIcon() {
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
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </svg>
  );
}

function ChevronIcon() {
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
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function periodLabel(tab: HoursTab, period: string): string {
  switch (tab) {
    case "week":
      return weekLabel(period);
    case "month":
      return monthLabel(period);
    case "quarter":
      return quarterLabel(period);
  }
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line px-[18px] py-4">
      <dt className="text-[15px] text-muted">{label}</dt>
      <dd className="mt-1 text-[26px] leading-[1.25] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function RetainerRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-4 flex justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function SplitBar({
  development,
  strategyDesign,
}: {
  development: number | null;
  strategyDesign: number | null;
}) {
  const fractions = splitBarFractions(development, strategyDesign);
  return (
    <>
      <div className="mt-5 flex h-[9px] overflow-hidden rounded-full bg-subtle">
        {development !== null && fractions.development > 0 ? (
          <i
            className="block h-full bg-development"
            style={{ width: formatBarPercent(fractions.development) }}
          />
        ) : null}
        {strategyDesign !== null && fractions.strategyDesign > 0 ? (
          <i
            className="block h-full bg-strategy"
            style={{ width: formatBarPercent(fractions.strategyDesign) }}
          />
        ) : null}
      </div>
      <div className="mt-2.5 flex justify-between text-[15px] text-muted">
        <span className="flex items-center gap-2">
          <span className="h-[9px] w-[9px] rounded-full bg-development" aria-hidden="true" />
          {HOURS_LABEL_DEVELOPMENT}
        </span>
        <span className="flex items-center gap-2">
          <span className="h-[9px] w-[9px] rounded-full bg-strategy" aria-hidden="true" />
          {HOURS_LABEL_STRATEGY}
        </span>
      </div>
    </>
  );
}

function RetainerBlock({ month }: { month: MonthData | undefined }) {
  const purchased = month?.retainerPurchased ?? null;
  const additional = month?.additionalApproved ?? null;
  const available = month?.available ?? null;
  const used = month?.used ?? null;
  const remaining = month?.remaining ?? null;
  const usedRatio = utilization(used, available);
  const remainingClass = remaining === null ? "" : remaining < 0 ? "text-negative" : "text-positive";

  return (
    <div className="mt-6 border-t border-line pt-6">
      <h3 className="text-[18px] leading-[1.35] font-semibold">{HOURS_RETAINER_HEADING}</h3>
      <dl>
        <RetainerRow label={HOURS_LABEL_PURCHASED} value={formatHours(purchased)} />
        <RetainerRow label={HOURS_LABEL_ADDITIONAL} value={formatHours(additional)} />
        <RetainerRow label={HOURS_LABEL_AVAILABLE} value={formatHours(available)} />
        <RetainerRow label={HOURS_LABEL_USED} value={formatHours(used)} />
      </dl>
      <dl className="mt-[22px] flex justify-between border-t border-line pt-5">
        <div>
          <dt className="text-muted">{HOURS_LABEL_REMAINING}</dt>
          <dd className={`mt-1 text-[26px] leading-[1.3] font-semibold tabular-nums ${remainingClass}`}>
            {formatHours(remaining)}
          </dd>
        </div>
        <div className="text-right">
          <dt className="text-muted">{HOURS_LABEL_UTILIZATION}</dt>
          <dd className="mt-1 text-[26px] leading-[1.3] font-semibold tabular-nums">
            {formatUtilization(usedRatio)}
          </dd>
        </div>
      </dl>
      <div className="mt-3.5 flex h-[9px] overflow-hidden rounded-full bg-subtle">
        <i className="block h-full bg-development" style={{ width: utilizationBarWidth(usedRatio) }} />
      </div>
    </div>
  );
}

function HoursTabPanel({ tab, period, data }: { tab: HoursTab; period: string; data: HoursData }) {
  const row =
    tab === "week" ? data.weeks[period] : tab === "month" ? data.months[period] : data.quarters[period];
  const development = row?.development ?? null;
  const strategyDesign = row?.strategy_design ?? null;
  const total = row?.total ?? null;
  const month = tab === "month" ? data.months[period] : undefined;

  return (
    <>
      <dl className="mt-5 grid grid-cols-3 gap-3">
        <MetricTile label={HOURS_LABEL_TOTAL} value={formatHours(total)} />
        <MetricTile label={HOURS_LABEL_DEVELOPMENT} value={formatHours(development)} />
        <MetricTile label={HOURS_LABEL_STRATEGY} value={formatHours(strategyDesign)} />
      </dl>
      <SplitBar development={development} strategyDesign={strategyDesign} />
      {tab === "month" ? <RetainerBlock month={month} /> : null}
    </>
  );
}

/** Week / Month / Quarter tabs with a period picker for the public Hours widget. */
export function HoursWidget({ data }: { data: HoursData }) {
  const { weeks, months, quarters } = data;
  const [tab, setTab] = useState<HoursTab>(() => defaultHoursTab(weeks, months, quarters));
  const [selectedPeriods, setSelectedPeriods] = useState<Record<HoursTab, string>>(() => ({
    week: defaultPeriodForTab("week", weeks, months, quarters) ?? "",
    month: defaultPeriodForTab("month", weeks, months, quarters) ?? "",
    quarter: defaultPeriodForTab("quarter", weeks, months, quarters) ?? "",
  }));

  const hasAnyData =
    periodsForTab("week", weeks, months, quarters).length > 0 ||
    periodsForTab("month", weeks, months, quarters).length > 0 ||
    periodsForTab("quarter", weeks, months, quarters).length > 0;

  if (!hasAnyData) {
    return <p className="mt-4 text-muted">{HOURS_NO_DATA_MESSAGE}</p>;
  }

  const periods = periodsForTab(tab, weeks, months, quarters);
  const requested = selectedPeriods[tab];
  const safePeriod = periods.includes(requested) ? requested : (periods[0] ?? "");

  function onTabChange(next: HoursTab) {
    setTab(next);
    setSelectedPeriods((current) => ({
      ...current,
      [next]: defaultPeriodForTab(next, weeks, months, quarters) ?? current[next],
    }));
  }

  function onPeriodChange(value: string) {
    setSelectedPeriods((current) => ({ ...current, [tab]: value }));
  }

  return (
    <>
      <div className="mt-4 flex gap-1" role="tablist" aria-label={HOURS_PERIOD_TYPE_LABEL}>
        {PERIOD_TABS.map(([key, label]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(key)}
              className={`rounded-full px-[18px] py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                active ? "bg-subtle font-medium text-ink" : "text-muted"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {periods.length === 0 ? (
        <p className="mt-5 text-muted">{HOURS_NO_DATA_MESSAGE}</p>
      ) : (
        <>
          <div className="mt-4 w-[400px] max-w-full">
            <label htmlFor="hours-period-picker" className="mb-1.5 block text-[15px] text-muted">
              {HOURS_PERIOD_LABEL}
            </label>
            <div className="relative flex h-11 items-center gap-2.5 rounded-full border border-control bg-card px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
              <CalendarIcon />
              <span className="flex-1 truncate whitespace-nowrap">{periodLabel(tab, safePeriod)}</span>
              <ChevronIcon />
              <select
                id="hours-period-picker"
                className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
                value={safePeriod}
                onChange={(event) => onPeriodChange(event.target.value)}
              >
                {periods.map((period) => (
                  <option key={period} value={period}>
                    {periodLabel(tab, period)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {safePeriod ? <HoursTabPanel tab={tab} period={safePeriod} data={data} /> : null}
        </>
      )}
    </>
  );
}
