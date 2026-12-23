"use client";

import { useMemo, useState } from "react";
import { defaultSelectedStatusWeek, statusWeekHasContent, weeksForStatusPicker } from "@/lib/status";
import type { StatusData } from "@/lib/status-data";
import { parseStatusLineForDisplay } from "@/lib/status-lines";
import {
  STATUS_LABEL_COMPLETED,
  STATUS_LABEL_IN_PROGRESS,
  STATUS_LABEL_PLANNED,
  STATUS_NO_DATA_MESSAGE,
  STATUS_NO_UPDATE_MESSAGE,
  STATUS_NO_UPDATES_MESSAGE,
  STATUS_WEEK_LABEL,
} from "@/lib/status-messages";
import type { StatusWeekData } from "@/lib/weekly-data";
import { weekLabel } from "@/lib/weeks";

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

function nextOccurrenceKey(seen: Map<string, number>, base: string): string {
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return `${base}#${count}`;
}

function segmentBaseKey(segment: ReturnType<typeof parseStatusLineForDisplay>[number]): string {
  return segment.kind === "link" ? `link:${segment.url}:${segment.title}` : `text:${segment.text}`;
}

function StatusLineItem({ line }: { line: string }) {
  const segments = parseStatusLineForDisplay(line);
  const seen = new Map<string, number>();
  return (
    <li>
      {segments.map((segment) => {
        const key = nextOccurrenceKey(seen, segmentBaseKey(segment));
        return segment.kind === "link" ? (
          <a
            key={key}
            href={segment.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-[3px]"
          >
            {segment.title}
          </a>
        ) : (
          <span key={key}>{segment.text}</span>
        );
      })}
    </li>
  );
}

function StatusCard({ title, items }: { title: string; items: readonly string[] }) {
  const seen = new Map<string, number>();
  return (
    <div className="rounded-xl border border-line px-5 py-[18px]">
      <h3 className="text-[18px] leading-[1.35] font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2.5 text-muted">{STATUS_NO_UPDATES_MESSAGE}</p>
      ) : (
        <ul className="mt-2.5 list-disc space-y-2 pl-5">
          {items.map((line) => (
            <StatusLineItem key={nextOccurrenceKey(seen, line)} line={line} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Week picker and three status lists for the public Status Updates widget. */
export function StatusWidget({ data }: { data: StatusData }) {
  const pickerWeeks = useMemo(() => weeksForStatusPicker(data.weeks), [data.weeks]);
  const [selectedWeek, setSelectedWeek] = useState(() => defaultSelectedStatusWeek(data.weeks) ?? "");

  if (pickerWeeks.length === 0) {
    return <p className="mt-4 text-muted">{STATUS_NO_DATA_MESSAGE}</p>;
  }

  const safeWeek = pickerWeeks.includes(selectedWeek) ? selectedWeek : (pickerWeeks[0] ?? "");
  const weekData: StatusWeekData | undefined = data.weeks[safeWeek];
  const hasContent = statusWeekHasContent(weekData);

  return (
    <>
      <div className="mt-4 w-[400px] max-w-full">
        <label htmlFor="status-week-picker" className="mb-1.5 block text-[15px] text-muted">
          {STATUS_WEEK_LABEL}
        </label>
        <div className="relative flex h-11 items-center gap-2.5 rounded-full border border-control bg-card px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
          <CalendarIcon />
          <span className="flex-1 truncate whitespace-nowrap">{weekLabel(safeWeek)}</span>
          <ChevronIcon />
          <select
            id="status-week-picker"
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
            value={safeWeek}
            onChange={(event) => setSelectedWeek(event.target.value)}
          >
            {pickerWeeks.map((monday) => (
              <option key={monday} value={monday}>
                {weekLabel(monday)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!hasContent ? (
        <p className="mt-5 text-muted">{STATUS_NO_UPDATE_MESSAGE}</p>
      ) : (
        <div className="mt-5 grid gap-3.5">
          <StatusCard title={STATUS_LABEL_COMPLETED} items={weekData?.completed ?? []} />
          <StatusCard title={STATUS_LABEL_IN_PROGRESS} items={weekData?.in_progress ?? []} />
          <StatusCard title={STATUS_LABEL_PLANNED} items={weekData?.planned ?? []} />
        </div>
      )}
    </>
  );
}
