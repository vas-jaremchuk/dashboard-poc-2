import { describe, expect, it } from "vitest";
import { isHttpOrHttpsUrl, parseStatusLineForDisplay, validateStatusLine } from "./status-lines";
import { INVALID_STATUS_LINK_MESSAGE } from "./status-messages";

describe("isHttpOrHttpsUrl", () => {
  it("accepts http and https with a host", () => {
    expect(isHttpOrHttpsUrl("https://example.com/path")).toBe(true);
    expect(isHttpOrHttpsUrl("http://example.com")).toBe(true);
    expect(isHttpOrHttpsUrl("  https://a.co  ")).toBe(true);
  });

  it("rejects other schemes and bare paths", () => {
    expect(isHttpOrHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpOrHttpsUrl("data:text/plain,hi")).toBe(false);
    expect(isHttpOrHttpsUrl("/relative/path")).toBe(false);
    expect(isHttpOrHttpsUrl("not a url")).toBe(false);
    expect(isHttpOrHttpsUrl("mailto:a@example.com")).toBe(false);
    expect(isHttpOrHttpsUrl("ftp://files.example")).toBe(false);
  });
});

describe("validateStatusLine", () => {
  it("allows plain text and valid links", () => {
    expect(validateStatusLine("Shipped feature")).toBeNull();
    expect(validateStatusLine("[Doc](https://example.com) shipped")).toBeNull();
    expect(validateStatusLine("[A](http://a.example) and [B](https://b.example)")).toBeNull();
    expect(validateStatusLine("[Wiki](https://en.wikipedia.org/wiki/Foo_(bar))")).toBeNull();
  });

  it("rejects disallowed link targets", () => {
    expect(validateStatusLine("[x](javascript:void(0))")).toBe(INVALID_STATUS_LINK_MESSAGE);
    expect(validateStatusLine("see [x](ftp://files.example)")).toBe(INVALID_STATUS_LINK_MESSAGE);
    expect(validateStatusLine("[x](mailto:a@example.com)")).toBe(INVALID_STATUS_LINK_MESSAGE);
    expect(validateStatusLine("[x](/relative)")).toBe(INVALID_STATUS_LINK_MESSAGE);
  });

  it("leaves stray brackets as plain text", () => {
    expect(validateStatusLine("unfinished [title")).toBeNull();
  });
});

describe("parseStatusLineForDisplay", () => {
  it("returns plain text only when there are no links", () => {
    expect(parseStatusLineForDisplay("Hello world")).toEqual([{ kind: "text", text: "Hello world" }]);
  });

  it("splits a single link with surrounding text", () => {
    expect(parseStatusLineForDisplay("Read [Doc](https://example.com) today")).toEqual([
      { kind: "text", text: "Read " },
      { kind: "link", title: "Doc", url: "https://example.com" },
      { kind: "text", text: " today" },
    ]);
  });

  it("renders multiple valid links and keeps bad targets literal", () => {
    expect(parseStatusLineForDisplay("[A](https://a.test)[bad](javascript:x)")).toEqual([
      { kind: "link", title: "A", url: "https://a.test" },
      { kind: "text", text: "[bad](javascript:x)" },
    ]);
  });

  it("keeps parentheses that belong to an https URL", () => {
    expect(parseStatusLineForDisplay("[Wiki](https://en.wikipedia.org/wiki/Foo_(bar))")).toEqual([
      { kind: "link", title: "Wiki", url: "https://en.wikipedia.org/wiki/Foo_(bar)" },
    ]);
  });
});
