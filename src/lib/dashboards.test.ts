import { describe, expect, it, vi } from "vitest";
import {
  CLIENT_NAME_REQUIRED_MESSAGE,
  DASHBOARD_NAME_REQUIRED_MESSAGE,
  DASHBOARD_NOT_FOUND_MESSAGE,
  DOMAIN_TAKEN_MESSAGE,
  INVALID_ALLOWED_DOMAIN_MESSAGE,
  INVALID_DASHBOARD_DOMAIN_MESSAGE,
  INVALID_DASHBOARD_SETTINGS_MESSAGE,
  INVALID_LOGO_URL_MESSAGE,
  INVALID_SLUG_MESSAGE,
  SLUG_TAKEN_MESSAGE,
} from "./dashboard-messages";
import {
  createDashboard,
  type DashboardFormInput,
  type DashboardRecord,
  type DashboardsDeps,
  deleteDashboard,
  getDashboardByDomain,
  getDashboardById,
  getDashboardBySlug,
  getPublishedDashboardBySlug,
  listDashboards,
  parseAllowedDomains,
  parseDashboardDomains,
  updateDashboardDetails,
  updateDashboardSettings,
} from "./dashboards";
import { WIDGET_KEYS } from "./widgets";

const NOW = new Date("2026-12-20T10:00:00.000Z");
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

const VALID_INPUT: DashboardFormInput = {
  name: "Organogenesis",
  clientName: "Organogenesis Inc.",
  slug: "organogenesis",
  domains: "",
  allowedDomains: "organogenesis.com",
  logoUrl: "",
};

function makeRecord(overrides: Partial<DashboardRecord> = {}): DashboardRecord {
  return {
    id: DASHBOARD_ID,
    slug: "organogenesis",
    name: "Organogenesis",
    clientName: "Organogenesis Inc.",
    logoUrl: null,
    domains: [],
    allowedDomains: ["organogenesis.com"],
    published: true,
    enabledWidgets: ["hours", "status", "releases", "reports"],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeDeps(overrides: Partial<DashboardsDeps> = {}): DashboardsDeps {
  return {
    now: () => NOW,
    listDashboards: vi.fn(async () => []),
    getById: vi.fn(async () => null),
    getBySlug: vi.fn(async () => null),
    getByDomain: vi.fn(async () => null),
    slugExists: vi.fn(async () => false),
    domainsTaken: vi.fn(async () => false),
    insertDashboard: vi.fn(async () => ({ id: DASHBOARD_ID })),
    updateDetails: vi.fn(async () => true),
    updateSettings: vi.fn(async () => true),
    deleteDashboard: vi.fn(async () => true),
    ...overrides,
  };
}

describe("parseAllowedDomains", () => {
  it("normalises case, spaces, leading @, duplicates, blank lines and commas", () => {
    expect(
      parseAllowedDomains("  @Organogenesis.COM\nsparkdsg.com , @organogenesis.com\n\n  @SPARKDSG.com "),
    ).toEqual(["organogenesis.com", "sparkdsg.com"]);
  });

  it("accepts an empty list", () => {
    expect(parseAllowedDomains("   \n , ")).toEqual([]);
  });

  it("rejects emails, malformed domains and values with schemes or paths", () => {
    for (const raw of [
      "user@organogenesis.com",
      "organogenesis",
      "-bad.com",
      "bad-.com",
      "bad_domain.com",
      "https://organogenesis.com",
      "organogenesis.com/path",
      "organogenesis..com",
    ]) {
      expect(parseAllowedDomains(raw)).toBeNull();
    }
  });
});

describe("parseDashboardDomains", () => {
  it("normalises case, spaces, leading @, duplicates, blank lines and commas", () => {
    expect(
      parseDashboardDomains(
        "  @Reports.Organogenesis.COM\norganogenesis-reports.vercel.app , reports.organogenesis.com\n\n  @ORGANOGENESIS-REPORTS.VERCEL.APP ",
      ),
    ).toEqual(["reports.organogenesis.com", "organogenesis-reports.vercel.app"]);
  });

  it("accepts an empty list", () => {
    expect(parseDashboardDomains("   \n , ")).toEqual([]);
  });

  it("rejects emails, malformed domains and values with schemes, paths or ports", () => {
    for (const raw of [
      "user@organogenesis.com",
      "organogenesis",
      "-bad.com",
      "bad-.com",
      "bad_domain.com",
      "https://organogenesis.com",
      "organogenesis.com/path",
      "organogenesis.com:3000",
      "organogenesis..com",
    ]) {
      expect(parseDashboardDomains(raw)).toBeNull();
    }
  });
});

describe("createDashboard", () => {
  it("normalises input and creates an unpublished dashboard with all four widgets in fixed order", async () => {
    const deps = makeDeps();

    const result = await createDashboard(
      {
        name: "  Organogenesis  ",
        clientName: " Organogenesis Inc. ",
        slug: "  Organo-Genesis  ",
        domains: " @Reports.Organogenesis.com, organogenesis-reports.vercel.app\nreports.organogenesis.com ",
        allowedDomains: " @Organogenesis.com, SPARKDSG.com\norganogenesis.com ",
        logoUrl: "   ",
      },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      id: DASHBOARD_ID,
      slug: "organo-genesis",
      details: {
        name: "Organogenesis",
        clientName: "Organogenesis Inc.",
        slug: "organo-genesis",
        domains: ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
        allowedDomains: ["organogenesis.com", "sparkdsg.com"],
        logoUrl: null,
      },
    });
    expect(deps.slugExists).toHaveBeenCalledWith("organo-genesis", null);
    expect(deps.domainsTaken).toHaveBeenCalledWith(
      ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
      null,
    );
    expect(deps.insertDashboard).toHaveBeenCalledTimes(1);
    expect(deps.insertDashboard).toHaveBeenCalledWith({
      name: "Organogenesis",
      clientName: "Organogenesis Inc.",
      slug: "organo-genesis",
      domains: ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
      allowedDomains: ["organogenesis.com", "sparkdsg.com"],
      logoUrl: null,
      published: false,
      enabledWidgets: [...WIDGET_KEYS],
      now: NOW,
    });
  });

  it("allows an empty domains list without checking for taken domains", async () => {
    const deps = makeDeps();
    const result = await createDashboard(VALID_INPUT, deps);
    expect(result.ok).toBe(true);
    expect(deps.domainsTaken).not.toHaveBeenCalled();
    expect(deps.insertDashboard).toHaveBeenCalledWith(expect.objectContaining({ domains: [] }));
  });

  it("accepts http and https logo URLs", async () => {
    const deps = makeDeps();
    const result = await createDashboard({ ...VALID_INPUT, logoUrl: "https://example.com/logo.png" }, deps);
    expect(result.ok).toBe(true);
    expect(deps.insertDashboard).toHaveBeenCalledWith(
      expect.objectContaining({ logoUrl: "https://example.com/logo.png" }),
    );
  });

  it("rejects unsafe or non-URL slugs without touching the database", async () => {
    for (const slug of [
      "",
      "   ",
      "has space",
      "under_score",
      "slash/slug",
      "-leading",
      "trailing-",
      "double--hyphen",
      "café",
      "a".repeat(101),
    ]) {
      const deps = makeDeps();
      const result = await createDashboard({ ...VALID_INPUT, slug }, deps);
      expect(result).toEqual({ ok: false, fieldErrors: { slug: INVALID_SLUG_MESSAGE } });
      expect(deps.slugExists).not.toHaveBeenCalled();
      expect(deps.insertDashboard).not.toHaveBeenCalled();
    }
  });

  it("reports errors next to each invalid field and saves nothing", async () => {
    const deps = makeDeps();
    const result = await createDashboard(
      {
        name: " ",
        clientName: "",
        slug: "good-slug",
        domains: "https://reports.organogenesis.com",
        allowedDomains: "user@example.com",
        logoUrl: "ftp://example.com/logo.png",
      },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        name: DASHBOARD_NAME_REQUIRED_MESSAGE,
        clientName: CLIENT_NAME_REQUIRED_MESSAGE,
        domains: INVALID_DASHBOARD_DOMAIN_MESSAGE,
        allowedDomains: INVALID_ALLOWED_DOMAIN_MESSAGE,
        logoUrl: INVALID_LOGO_URL_MESSAGE,
      },
    });
    expect(deps.slugExists).not.toHaveBeenCalled();
    expect(deps.domainsTaken).not.toHaveBeenCalled();
    expect(deps.insertDashboard).not.toHaveBeenCalled();
  });

  it("rejects a duplicate slug before inserting", async () => {
    const deps = makeDeps({ slugExists: vi.fn(async () => true) });

    const result = await createDashboard(VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: { slug: SLUG_TAKEN_MESSAGE } });
    expect(deps.slugExists).toHaveBeenCalledWith("organogenesis", null);
    expect(deps.domainsTaken).not.toHaveBeenCalled();
    expect(deps.insertDashboard).not.toHaveBeenCalled();
  });

  it("rejects a domain already used by another dashboard before inserting", async () => {
    const deps = makeDeps({ domainsTaken: vi.fn(async () => true) });

    const result = await createDashboard({ ...VALID_INPUT, domains: "Reports.Organogenesis.com" }, deps);

    expect(result).toEqual({ ok: false, fieldErrors: { domains: DOMAIN_TAKEN_MESSAGE } });
    expect(deps.domainsTaken).toHaveBeenCalledWith(["reports.organogenesis.com"], null);
    expect(deps.insertDashboard).not.toHaveBeenCalled();
  });

  it("reports a duplicate slug when the unique constraint fires on a concurrent create", async () => {
    const uniqueError = Object.assign(new Error("duplicate key"), {
      cause: Object.assign(new Error("duplicate key"), { code: "23505" }),
    });
    const deps = makeDeps({ insertDashboard: vi.fn(async () => Promise.reject(uniqueError)) });

    const result = await createDashboard(VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: { slug: SLUG_TAKEN_MESSAGE } });
  });

  it("rethrows unexpected insert failures", async () => {
    const deps = makeDeps({
      insertDashboard: vi.fn(async () => Promise.reject(new Error("connection lost"))),
    });

    await expect(createDashboard(VALID_INPUT, deps)).rejects.toThrow("connection lost");
  });
});

describe("updateDashboardDetails", () => {
  it("updates details and excludes the dashboard itself from slug and domain checks", async () => {
    const deps = makeDeps();

    const result = await updateDashboardDetails(
      DASHBOARD_ID,
      {
        name: "New Name",
        clientName: "New Client",
        slug: " New-Slug ",
        domains: " @Reports.Organogenesis.com\nreports.organogenesis.com\norganogenesis-reports.vercel.app ",
        allowedDomains: "@Example.com\nexample.com",
        logoUrl: "http://example.com/logo.png",
      },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      id: DASHBOARD_ID,
      slug: "new-slug",
      details: {
        name: "New Name",
        clientName: "New Client",
        slug: "new-slug",
        domains: ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
        allowedDomains: ["example.com"],
        logoUrl: "http://example.com/logo.png",
      },
    });
    expect(deps.slugExists).toHaveBeenCalledWith("new-slug", DASHBOARD_ID);
    expect(deps.domainsTaken).toHaveBeenCalledWith(
      ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
      DASHBOARD_ID,
    );
    expect(deps.updateDetails).toHaveBeenCalledWith({
      id: DASHBOARD_ID,
      name: "New Name",
      clientName: "New Client",
      slug: "new-slug",
      domains: ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
      allowedDomains: ["example.com"],
      logoUrl: "http://example.com/logo.png",
      now: NOW,
    });
    const updateInput = vi.mocked(deps.updateDetails).mock.calls[0]?.[0];
    expect(updateInput).not.toHaveProperty("published");
    expect(updateInput).not.toHaveProperty("enabledWidgets");
  });

  it("rejects another dashboard's slug", async () => {
    const deps = makeDeps({ slugExists: vi.fn(async () => true) });

    const result = await updateDashboardDetails(DASHBOARD_ID, VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: { slug: SLUG_TAKEN_MESSAGE } });
    expect(deps.slugExists).toHaveBeenCalledWith("organogenesis", DASHBOARD_ID);
    expect(deps.domainsTaken).not.toHaveBeenCalled();
    expect(deps.updateDetails).not.toHaveBeenCalled();
  });

  it("rejects a domain already used by another dashboard without updating", async () => {
    const deps = makeDeps({ domainsTaken: vi.fn(async () => true) });

    const result = await updateDashboardDetails(
      DASHBOARD_ID,
      { ...VALID_INPUT, domains: "organogenesis-reports.vercel.app" },
      deps,
    );

    expect(result).toEqual({ ok: false, fieldErrors: { domains: DOMAIN_TAKEN_MESSAGE } });
    expect(deps.domainsTaken).toHaveBeenCalledWith(["organogenesis-reports.vercel.app"], DASHBOARD_ID);
    expect(deps.updateDetails).not.toHaveBeenCalled();
  });

  it("reports a duplicate slug when the unique constraint fires on a concurrent update", async () => {
    const uniqueError = Object.assign(new Error("duplicate key"), { code: "23505" });
    const deps = makeDeps({ updateDetails: vi.fn(async () => Promise.reject(uniqueError)) });

    const result = await updateDashboardDetails(DASHBOARD_ID, VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: { slug: SLUG_TAKEN_MESSAGE } });
  });

  it("reports a missing dashboard and rejects an invalid id", async () => {
    const missing = makeDeps({ updateDetails: vi.fn(async () => false) });
    await expect(updateDashboardDetails(DASHBOARD_ID, VALID_INPUT, missing)).resolves.toEqual({
      ok: false,
      fieldErrors: {},
      error: DASHBOARD_NOT_FOUND_MESSAGE,
    });

    const invalid = makeDeps();
    await expect(updateDashboardDetails("not-a-uuid", VALID_INPUT, invalid)).resolves.toEqual({
      ok: false,
      fieldErrors: {},
      error: DASHBOARD_NOT_FOUND_MESSAGE,
    });
    expect(invalid.slugExists).not.toHaveBeenCalled();
    expect(invalid.updateDetails).not.toHaveBeenCalled();
  });
});

describe("updateDashboardSettings", () => {
  it("stores the widget subset in the canonical order and only changes settings", async () => {
    const deps = makeDeps();

    const result = await updateDashboardSettings(
      DASHBOARD_ID,
      { published: true, enabledWidgets: ["reports", "hours", "reports"] },
      deps,
    );

    expect(result).toEqual({ ok: true });
    expect(deps.updateSettings).toHaveBeenCalledWith({
      id: DASHBOARD_ID,
      published: true,
      enabledWidgets: ["hours", "reports"],
      now: NOW,
    });
  });

  it("refuses unknown widgets without updating", async () => {
    const deps = makeDeps();

    const result = await updateDashboardSettings(
      DASHBOARD_ID,
      { published: true, enabledWidgets: ["hours", "bogus"] },
      deps,
    );

    expect(result).toEqual({ ok: false, error: INVALID_DASHBOARD_SETTINGS_MESSAGE });
    expect(deps.updateSettings).not.toHaveBeenCalled();
  });

  it("reports a missing dashboard and rejects an invalid id", async () => {
    const deps = makeDeps({ updateSettings: vi.fn(async () => false) });
    await expect(
      updateDashboardSettings(DASHBOARD_ID, { published: false, enabledWidgets: [] }, deps),
    ).resolves.toEqual({ ok: false, error: DASHBOARD_NOT_FOUND_MESSAGE });

    const invalid = makeDeps();
    await expect(
      updateDashboardSettings("bad", { published: false, enabledWidgets: [] }, invalid),
    ).resolves.toEqual({ ok: false, error: DASHBOARD_NOT_FOUND_MESSAGE });
    expect(invalid.updateSettings).not.toHaveBeenCalled();
  });
});

describe("deleteDashboard", () => {
  it("deletes a dashboard by validated UUID", async () => {
    const deps = makeDeps();

    await expect(deleteDashboard(DASHBOARD_ID, deps)).resolves.toEqual({ ok: true });
    expect(deps.deleteDashboard).toHaveBeenCalledWith(DASHBOARD_ID);
  });

  it("refuses an invalid id or a dashboard that no longer exists", async () => {
    const invalid = makeDeps();
    await expect(deleteDashboard("nope", invalid)).resolves.toEqual({
      ok: false,
      error: DASHBOARD_NOT_FOUND_MESSAGE,
    });
    expect(invalid.deleteDashboard).not.toHaveBeenCalled();

    const missing = makeDeps({ deleteDashboard: vi.fn(async () => false) });
    await expect(deleteDashboard(DASHBOARD_ID, missing)).resolves.toEqual({
      ok: false,
      error: DASHBOARD_NOT_FOUND_MESSAGE,
    });
  });
});

describe("lookups and listing", () => {
  it("returns null for invalid dashboard ids without querying", async () => {
    const deps = makeDeps();
    await expect(getDashboardById("bad-id", deps)).resolves.toBeNull();
    expect(deps.getById).not.toHaveBeenCalled();
  });

  it("returns the dashboard record for a valid id", async () => {
    const record = makeRecord();
    const deps = makeDeps({ getById: vi.fn(async () => record) });
    await expect(getDashboardById(DASHBOARD_ID, deps)).resolves.toEqual(record);
  });

  it("looks up a slug normalised to lower-case and rejects unsafe slugs", async () => {
    const record = makeRecord();
    const deps = makeDeps({ getBySlug: vi.fn(async () => record) });

    await expect(getDashboardBySlug("  Organogenesis ", deps)).resolves.toEqual(record);
    expect(deps.getBySlug).toHaveBeenCalledWith("organogenesis");

    const invalid = makeDeps();
    await expect(getDashboardBySlug("bad slug!", invalid)).resolves.toBeNull();
    expect(invalid.getBySlug).not.toHaveBeenCalled();
  });

  it("returns only published dashboards for viewers", async () => {
    const deps = makeDeps({ getBySlug: vi.fn(async () => makeRecord({ published: true })) });
    await expect(getPublishedDashboardBySlug("organogenesis", deps)).resolves.toMatchObject({
      published: true,
    });

    const unpublished = makeDeps({ getBySlug: vi.fn(async () => makeRecord({ published: false })) });
    await expect(getPublishedDashboardBySlug("organogenesis", unpublished)).resolves.toBeNull();

    const missing = makeDeps({ getBySlug: vi.fn(async () => null) });
    await expect(getPublishedDashboardBySlug("unknown", missing)).resolves.toBeNull();
  });

  it("looks up a dashboard by normalised request host, including unpublished ones", async () => {
    const record = makeRecord({ published: false });
    const deps = makeDeps({ getByDomain: vi.fn(async () => record) });

    await expect(getDashboardByDomain(" Reports.Organogenesis.com.:3000 ", deps)).resolves.toEqual(record);
    expect(deps.getByDomain).toHaveBeenCalledWith("reports.organogenesis.com");
  });

  it("returns null for invalid or unknown request hosts without querying", async () => {
    for (const host of [
      "",
      "   ",
      "localhost",
      "bad host",
      "https://reports.organogenesis.com",
      "user@organogenesis.com",
    ]) {
      const deps = makeDeps();
      await expect(getDashboardByDomain(host, deps)).resolves.toBeNull();
      expect(deps.getByDomain).not.toHaveBeenCalled();
    }

    const unknown = makeDeps({ getByDomain: vi.fn(async () => null) });
    await expect(getDashboardByDomain("unknown.example.com", unknown)).resolves.toBeNull();
    expect(unknown.getByDomain).toHaveBeenCalledWith("unknown.example.com");
  });

  it("lists dashboards sorted by name and then slug", async () => {
    const deps = makeDeps({
      listDashboards: vi.fn(async () => [
        { id: OTHER_ID, slug: "zeta", name: "Beta", clientName: "B", published: false, updatedAt: NOW },
        {
          id: DASHBOARD_ID,
          slug: "beta",
          name: "Alpha",
          clientName: "A",
          published: true,
          updatedAt: NOW,
        },
        { id: OTHER_ID, slug: "alpha", name: "Beta", clientName: "B", published: false, updatedAt: NOW },
      ]),
    });

    const result = await listDashboards(deps);

    expect(result.map((item) => `${item.name}:${item.slug}`)).toEqual([
      "Alpha:beta",
      "Beta:alpha",
      "Beta:zeta",
    ]);
  });
});
