import { formatReleaseDate, type PartitionedReleases, type ReleaseRecord } from "@/lib/releases";

const EMPTY_MESSAGE = "No releases yet.";

type BadgeKind = "upcoming" | "in-progress" | "completed";

const BADGES: Record<BadgeKind, { label: string; className: string }> = {
  upcoming: { label: "Upcoming", className: "bg-upcoming text-upcoming-ink" },
  "in-progress": { label: "In Progress", className: "bg-in-progress text-in-progress-ink" },
  completed: { label: "Completed", className: "bg-completed text-completed-ink" },
};

function ReleaseCard({ release, badge }: { release: ReleaseRecord; badge: BadgeKind }) {
  const { label, className } = BADGES[badge];
  return (
    <div className="flex items-start justify-between gap-6 rounded-xl border border-line px-5 py-[18px]">
      <div>
        <a
          href={release.website}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[17px] font-semibold hover:underline"
        >
          {release.website}
        </a>
        <p className="text-muted">{formatReleaseDate(release.releaseDate)}</p>
        <p className="mt-2">{release.description}</p>
      </div>
      <span
        className={`whitespace-nowrap rounded-full px-[11px] py-[3px] text-[14px] font-medium ${className}`}
      >
        {label}
      </span>
    </div>
  );
}

function ReleaseGroup({
  title,
  items,
  badge,
  emptyMessage,
}: {
  title: string;
  items: readonly ReleaseRecord[];
  badge: BadgeKind;
  emptyMessage: string;
}) {
  return (
    <div className="mt-7">
      <h3 className="text-[18px] leading-[1.35] font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2.5 text-muted">{emptyMessage}</p>
      ) : (
        <div className="mt-3 grid gap-3.5">
          {items.map((release) => (
            <ReleaseCard key={release.id} release={release} badge={badge} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Public Releases widget: Upcoming (earliest first), In Progress (today in ET) and Completed
 * (latest first). Read-only and grouped on the server, so no client state or browser date is used.
 */
export function ReleasesWidget({ data }: { data: PartitionedReleases }) {
  const isEmpty = data.upcoming.length === 0 && data.inProgress.length === 0 && data.completed.length === 0;

  if (isEmpty) {
    return <p className="mt-5 text-muted">{EMPTY_MESSAGE}</p>;
  }

  return (
    <>
      <ReleaseGroup
        title="Upcoming"
        items={data.upcoming}
        badge="upcoming"
        emptyMessage="No upcoming releases."
      />
      <ReleaseGroup
        title="In Progress"
        items={data.inProgress}
        badge="in-progress"
        emptyMessage="No releases in progress."
      />
      <ReleaseGroup
        title="Completed"
        items={data.completed}
        badge="completed"
        emptyMessage="No completed releases."
      />
    </>
  );
}
