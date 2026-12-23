// Final check: all four modules together (docs/tickets.md, FINAL-CHECK). Runs the real server
// actions, session checks and public dashboard page against a real Postgres in the test process
// (PGlite) with the committed migrations from drizzle/. Only the Next.js request/cache boundaries
// and the database client are replaced; no test connects to Neon or calls Resend.
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { JSDOM } from "jsdom";
import { type AnchorHTMLAttributes, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { saveWeeklyDataAction } from "@/app/admin/(protected)/dashboards/[id]/data/actions";
import { initialWeeklyDataFormState } from "@/app/admin/(protected)/dashboards/[id]/data/state";
import {
  addReleaseAction,
  addReportLinkAction,
  deleteReportLinkAction,
  editReleaseAction,
  editReportLinkAction,
} from "@/app/admin/(protected)/dashboards/[id]/lists/actions";
import {
  initialAddReleaseState,
  initialAddReportLinkState,
  initialDeleteReportLinkState,
  initialEditReleaseState,
  initialEditReportLinkState,
} from "@/app/admin/(protected)/dashboards/[id]/lists/state";
import {
  createDashboardAction,
  updateDashboardDetailsAction,
  updateDashboardSettingsAction,
} from "@/app/admin/(protected)/dashboards/actions";
import AdminDashboardsPage from "@/app/admin/(protected)/dashboards/page";
import {
  initialCreateDashboardState,
  initialDashboardSettingsState,
} from "@/app/admin/(protected)/dashboards/state";
import { addAdminUserAction, deleteAdminUserAction } from "@/app/admin/(protected)/users/actions";
import { initialAddAdminUserState, initialDeleteAdminUserState } from "@/app/admin/(protected)/users/state";
import PublicDashboardPage from "@/app/d/[slug]/page";
import * as schema from "@/db/schema";
import { DASHBOARD_NOT_AVAILABLE_MESSAGE, PREVIEW_BANNER_LABEL } from "@/lib/dashboard-messages";
import { getDashboardBySlug } from "@/lib/dashboards";
import { easternDateOnly } from "@/lib/eastern-date";
import { formatHours, periodsForTab } from "@/lib/hours";
import { getHoursData } from "@/lib/hours-data";
import { HOURS_TAB_MONTH, HOURS_TAB_QUARTER, HOURS_TAB_WEEK } from "@/lib/hours-messages";
import { listReleasesForDashboard, partitionReleases } from "@/lib/releases";
import { listReportLinksForDashboard } from "@/lib/report-links";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
  createViewerSessionToken,
  getAdminSession,
  VIEWER_SESSION_COOKIE,
} from "@/lib/session";
import { getStatusData } from "@/lib/status-data";
import { getWeeklyData } from "@/lib/weekly-data";
import { monthLabel, quarterLabel, weekLabel } from "@/lib/weeks";

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = "postgres://unused-in-tests/dashboard";
  process.env.SESSION_SECRET = "final-check-test-secret-that-is-at-least-32-bytes-long";
  process.env.RESEND_API_KEY = "";
  process.env.EMAIL_FROM = "onboarding@resend.dev";
  process.env.EMAIL_DEV_REDIRECT = "";
  process.env.ADMIN_EMAIL_DOMAINS = "sparkdsg.com";
  process.env.SUPERUSER_EMAILS = "super@sparkdsg.com";
  process.env.ADMIN_URL = "https://admin.example.com";

  return {
    db: null as PgliteDatabase<typeof schema> | null,
    cookies: new Map<string, string>(),
    headers: new Headers({ host: "admin.example.com" }),
    revalidated: [] as string[],
    redirects: [] as string[],
  };
});

vi.mock("@/db", () => ({
  getDb: () => {
    if (!state.db) throw new Error("PGlite test database is not initialised.");
    return state.db;
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = state.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      state.cookies.set(name, value);
    },
    delete: (name: string) => {
      state.cookies.delete(name);
    },
  }),
  headers: async () => state.headers,
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string, type?: string) => {
    state.revalidated.push(type ? `${path}:${type}` : path);
  },
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    state.redirects.push(url);
    const error = new Error(`NEXT_REDIRECT:${url}`);
    (error as Error & { digest?: string }).digest = "NEXT_REDIRECT";
    throw error;
  },
  notFound: () => {
    const error = new Error("NEXT_NOT_FOUND");
    (error as Error & { digest?: string }).digest = "NEXT_NOT_FOUND";
    throw error;
  },
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({
      href,
      children,
      ...rest
    }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: ReactNode }) =>
      React.createElement("a", { href, ...rest }, children),
  };
});

let pglite: PGlite;

let activeDom: JSDOM | null = null;
const globalRestores: Array<() => void> = [];

function defineGlobal(name: string, value: unknown): void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    configurable: true,
    enumerable: previous?.enumerable ?? true,
    writable: true,
    value,
  });
  globalRestores.push(() => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else Reflect.deleteProperty(globalThis, name);
  });
}

/** Nested JSDOM so the Hours/Status pickers can be used without switching Vitest to jsdom (jose needs Node). */
function installDom(): JSDOM {
  if (activeDom) return activeDom;
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://admin.example.com/d/client-a",
  });
  const { window } = dom;
  defineGlobal("window", window);
  defineGlobal("document", window.document);
  defineGlobal("navigator", window.navigator);
  defineGlobal("HTMLElement", window.HTMLElement);
  defineGlobal("HTMLButtonElement", window.HTMLButtonElement);
  defineGlobal("HTMLSelectElement", window.HTMLSelectElement);
  defineGlobal("Node", window.Node);
  defineGlobal("Event", window.Event);
  defineGlobal("MouseEvent", window.MouseEvent);
  defineGlobal("MutationObserver", window.MutationObserver);
  defineGlobal("getComputedStyle", window.getComputedStyle.bind(window));
  defineGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(Date.now()), 0),
  );
  defineGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  activeDom = dom;
  return dom;
}

function uninstallDom(): void {
  while (globalRestores.length > 0) globalRestores.pop()?.();
  activeDom?.window.close();
  activeDom = null;
}

interface MountedPublic {
  html(): string;
  clickHoursTab(label: string): Promise<void>;
  selectHoursPeriod(period: string): Promise<void>;
  selectStatusWeek(week: string): Promise<void>;
  unmount(): Promise<void>;
}

async function mountPublic(slug: string, widget: string): Promise<MountedPublic> {
  installDom();
  state.headers = new Headers({ host: "admin.example.com" });
  const element = await PublicDashboardPage({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({ widget }),
  });
  const rootEl = document.createElement("div");
  document.body.appendChild(rootEl);
  const root: Root = createRoot(rootEl);
  await act(async () => {
    root.render(element);
  });

  return {
    html: () => rootEl.innerHTML,
    async clickHoursTab(label: string) {
      const button = [...rootEl.querySelectorAll("button")].find((item) => item.textContent === label);
      if (!button) throw new Error(`Hours tab "${label}" was not rendered.`);
      await act(async () => {
        button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    },
    async selectHoursPeriod(period: string) {
      const select = rootEl.querySelector("#hours-period-picker");
      if (!(select instanceof HTMLSelectElement)) throw new Error("Hours period picker was not rendered.");
      await act(async () => {
        select.value = period;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    },
    async selectStatusWeek(week: string) {
      const select = rootEl.querySelector("#status-week-picker");
      if (!(select instanceof HTMLSelectElement)) throw new Error("Status week picker was not rendered.");
      await act(async () => {
        select.value = week;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      rootEl.remove();
    },
  };
}

function db(): PgliteDatabase<typeof schema> {
  if (!state.db) throw new Error("PGlite test database is not initialised.");
  return state.db;
}

function formData(entries: Record<string, string>, lists: Record<string, string[]> = {}): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  for (const [name, values] of Object.entries(lists)) {
    for (const value of values) data.append(name, value);
  }
  return data;
}

const EDITOR = "editor@sparkdsg.com";
const TEMP_ADMIN = "temp@sparkdsg.com";
const VIEWER = "viewer@client.com";
const ALL_WIDGETS = ["hours", "status", "releases", "reports"];

const WEEK_Q3 = "2026-07-06";
const WEEK_NOV = "2026-11-02";
const WEEK_DEC = "2026-12-07";

async function signInAdmin(email: string): Promise<void> {
  state.cookies.delete(VIEWER_SESSION_COOKIE);
  state.cookies.set(ADMIN_SESSION_COOKIE, await createAdminSessionToken(email));
}

async function signInViewer(email: string, dashboardId: string): Promise<void> {
  state.cookies.delete(ADMIN_SESSION_COOKIE);
  state.cookies.set(
    VIEWER_SESSION_COOKIE,
    await createViewerSessionToken({
      email,
      dashboardId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    }),
  );
}

function signOut(): void {
  state.cookies.clear();
}

async function runRedirecting(run: () => Promise<unknown>): Promise<string> {
  state.redirects.length = 0;
  await expect(run()).rejects.toThrow("NEXT_REDIRECT");
  return state.redirects.at(-1) ?? "";
}

function dashboardForm(input: {
  name: string;
  clientName: string;
  slug: string;
  allowedDomains: string;
}): FormData {
  return formData({
    name: input.name,
    clientName: input.clientName,
    slug: input.slug,
    domains: "",
    allowedDomains: input.allowedDomains,
    logoUrl: "",
  });
}

function settingsForm(dashboardId: string, published: boolean, widgets = ALL_WIDGETS): FormData {
  return formData({ id: dashboardId, ...(published ? { published: "on" } : {}) }, { widgets });
}

async function createPublishedDashboard(input: {
  name: string;
  clientName: string;
  slug: string;
  allowedDomains: string;
}): Promise<{ id: string; slug: string }> {
  const redirectTo = await runRedirecting(() =>
    createDashboardAction(initialCreateDashboardState, dashboardForm(input)),
  );
  const match = /^\/admin\/dashboards\/([0-9a-f-]+)$/.exec(redirectTo);
  if (!match?.[1]) throw new Error(`Unexpected redirect after creating a dashboard: ${redirectTo}`);
  const id = match[1];

  const settings = await updateDashboardSettingsAction(initialDashboardSettingsState, settingsForm(id, true));
  expect(settings.status).toBe("saved");
  return { id, slug: input.slug };
}

function weeklyForm(dashboardId: string, week: string, overrides: Record<string, string> = {}): FormData {
  return formData({
    id: dashboardId,
    week,
    hoursDevelopment: "",
    hoursStrategyDesign: "",
    hoursTotal: "",
    monthDevelopment: "",
    monthStrategyDesign: "",
    monthTotal: "",
    quarterDevelopment: "",
    quarterStrategyDesign: "",
    quarterTotal: "",
    retainerPurchased: "",
    additionalApproved: "",
    available: "",
    used: "",
    remaining: "",
    statusCompleted: "",
    statusInProgress: "",
    statusPlanned: "",
    ...overrides,
  });
}

function releaseForm(
  dashboardId: string,
  values: { website: string; releaseDate: string; description: string },
  releaseId?: string,
): FormData {
  return formData({
    dashboardId,
    ...(releaseId ? { releaseId } : {}),
    website: values.website,
    releaseDate: values.releaseDate,
    description: values.description,
  });
}

function reportLinkForm(
  dashboardId: string,
  values: { title: string; url: string; reportDate: string },
  linkId?: string,
): FormData {
  return formData({
    dashboardId,
    ...(linkId ? { linkId } : {}),
    title: values.title,
    url: values.url,
    reportDate: values.reportDate,
  });
}

async function renderPublic(slug: string, widget: string, host = "admin.example.com"): Promise<string> {
  state.headers = new Headers({ host });
  const element = await PublicDashboardPage({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({ widget }),
  });
  return renderToStaticMarkup(element);
}

async function renderAdminDashboardsPage(): Promise<string> {
  return renderToStaticMarkup(await AdminDashboardsPage());
}

beforeAll(async () => {
  pglite = new PGlite();
  const database = drizzle(pglite, { schema });
  await migrate(database, { migrationsFolder: "drizzle" });
  state.db = database;
});

afterAll(async () => {
  uninstallDom();
  await pglite.close();
});

beforeEach(async () => {
  await db().execute(
    sql`TRUNCATE TABLE access_codes, report_links, releases, widget_weeks, widget_months, widget_quarters, dashboards, users RESTART IDENTITY CASCADE`,
  );
  state.cookies.clear();
  state.headers = new Headers({ host: "admin.example.com" });
  state.revalidated.length = 0;
  state.redirects.length = 0;
  await db().insert(schema.users).values({ email: EDITOR });
});

describe("final check: all four modules together", () => {
  it("saves and edits Hours, status, a release and a report link, and a viewer sees the edited data and earlier periods", async () => {
    await signInAdmin(EDITOR);
    const dashboard = await createPublishedDashboard({
      name: "Client A",
      clientName: "Client A Inc.",
      slug: "client-a",
      allowedDomains: "client.com",
    });

    // Save three weeks: an earlier quarter (July, Q3), November (Q4) and December (Q4).
    const savedQ3 = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm(dashboard.id, WEEK_Q3, {
        hoursDevelopment: "5",
        hoursStrategyDesign: "5",
        hoursTotal: "10",
        monthDevelopment: "20",
        monthStrategyDesign: "10",
        monthTotal: "30",
        quarterDevelopment: "50",
        quarterStrategyDesign: "25",
        quarterTotal: "75",
        retainerPurchased: "80",
        additionalApproved: "5",
        available: "85",
        used: "40",
        remaining: "45",
        statusCompleted: "Q3 kickoff",
        statusInProgress: "",
        statusPlanned: "Q3 plan",
      }),
    );
    expect(savedQ3.status).toBe("saved");

    const savedNov = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm(dashboard.id, WEEK_NOV, {
        hoursDevelopment: "20",
        hoursStrategyDesign: "5",
        hoursTotal: "25",
        monthDevelopment: "40",
        monthStrategyDesign: "10",
        monthTotal: "50",
        quarterDevelopment: "100",
        quarterStrategyDesign: "25",
        quarterTotal: "125",
        retainerPurchased: "120",
        additionalApproved: "0",
        available: "120",
        used: "60",
        remaining: "60",
        statusCompleted: "",
        statusInProgress: "Building widget",
        statusPlanned: "",
      }),
    );
    expect(savedNov.status).toBe("saved");

    const savedDec = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm(dashboard.id, WEEK_DEC, {
        hoursDevelopment: "11",
        hoursStrategyDesign: "7",
        hoursTotal: "18",
        monthDevelopment: "24",
        monthStrategyDesign: "16",
        monthTotal: "40",
        quarterDevelopment: "120",
        quarterStrategyDesign: "40",
        quarterTotal: "160",
        retainerPurchased: "150",
        additionalApproved: "5",
        available: "155",
        used: "100",
        remaining: "55",
        statusCompleted: "Draft v1",
        statusInProgress: "Testing",
        statusPlanned: "Launch",
      }),
    );
    expect(savedDec.status).toBe("saved");
    state.revalidated.length = 0;

    // Edit the latest week (all Hours fields and the status update, with an empty Planned field).
    const editedDec = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm(dashboard.id, WEEK_DEC, {
        hoursDevelopment: "16",
        hoursStrategyDesign: "9",
        hoursTotal: "25",
        monthDevelopment: "36",
        monthStrategyDesign: "14",
        monthTotal: "50",
        quarterDevelopment: "140",
        quarterStrategyDesign: "45",
        quarterTotal: "185",
        retainerPurchased: "160",
        additionalApproved: "10",
        available: "170",
        used: "120",
        remaining: "50",
        statusCompleted: "Shipped v2\n[Release notes](https://example.com/notes)",
        statusInProgress: "Monitoring",
        statusPlanned: "",
      }),
    );
    expect(editedDec).toEqual({
      status: "saved",
      values: expect.objectContaining({
        hoursTotal: "25",
        monthTotal: "50",
        quarterTotal: "185",
        statusCompleted: "Shipped v2\n[Release notes](https://example.com/notes)",
        statusInProgress: "Monitoring",
        statusPlanned: "",
      }),
    });
    expect(state.revalidated).toContain(`/admin/dashboards/${dashboard.id}/data`);
    expect(state.revalidated).toContain("/d/[slug]:page");
    state.revalidated.length = 0;

    // Correct an earlier week too (past weeks can be opened and corrected at any time).
    const editedQ3 = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm(dashboard.id, WEEK_Q3, {
        hoursDevelopment: "6",
        hoursStrategyDesign: "5",
        hoursTotal: "11",
        monthDevelopment: "26",
        monthStrategyDesign: "10",
        monthTotal: "36",
        quarterDevelopment: "60",
        quarterStrategyDesign: "25",
        quarterTotal: "85",
        retainerPurchased: "80",
        additionalApproved: "5",
        available: "85",
        used: "44",
        remaining: "41",
        statusCompleted: "Q3 kickoff\n[Corrected note](http://example.com/q3)",
        statusInProgress: "",
        statusPlanned: "Q3 plan revised",
      }),
    );
    expect(editedQ3.status).toBe("saved");
    expect(state.revalidated).toContain("/d/[slug]:page");
    state.revalidated.length = 0;

    // Releases: add one (far future), add a completed one, then edit the first to today's ET date.
    const today = easternDateOnly(new Date());
    expect(
      (
        await addReleaseAction(
          initialAddReleaseState,
          releaseForm(dashboard.id, {
            website: "https://example.com/unedited-release",
            releaseDate: "2099-01-15",
            description: "UNEDITED RELEASE TEXT",
          }),
        )
      ).status,
    ).toBe("success");
    expect(
      (
        await addReleaseAction(
          initialAddReleaseState,
          releaseForm(dashboard.id, {
            website: "https://example.com/completed-release",
            releaseDate: "2020-01-15",
            description: "Completed release text",
          }),
        )
      ).status,
    ).toBe("success");

    const uneditedRelease = (await listReleasesForDashboard(dashboard.id)).find(
      (release) => release.description === "UNEDITED RELEASE TEXT",
    );
    const releaseId = uneditedRelease?.id;
    if (!releaseId) throw new Error("Expected the unedited release row.");
    const editedRelease = await editReleaseAction(
      initialEditReleaseState,
      releaseForm(
        dashboard.id,
        {
          website: "https://example.com/release-edited",
          releaseDate: today,
          description: "EDITED RELEASE TEXT",
        },
        releaseId,
      ),
    );
    expect(editedRelease.status).toBe("success");
    expect(state.revalidated).toContain("/d/[slug]:page");
    state.revalidated.length = 0;

    // Report links: add one, edit it, and add a newer one (with an http URL).
    expect(
      (
        await addReportLinkAction(
          initialAddReportLinkState,
          reportLinkForm(dashboard.id, {
            title: "UNEDITED REPORT TITLE",
            url: "https://example.com/report-old",
            reportDate: "2026-01-15",
          }),
        )
      ).status,
    ).toBe("success");
    const [linkRow] = await db()
      .select()
      .from(schema.reportLinks)
      .where(eq(schema.reportLinks.dashboardId, dashboard.id));
    const linkId = linkRow?.id;
    if (!linkId) throw new Error("Expected a report link row.");
    const editedLink = await editReportLinkAction(
      initialEditReportLinkState,
      reportLinkForm(
        dashboard.id,
        {
          title: "EDITED REPORT TITLE",
          url: "https://example.com/report-edited",
          reportDate: "2026-02-20",
        },
        linkId,
      ),
    );
    expect(editedLink.status).toBe("success");
    expect(
      (
        await addReportLinkAction(
          initialAddReportLinkState,
          reportLinkForm(dashboard.id, {
            title: "Newer report",
            url: "http://example.com/report-newer",
            reportDate: "2026-03-15",
          }),
        )
      ).status,
    ).toBe("success");
    expect(state.revalidated).toContain("/d/[slug]:page");
    state.revalidated.length = 0;

    // A viewer opens the published dashboard.
    await signInViewer(VIEWER, dashboard.id);

    const hoursData = await getHoursData(dashboard.id);
    expect(hoursData.weeks[WEEK_DEC]).toEqual({
      development: 16,
      strategy_design: 9,
      total: 25,
    });
    expect(hoursData.weeks[WEEK_NOV]).toEqual({
      development: 20,
      strategy_design: 5,
      total: 25,
    });
    expect(hoursData.weeks[WEEK_Q3]).toEqual({
      development: 6,
      strategy_design: 5,
      total: 11,
    });
    expect(hoursData.months["2026-12-01"]).toEqual({
      development: 36,
      strategy_design: 14,
      total: 50,
      retainerPurchased: 160,
      additionalApproved: 10,
      available: 170,
      used: 120,
      remaining: 50,
    });
    expect(hoursData.months["2026-11-01"]).toEqual({
      development: 40,
      strategy_design: 10,
      total: 50,
      retainerPurchased: 120,
      additionalApproved: 0,
      available: 120,
      used: 60,
      remaining: 60,
    });
    expect(hoursData.months["2026-07-01"]).toEqual({
      development: 26,
      strategy_design: 10,
      total: 36,
      retainerPurchased: 80,
      additionalApproved: 5,
      available: 85,
      used: 44,
      remaining: 41,
    });
    expect(hoursData.quarters["2026-10-01"]).toEqual({
      development: 140,
      strategy_design: 45,
      total: 185,
    });
    expect(hoursData.quarters["2026-07-01"]).toEqual({
      development: 60,
      strategy_design: 25,
      total: 85,
    });
    // Period helpers used by the public widget: all earlier periods are available, newest first.
    expect(periodsForTab("week", hoursData.weeks, hoursData.months, hoursData.quarters)).toEqual([
      WEEK_DEC,
      WEEK_NOV,
      WEEK_Q3,
    ]);
    expect(periodsForTab("month", hoursData.weeks, hoursData.months, hoursData.quarters)).toEqual([
      "2026-12-01",
      "2026-11-01",
      "2026-07-01",
    ]);
    expect(periodsForTab("quarter", hoursData.weeks, hoursData.months, hoursData.quarters)).toEqual([
      "2026-10-01",
      "2026-07-01",
    ]);
    expect(formatHours(hoursData.months["2026-07-01"]?.used)).toBe("44 h");

    const hoursHtml = await renderPublic(dashboard.slug, "hours");
    expect(hoursHtml).toContain("Client A");
    expect(hoursHtml).toContain("Hours &amp; Retainer Overview");
    expect(hoursHtml).toContain(">25 h<");
    expect(hoursHtml).toContain(">16 h<");
    expect(hoursHtml).toContain(">9 h<");
    // The latest week is selected by default and earlier weeks are in the period picker.
    expect(hoursHtml).toContain(`value="${WEEK_DEC}"`);
    expect(hoursHtml).toContain(`value="${WEEK_NOV}"`);
    expect(hoursHtml).toContain(`value="${WEEK_Q3}"`);
    expect(hoursHtml).toContain(weekLabel(WEEK_DEC));
    expect(hoursHtml).toContain(weekLabel(WEEK_Q3));
    expect(hoursHtml).not.toContain(">18 h<");
    expect(hoursHtml).not.toContain(">11 h<");
    // Week is the default tab; the retainer block is Month-only, so it is not on the Week tab.
    expect(hoursHtml).toContain('aria-selected="true"');
    expect(hoursHtml).not.toContain("Monthly Retainer Overview");

    const statusData = await getStatusData(dashboard.id);
    expect(statusData.weeks[WEEK_DEC]).toEqual({
      completed: ["Shipped v2", "[Release notes](https://example.com/notes)"],
      in_progress: ["Monitoring"],
      planned: [],
    });
    expect(statusData.weeks[WEEK_Q3]).toEqual({
      completed: ["Q3 kickoff", "[Corrected note](http://example.com/q3)"],
      in_progress: [],
      planned: ["Q3 plan revised"],
    });
    expect(statusData.weeks[WEEK_NOV]).toEqual({
      completed: [],
      in_progress: ["Building widget"],
      planned: [],
    });

    const statusHtml = await renderPublic(dashboard.slug, "status");
    expect(statusHtml).toContain("Status Updates &amp; Planned Work");
    expect(statusHtml).toContain("Shipped v2");
    expect(statusHtml).toContain("Release notes");
    expect(statusHtml).toContain('href="https://example.com/notes"');
    expect(statusHtml).toContain('target="_blank"');
    expect(statusHtml).toContain("Monitoring");
    expect(statusHtml).toContain("No updates");
    expect(statusHtml).toContain(`value="${WEEK_DEC}"`);
    expect(statusHtml).toContain(`value="${WEEK_NOV}"`);
    expect(statusHtml).toContain(`value="${WEEK_Q3}"`);
    expect(statusHtml).toContain(weekLabel(WEEK_DEC));
    expect(statusHtml).not.toContain("Draft v1");
    expect(statusHtml).not.toContain("Testing");

    const allReleases = await listReleasesForDashboard(dashboard.id);
    const partitioned = partitionReleases(allReleases, today);
    expect(partitioned.inProgress.map((release) => release.description)).toEqual(["EDITED RELEASE TEXT"]);
    expect(partitioned.upcoming).toHaveLength(0);
    expect(partitioned.completed.map((release) => release.description)).toEqual(["Completed release text"]);

    const releasesHtml = await renderPublic(dashboard.slug, "releases");
    expect(releasesHtml).toContain("In Progress");
    expect(releasesHtml).toContain("EDITED RELEASE TEXT");
    expect(releasesHtml).toContain('href="https://example.com/release-edited"');
    expect(releasesHtml).toContain("Completed release text");
    expect(releasesHtml).not.toContain("UNEDITED RELEASE TEXT");
    expect(releasesHtml).not.toContain("unedited-release");
    expect(releasesHtml.indexOf("Upcoming")).toBeLessThan(releasesHtml.indexOf("In Progress"));
    expect(releasesHtml.indexOf("In Progress")).toBeLessThan(releasesHtml.indexOf("Completed"));
    // Links open in a new tab.
    expect(releasesHtml).toContain('target="_blank"');
    expect(releasesHtml).toContain('rel="noopener noreferrer"');

    const reportLinks = await listReportLinksForDashboard(dashboard.id);
    expect(reportLinks.map((link) => link.title)).toEqual(["Newer report", "EDITED REPORT TITLE"]);
    const reportsHtml = await renderPublic(dashboard.slug, "reports");
    expect(reportsHtml).toContain("Reports &amp; Documentation");
    expect(reportsHtml).toContain("EDITED REPORT TITLE");
    expect(reportsHtml).toContain('href="https://example.com/report-edited"');
    expect(reportsHtml).toContain("Newer report");
    expect(reportsHtml).toContain('href="http://example.com/report-newer"');
    expect(reportsHtml).toContain("March 15, 2026");
    expect(reportsHtml).toContain("February 20, 2026");
    expect(reportsHtml).not.toContain("UNEDITED REPORT TITLE");
    expect(reportsHtml).not.toContain("report-old");
    expect(reportsHtml.indexOf("Newer report")).toBeLessThan(reportsHtml.indexOf("EDITED REPORT TITLE"));
    expect(reportsHtml).toContain('target="_blank"');
    expect(reportsHtml).toContain('rel="noopener noreferrer"');
    expect(state.revalidated).toEqual([]);

    // Period pickers are client-side, so open earlier week, month and quarter views as a viewer would.
    const hoursView = await mountPublic(dashboard.slug, "hours");
    expect(hoursView.html()).toContain(">25 h<");
    expect(hoursView.html()).toContain(weekLabel(WEEK_DEC));
    await hoursView.selectHoursPeriod(WEEK_Q3);
    expect(hoursView.html()).toContain(weekLabel(WEEK_Q3));
    expect(hoursView.html()).toContain(">11 h<");
    expect(hoursView.html()).toContain(">6 h<");
    expect(hoursView.html()).toContain(">5 h<");
    expect(hoursView.html()).not.toContain(">16 h<");

    await hoursView.clickHoursTab(HOURS_TAB_MONTH);
    expect(hoursView.html()).toContain(monthLabel("2026-12-01"));
    expect(hoursView.html()).toContain("Monthly Retainer Overview");
    expect(hoursView.html()).toContain(">50 h<");
    expect(hoursView.html()).toContain(">36 h<");
    expect(hoursView.html()).toContain(">14 h<");
    expect(hoursView.html()).toContain(">120 h<");
    await hoursView.selectHoursPeriod("2026-07-01");
    expect(hoursView.html()).toContain(monthLabel("2026-07-01"));
    expect(hoursView.html()).toContain(">36 h<");
    expect(hoursView.html()).toContain(">26 h<");
    expect(hoursView.html()).toContain(">10 h<");
    expect(hoursView.html()).toContain(">44 h<");
    expect(hoursView.html()).toContain(">41 h<");
    expect(hoursView.html()).toContain("Monthly Retainer Overview");

    await hoursView.clickHoursTab(HOURS_TAB_QUARTER);
    expect(hoursView.html()).toContain(quarterLabel("2026-10-01"));
    expect(hoursView.html()).toContain(">185 h<");
    expect(hoursView.html()).toContain(">140 h<");
    expect(hoursView.html()).toContain(">45 h<");
    expect(hoursView.html()).not.toContain("Monthly Retainer Overview");
    await hoursView.selectHoursPeriod("2026-07-01");
    expect(hoursView.html()).toContain(quarterLabel("2026-07-01"));
    expect(hoursView.html()).toContain(">85 h<");
    expect(hoursView.html()).toContain(">60 h<");
    expect(hoursView.html()).toContain(">25 h<");
    await hoursView.clickHoursTab(HOURS_TAB_WEEK);
    await hoursView.unmount();

    const statusView = await mountPublic(dashboard.slug, "status");
    expect(statusView.html()).toContain("Shipped v2");
    await statusView.selectStatusWeek(WEEK_Q3);
    expect(statusView.html()).toContain(weekLabel(WEEK_Q3));
    expect(statusView.html()).toContain("Q3 kickoff");
    expect(statusView.html()).toContain("Corrected note");
    expect(statusView.html()).toContain('href="http://example.com/q3"');
    expect(statusView.html()).toContain('target="_blank"');
    expect(statusView.html()).toContain("Q3 plan revised");
    expect(statusView.html()).toContain("No updates");
    expect(statusView.html()).not.toContain("Shipped v2");
    await statusView.unmount();
    uninstallDom();

    // The admin data screen reads back the edited earlier period too.
    const weekly = await getWeeklyData(dashboard.id, WEEK_Q3);
    expect(weekly.hours).toEqual({ development: 6, strategy_design: 5, total: 11 });
    expect(weekly.quarter).toEqual({ development: 60, strategy_design: 25, total: 85 });
    expect(weekly.month.used).toBe(44);
    expect(weekly.status.completed).toEqual(["Q3 kickoff", "[Corrected note](http://example.com/q3)"]);
  });

  it("blocks a viewer of one dashboard from reading or changing another dashboard's data", async () => {
    await signInAdmin(EDITOR);
    const dashboardA = await createPublishedDashboard({
      name: "Client A",
      clientName: "Client A Inc.",
      slug: "client-a",
      allowedDomains: "client.com",
    });
    const dashboardB = await createPublishedDashboard({
      name: "Client B",
      clientName: "Client B Inc.",
      slug: "client-b",
      allowedDomains: "client.com",
    });

    expect(
      (
        await saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboardA.id, WEEK_DEC, {
            hoursDevelopment: "10",
            hoursStrategyDesign: "5",
            hoursTotal: "15",
            monthDevelopment: "10",
            monthStrategyDesign: "5",
            monthTotal: "15",
            quarterDevelopment: "10",
            quarterStrategyDesign: "5",
            quarterTotal: "15",
            statusCompleted: "A status",
          }),
        )
      ).status,
    ).toBe("saved");
    expect(
      (
        await saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboardB.id, WEEK_DEC, {
            hoursDevelopment: "90",
            hoursStrategyDesign: "9",
            hoursTotal: "99",
            monthDevelopment: "90",
            monthStrategyDesign: "9",
            monthTotal: "99",
            quarterDevelopment: "90",
            quarterStrategyDesign: "9",
            quarterTotal: "99",
            statusCompleted: "B SECRET STATUS",
          }),
        )
      ).status,
    ).toBe("saved");
    expect(
      (
        await addReleaseAction(
          initialAddReleaseState,
          releaseForm(dashboardB.id, {
            website: "https://example.com/b-secret",
            releaseDate: "2099-02-02",
            description: "B SECRET RELEASE",
          }),
        )
      ).status,
    ).toBe("success");
    expect(
      (
        await addReportLinkAction(
          initialAddReportLinkState,
          reportLinkForm(dashboardB.id, {
            title: "B SECRET REPORT",
            url: "https://example.com/b-report",
            reportDate: "2026-05-05",
          }),
        )
      ).status,
    ).toBe("success");
    state.revalidated.length = 0;

    // The viewer session belongs to dashboard A and can see A's data.
    await signInViewer(VIEWER, dashboardA.id);
    const htmlA = await renderPublic(dashboardA.slug, "hours");
    expect(htmlA).toContain(">15 h<");
    expect(htmlA).toContain(">10 h<");
    expect(htmlA).not.toContain(">99 h<");
    const statusA = await renderPublic(dashboardA.slug, "status");
    expect(statusA).toContain("A status");
    expect(statusA).not.toContain("B SECRET STATUS");

    // Opening dashboard B with dashboard A's session shows the email form, not B's data.
    const htmlB = await renderPublic(dashboardB.slug, "hours");
    expect(htmlB).toContain("Enter your email to view this dashboard");
    expect(htmlB).not.toContain(">99 h<");
    expect(htmlB).not.toContain(">90 h<");
    const statusB = await renderPublic(dashboardB.slug, "status");
    expect(statusB).not.toContain("B SECRET STATUS");
    const releasesB = await renderPublic(dashboardB.slug, "releases");
    expect(releasesB).not.toContain("B SECRET RELEASE");
    const reportsB = await renderPublic(dashboardB.slug, "reports");
    expect(reportsB).not.toContain("B SECRET REPORT");

    // A viewer cannot run admin write actions against either dashboard.
    state.revalidated.length = 0;
    const refusedWeekly = await runRedirecting(() =>
      saveWeeklyDataAction(
        initialWeeklyDataFormState,
        weeklyForm(dashboardB.id, WEEK_NOV, {
          hoursDevelopment: "7",
          hoursStrategyDesign: "7",
          hoursTotal: "14",
          statusCompleted: "VIEWER TAMPER",
        }),
      ),
    );
    expect(refusedWeekly).toBe("/admin/login");

    const refusedRelease = await runRedirecting(() =>
      addReleaseAction(
        initialAddReleaseState,
        releaseForm(dashboardB.id, {
          website: "https://example.com/tamper",
          releaseDate: "2099-03-03",
          description: "TAMPERED RELEASE",
        }),
      ),
    );
    expect(refusedRelease).toBe("/admin/login");

    const [bLink] = await db()
      .select()
      .from(schema.reportLinks)
      .where(eq(schema.reportLinks.dashboardId, dashboardB.id));
    const refusedDelete = await runRedirecting(() =>
      deleteReportLinkAction(
        initialDeleteReportLinkState,
        formData({ dashboardId: dashboardB.id, linkId: bLink?.id ?? "" }),
      ),
    );
    expect(refusedDelete).toBe("/admin/login");

    const refusedSettings = await runRedirecting(() =>
      updateDashboardSettingsAction(initialDashboardSettingsState, settingsForm(dashboardB.id, false)),
    );
    expect(refusedSettings).toBe("/admin/login");
    expect(state.revalidated).toEqual([]);

    // Nothing changed: B still has its data and stays published.
    const bWeekly = await getWeeklyData(dashboardB.id, WEEK_NOV);
    expect(bWeekly.hours).toEqual({
      development: null,
      strategy_design: null,
      total: null,
    });
    expect(bWeekly.status.completed).toEqual([]);
    const bReleases = await listReleasesForDashboard(dashboardB.id);
    expect(bReleases.map((release) => release.description)).toEqual(["B SECRET RELEASE"]);
    const bReports = await listReportLinksForDashboard(dashboardB.id);
    expect(bReports.map((link) => link.title)).toEqual(["B SECRET REPORT"]);
    const bDashboard = await getDashboardBySlug(dashboardB.slug);
    expect(bDashboard?.published).toBe(true);
    await signInViewer(VIEWER, dashboardB.id);
    const bViewerHtml = await renderPublic(dashboardB.slug, "hours");
    expect(bViewerHtml).toContain(">99 h<");
  });

  it("blocks a signed-out visitor from reading or changing data", async () => {
    await signInAdmin(EDITOR);
    const dashboard = await createPublishedDashboard({
      name: "Client A",
      clientName: "Client A Inc.",
      slug: "client-a",
      allowedDomains: "client.com",
    });
    expect(
      (
        await saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboard.id, WEEK_DEC, {
            hoursDevelopment: "10",
            hoursStrategyDesign: "5",
            hoursTotal: "15",
            monthDevelopment: "10",
            monthStrategyDesign: "5",
            monthTotal: "15",
            quarterDevelopment: "10",
            quarterStrategyDesign: "5",
            quarterTotal: "15",
            statusCompleted: "PRIVATE STATUS",
          }),
        )
      ).status,
    ).toBe("saved");
    expect(
      (
        await addReleaseAction(
          initialAddReleaseState,
          releaseForm(dashboard.id, {
            website: "https://example.com/private-release",
            releaseDate: "2099-04-04",
            description: "PRIVATE RELEASE",
          }),
        )
      ).status,
    ).toBe("success");
    expect(
      (
        await addReportLinkAction(
          initialAddReportLinkState,
          reportLinkForm(dashboard.id, {
            title: "PRIVATE REPORT",
            url: "https://example.com/private-report",
            reportDate: "2026-04-04",
          }),
        )
      ).status,
    ).toBe("success");
    state.revalidated.length = 0;

    signOut();
    const htmlHours = await renderPublic(dashboard.slug, "hours");
    expect(htmlHours).toContain("Enter your email to view this dashboard");
    expect(htmlHours).not.toContain(">15 h<");
    expect(htmlHours).not.toContain("PRIVATE STATUS");
    expect(htmlHours).not.toContain("PRIVATE RELEASE");
    expect(htmlHours).not.toContain("PRIVATE REPORT");
    const htmlStatus = await renderPublic(dashboard.slug, "status");
    expect(htmlStatus).not.toContain("PRIVATE STATUS");
    const htmlReleases = await renderPublic(dashboard.slug, "releases");
    expect(htmlReleases).not.toContain("PRIVATE RELEASE");
    const htmlReports = await renderPublic(dashboard.slug, "reports");
    expect(htmlReports).not.toContain("PRIVATE REPORT");

    // No admin action works without an admin session, and no data changes.
    expect(
      await runRedirecting(() =>
        saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboard.id, WEEK_NOV, {
            hoursDevelopment: "1",
            hoursStrategyDesign: "1",
            hoursTotal: "2",
            statusCompleted: "VISITOR TAMPER",
          }),
        ),
      ),
    ).toBe("/admin/login");
    expect(
      await runRedirecting(() =>
        addReleaseAction(
          initialAddReleaseState,
          releaseForm(dashboard.id, {
            website: "https://example.com/visitor-tamper",
            releaseDate: "2099-05-05",
            description: "VISITOR TAMPER RELEASE",
          }),
        ),
      ),
    ).toBe("/admin/login");
    expect(
      await runRedirecting(() =>
        updateDashboardSettingsAction(initialDashboardSettingsState, settingsForm(dashboard.id, false)),
      ),
    ).toBe("/admin/login");
    expect(state.revalidated).toEqual([]);

    const weekly = await getWeeklyData(dashboard.id, WEEK_NOV);
    expect(weekly.status.completed).toEqual([]);
    expect(weekly.hours.total).toBeNull();
    const releases = await listReleasesForDashboard(dashboard.id);
    expect(releases.map((release) => release.description)).toEqual(["PRIVATE RELEASE"]);
    const dashboardRow = await getDashboardBySlug(dashboard.slug);
    expect(dashboardRow?.published).toBe(true);
  });

  it("blocks a viewer whose dashboard was unpublished on the next request", async () => {
    await signInAdmin(EDITOR);
    const dashboard = await createPublishedDashboard({
      name: "Client A",
      clientName: "Client A Inc.",
      slug: "client-a",
      allowedDomains: "client.com",
    });
    expect(
      (
        await saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboard.id, WEEK_DEC, {
            hoursDevelopment: "10",
            hoursStrategyDesign: "5",
            hoursTotal: "15",
            monthDevelopment: "10",
            monthStrategyDesign: "5",
            monthTotal: "15",
            quarterDevelopment: "10",
            quarterStrategyDesign: "5",
            quarterTotal: "15",
            statusCompleted: "UNPUBLISHED STATUS",
          }),
        )
      ).status,
    ).toBe("saved");
    expect(
      (
        await addReleaseAction(
          initialAddReleaseState,
          releaseForm(dashboard.id, {
            website: "https://example.com/unpublished-release",
            releaseDate: "2099-06-06",
            description: "UNPUBLISHED RELEASE",
          }),
        )
      ).status,
    ).toBe("success");
    expect(
      (
        await addReportLinkAction(
          initialAddReportLinkState,
          reportLinkForm(dashboard.id, {
            title: "UNPUBLISHED REPORT",
            url: "https://example.com/unpublished-report",
            reportDate: "2026-06-06",
          }),
        )
      ).status,
    ).toBe("success");

    await signInViewer(VIEWER, dashboard.id);
    expect(await renderPublic(dashboard.slug, "hours")).toContain(">15 h<");

    // Admin unpublishes the dashboard.
    await signInAdmin(EDITOR);
    const settings = await updateDashboardSettingsAction(
      initialDashboardSettingsState,
      settingsForm(dashboard.id, false),
    );
    expect(settings.status).toBe("saved");
    state.revalidated.length = 0;

    // The same viewer cookie is refused on the next request and no data is rendered.
    await signInViewer(VIEWER, dashboard.id);
    const htmlHours = await renderPublic(dashboard.slug, "hours");
    expect(htmlHours).toContain("Dashboard not available");
    expect(htmlHours).toContain(DASHBOARD_NOT_AVAILABLE_MESSAGE);
    expect(htmlHours).not.toContain(">15 h<");
    expect(htmlHours).not.toContain("UNPUBLISHED STATUS");
    expect(htmlHours).not.toContain("UNPUBLISHED RELEASE");
    const htmlStatus = await renderPublic(dashboard.slug, "status");
    expect(htmlStatus).not.toContain("UNPUBLISHED STATUS");
    const htmlReleases = await renderPublic(dashboard.slug, "releases");
    expect(htmlReleases).not.toContain("UNPUBLISHED RELEASE");
    const htmlReports = await renderPublic(dashboard.slug, "reports");
    expect(htmlReports).not.toContain("UNPUBLISHED REPORT");

    // The viewer cannot change the data or republish the dashboard.
    expect(
      await runRedirecting(() =>
        saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboard.id, WEEK_NOV, {
            hoursDevelopment: "1",
            hoursStrategyDesign: "1",
            hoursTotal: "2",
            statusCompleted: "VIEWER TAMPER",
          }),
        ),
      ),
    ).toBe("/admin/login");
    expect(
      await runRedirecting(() =>
        updateDashboardSettingsAction(initialDashboardSettingsState, settingsForm(dashboard.id, true)),
      ),
    ).toBe("/admin/login");
    expect(state.revalidated).toEqual([]);

    const weekly = await getWeeklyData(dashboard.id, WEEK_NOV);
    expect(weekly.status.completed).toEqual([]);
    expect(weekly.hours.total).toBeNull();
    const dashboardRow = await getDashboardBySlug(dashboard.slug);
    expect(dashboardRow?.published).toBe(false);

    // Republishing makes the saved data visible again; removing the allowed domain blocks it again.
    await signInAdmin(EDITOR);
    expect(
      (await updateDashboardSettingsAction(initialDashboardSettingsState, settingsForm(dashboard.id, true)))
        .status,
    ).toBe("saved");
    const detailsResult = await updateDashboardDetailsAction(
      { status: "idle" },
      formData({
        id: dashboard.id,
        name: "Client A",
        clientName: "Client A Inc.",
        slug: dashboard.slug,
        domains: "",
        allowedDomains: "",
        logoUrl: "",
      }),
    );
    expect(detailsResult.status).toBe("saved");
    await signInViewer(VIEWER, dashboard.id);
    const htmlAfterDomainRemoved = await renderPublic(dashboard.slug, "hours");
    expect(htmlAfterDomainRemoved).toContain("Enter your email to view this dashboard");
    expect(htmlAfterDomainRemoved).not.toContain(">15 h<");
  });

  it("blocks a deleted admin whose signed session cookie is still valid", async () => {
    await signInAdmin(EDITOR);
    expect((await addAdminUserAction(initialAddAdminUserState, formData({ email: TEMP_ADMIN }))).status).toBe(
      "success",
    );
    const dashboard = await createPublishedDashboard({
      name: "Client A",
      clientName: "Client A Inc.",
      slug: "client-a",
      allowedDomains: "client.com",
    });
    expect(
      (
        await saveWeeklyDataAction(
          initialWeeklyDataFormState,
          weeklyForm(dashboard.id, WEEK_DEC, {
            hoursDevelopment: "10",
            hoursStrategyDesign: "5",
            hoursTotal: "15",
            monthDevelopment: "10",
            monthStrategyDesign: "5",
            monthTotal: "15",
            quarterDevelopment: "10",
            quarterStrategyDesign: "5",
            quarterTotal: "15",
            statusCompleted: "PROTECTED STATUS",
          }),
        )
      ).status,
    ).toBe("saved");

    // The temporary admin is signed in and can read admin pages and save data.
    await signInAdmin(TEMP_ADMIN);
    const tempCookie = state.cookies.get(ADMIN_SESSION_COOKIE);
    if (!tempCookie) throw new Error("Expected a temporary admin cookie.");
    expect((await getAdminSession())?.email).toBe(TEMP_ADMIN);
    expect(await renderAdminDashboardsPage()).toContain("Client A");
    const savedByTemp = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm(dashboard.id, WEEK_NOV, {
        hoursDevelopment: "20",
        hoursStrategyDesign: "5",
        hoursTotal: "25",
        monthDevelopment: "20",
        monthStrategyDesign: "5",
        monthTotal: "25",
        quarterDevelopment: "20",
        quarterStrategyDesign: "5",
        quarterTotal: "25",
        statusCompleted: "Saved by temp admin",
      }),
    );
    expect(savedByTemp.status).toBe("saved");

    // The editor deletes the temporary admin.
    await signInAdmin(EDITOR);
    const deleted = await deleteAdminUserAction(initialDeleteAdminUserState, formData({ email: TEMP_ADMIN }));
    expect(deleted.status).toBe("success");
    state.revalidated.length = 0;

    // Restore the deleted admin's still-valid signed cookie: the next request is refused.
    state.cookies.clear();
    state.cookies.set(ADMIN_SESSION_COOKIE, tempCookie);
    expect(await getAdminSession()).toBeNull();

    const deletedAdminPublic = await renderPublic(dashboard.slug, "hours");
    expect(deletedAdminPublic).not.toContain(PREVIEW_BANNER_LABEL);
    expect(deletedAdminPublic).not.toContain(">15 h<");
    expect(deletedAdminPublic).toContain("Enter your email to view this dashboard");

    await expect(
      saveWeeklyDataAction(
        initialWeeklyDataFormState,
        weeklyForm(dashboard.id, WEEK_DEC, {
          hoursDevelopment: "1",
          hoursStrategyDesign: "1",
          hoursTotal: "2",
          monthDevelopment: "1",
          monthStrategyDesign: "1",
          monthTotal: "2",
          quarterDevelopment: "1",
          quarterStrategyDesign: "1",
          quarterTotal: "2",
          statusCompleted: "DELETED ADMIN TAMPER",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(state.redirects).toContain("/admin/login");
    await expect(
      addReleaseAction(
        initialAddReleaseState,
        releaseForm(dashboard.id, {
          website: "https://example.com/deleted-admin-tamper",
          releaseDate: "2099-07-07",
          description: "DELETED ADMIN TAMPER RELEASE",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    await expect(renderAdminDashboardsPage()).rejects.toThrow("NEXT_REDIRECT");
    expect(state.revalidated).toEqual([]);

    // Declining to save tampered values happened while refused; check the data is unchanged.
    const weeklyDec = await getWeeklyData(dashboard.id, WEEK_DEC);
    expect(weeklyDec.hours).toEqual({ development: 10, strategy_design: 5, total: 15 });
    expect(weeklyDec.status.completed).toEqual(["PROTECTED STATUS"]);
    expect((await listReleasesForDashboard(dashboard.id)).length).toBe(0);
    const [userRow] = await db().select().from(schema.users).where(eq(schema.users.email, TEMP_ADMIN));
    expect(userRow).toBeUndefined();

    // The editor can still use the dashboard afterwards.
    await signInAdmin(EDITOR);
    expect(await renderAdminDashboardsPage()).toContain("Client A");
    const weeklyNov = await getWeeklyData(dashboard.id, WEEK_NOV);
    expect(weeklyNov.status.completed).toEqual(["Saved by temp admin"]);
  });
});
