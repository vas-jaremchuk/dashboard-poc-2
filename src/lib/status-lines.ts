// Status line parsing and link rules (docs/spec.md, "Status Updates & Planned Work"). No server
// imports so the public widget and Zod validation share the same rules.

import { INVALID_STATUS_LINK_MESSAGE } from "@/lib/status-messages";

interface MarkdownLinkMatch {
  start: number;
  end: number;
  title: string;
  target: string;
  raw: string;
}

/**
 * Finds [title](url) spans. The URL may contain nested parentheses, for example Wikipedia paths;
 * an unmatched "[" or "(" is left as plain text.
 */
function findMarkdownLinks(line: string): MarkdownLinkMatch[] {
  const matches: MarkdownLinkMatch[] = [];
  let index = 0;
  while (index < line.length) {
    const start = line.indexOf("[", index);
    if (start === -1) break;
    const titleEnd = line.indexOf("]", start + 1);
    if (titleEnd === -1) break;
    if (line.charAt(titleEnd + 1) !== "(") {
      index = start + 1;
      continue;
    }

    let depth = 1;
    let cursor = titleEnd + 2;
    while (cursor < line.length && depth > 0) {
      const char = line.charAt(cursor);
      if (char === "(") depth += 1;
      else if (char === ")") depth -= 1;
      cursor += 1;
    }
    if (depth !== 0) {
      index = start + 1;
      continue;
    }

    matches.push({
      start,
      end: cursor,
      title: line.slice(start + 1, titleEnd),
      target: line.slice(titleEnd + 2, cursor - 1),
      raw: line.slice(start, cursor),
    });
    index = cursor;
  }
  return matches;
}

/** True when value is an absolute http or https URL with a non-empty host. */
export function isHttpOrHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Returns a field error message when the line has invalid link targets; otherwise null. */
export function validateStatusLine(line: string): string | null {
  for (const match of findMarkdownLinks(line)) {
    if (!isHttpOrHttpsUrl(match.target)) {
      return INVALID_STATUS_LINK_MESSAGE;
    }
  }
  return null;
}

export type StatusLineSegment = { kind: "text"; text: string } | { kind: "link"; title: string; url: string };

/**
 * Splits one stored line into text and link segments for React rendering. Only http/https targets
 * become links; other parenthesis contents stay literal text.
 */
export function parseStatusLineForDisplay(line: string): StatusLineSegment[] {
  const segments: StatusLineSegment[] = [];
  let lastIndex = 0;
  for (const match of findMarkdownLinks(line)) {
    if (match.start > lastIndex) {
      segments.push({ kind: "text", text: line.slice(lastIndex, match.start) });
    }
    const target = match.target.trim();
    if (isHttpOrHttpsUrl(target)) {
      segments.push({ kind: "link", title: match.title, url: target });
    } else {
      segments.push({ kind: "text", text: match.raw });
    }
    lastIndex = match.end;
  }
  if (lastIndex < line.length) {
    segments.push({ kind: "text", text: line.slice(lastIndex) });
  }
  if (segments.length === 0) {
    segments.push({ kind: "text", text: line });
  }
  return segments;
}
