import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_SEND_ERROR, renderSignInEmail, sendEmail, sendSignInEmail } from "./email";

type MockEnv = {
  RESEND_API_KEY: string;
  EMAIL_FROM: string;
  EMAIL_DEV_REDIRECT: string;
};

const mocks = vi.hoisted(() => ({
  env: {
    RESEND_API_KEY: "re_test_key",
    EMAIL_FROM: "onboarding@resend.dev",
    EMAIL_DEV_REDIRECT: "",
  } as MockEnv,
  constructorKeys: [] as string[],
  send: vi.fn<
    (payload: Record<string, unknown>) => Promise<{
      data: { id: string } | null;
      error: { message: string; statusCode: number | null } | null;
    }>
  >(),
}));

vi.mock("@/lib/env", () => ({
  serverEnv: () => mocks.env,
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
    constructor(key: string) {
      mocks.constructorKeys.push(key);
    }
  },
}));

const message = {
  to: "alice@example.com",
  subject: "Sign in to Reporting Dashboard",
  html: "<p>Code: 123456</p>",
  text: "Code: 123456",
};

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.env = {
    RESEND_API_KEY: "re_test_key",
    EMAIL_FROM: "onboarding@resend.dev",
    EMAIL_DEV_REDIRECT: "",
  };
  mocks.constructorKeys.length = 0;
  mocks.send.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  it("sends from EMAIL_FROM to the intended recipient and returns the email id", async () => {
    mocks.send.mockResolvedValue({ data: { id: "email_123" }, error: null });

    const result = await sendEmail(message);

    expect(result).toEqual({ ok: true, id: "email_123" });
    expect(mocks.constructorKeys).toEqual(["re_test_key"]);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith({
      from: "onboarding@resend.dev",
      to: "alice@example.com",
      subject: "Sign in to Reporting Dashboard",
      html: message.html,
      text: message.text,
    });
  });

  it("uses EMAIL_FROM from the environment", async () => {
    mocks.env.EMAIL_FROM = "reports@example.com";
    mocks.send.mockResolvedValue({ data: { id: "email_456" }, error: null });

    await sendEmail(message);

    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ from: "reports@example.com" }));
  });

  it("redirects to EMAIL_DEV_REDIRECT and puts the intended recipient in the subject", async () => {
    mocks.env.EMAIL_DEV_REDIRECT = "developer@example.com";
    mocks.send.mockResolvedValue({ data: { id: "email_789" }, error: null });

    const result = await sendEmail(message);

    expect(result).toEqual({ ok: true, id: "email_789" });
    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "developer@example.com",
        subject: "[alice@example.com] Sign in to Reporting Dashboard",
      }),
    );
  });

  it("trims EMAIL_DEV_REDIRECT and ignores a blank value", async () => {
    mocks.send.mockResolvedValue({ data: { id: "email_1" }, error: null });
    mocks.env.EMAIL_DEV_REDIRECT = "  developer@example.com  ";
    await sendEmail(message);
    expect(mocks.send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        to: "developer@example.com",
        subject: expect.stringContaining("[alice@example.com]"),
      }),
    );

    mocks.env.EMAIL_DEV_REDIRECT = "   ";
    await sendEmail(message);
    expect(mocks.send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        to: "alice@example.com",
        subject: "Sign in to Reporting Dashboard",
      }),
    );
  });

  it("logs a Resend error response and returns only a general error", async () => {
    mocks.send.mockResolvedValue({
      data: null,
      error: { message: "Domain not verified", statusCode: 403 },
    });

    const result = await sendEmail(message);

    expect(result).toEqual({ ok: false, error: EMAIL_SEND_ERROR });
    expect("stack" in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain("Domain not verified");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls.map((call: unknown[]) => call.join(" ")).join("\n");
    expect(logged).toContain("alice@example.com");
    expect(logged).toContain("Domain not verified");
  });

  it("logs a thrown provider exception and returns only a general error", async () => {
    mocks.send.mockRejectedValue(new Error("network down"));

    const result = await sendEmail(message);

    expect(result).toEqual({ ok: false, error: EMAIL_SEND_ERROR });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls.map((call: unknown[]) => call.join(" ")).join("\n");
    expect(logged).toContain("alice@example.com");
    expect(logged).toContain("network down");
  });

  it("logs and returns a general error when RESEND_API_KEY is missing", async () => {
    mocks.env.RESEND_API_KEY = "";

    const result = await sendEmail(message);

    expect(result).toEqual({ ok: false, error: EMAIL_SEND_ERROR });
    expect(mocks.constructorKeys).toEqual([]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});

describe("renderSignInEmail", () => {
  it("includes the code and magic link in subject, HTML and text", () => {
    const rendered = renderSignInEmail({
      code: "654321",
      magicLink: "https://sf-reports.vercel.app/auth/magic?token=abc123",
    });

    expect(rendered.subject).toBe("Sign in to Reporting Dashboard");
    expect(rendered.html).toContain("654321");
    expect(rendered.html).toContain('href="https://sf-reports.vercel.app/auth/magic?token=abc123"');
    expect(rendered.html).toContain("24 hours");
    expect(rendered.text).toContain("654321");
    expect(rendered.text).toContain("https://sf-reports.vercel.app/auth/magic?token=abc123");
    expect(rendered.text).toContain("24 hours");
  });

  it("escapes HTML in interpolated values", () => {
    const rendered = renderSignInEmail({
      code: "<b>123456</b>",
      magicLink: 'https://example.com/auth/magic?token=a&x="y"',
    });

    expect(rendered.html).toContain("&lt;b&gt;123456&lt;/b&gt;");
    expect(rendered.html).toContain("token=a&amp;x=&quot;y&quot;");
    expect(rendered.html).not.toContain("<b>123456</b>");
  });
});

describe("sendSignInEmail", () => {
  it("renders the sign-in template and sends it through sendEmail", async () => {
    mocks.env.EMAIL_DEV_REDIRECT = "developer@example.com";
    mocks.send.mockResolvedValue({ data: { id: "email_login" }, error: null });

    const result = await sendSignInEmail({
      to: "viewer@client.com",
      code: "112233",
      magicLink: "https://sf-reports.vercel.app/d/acme/verify?token=tok",
    });

    expect(result).toEqual({ ok: true, id: "email_login" });
    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "developer@example.com",
        subject: "[viewer@client.com] Sign in to Reporting Dashboard",
        html: expect.stringContaining("112233"),
        text: expect.stringContaining("https://sf-reports.vercel.app/d/acme/verify?token=tok"),
      }),
    );
  });
});
