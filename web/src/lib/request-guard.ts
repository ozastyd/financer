// Request checks the proxy runs before anything else. Pure functions so they can be tested.

/** The scheme the visitor used, from Cloudflare's cf-visitor header ({"scheme":"http"}), or null. */
function visitorScheme(headers: Headers): string | null {
  try {
    const v = JSON.parse(headers.get("cf-visitor") ?? "null") as { scheme?: unknown } | null;
    return typeof v?.scheme === "string" ? v.scheme : null;
  } catch {
    return null;
  }
}

/**
 * Where to send a visitor who came in over plain http, or null when no
 * redirect is needed. Uses cf-visitor, not x-forwarded-proto: Next fills in
 * x-forwarded-proto: http on its own for requests reaching it over http.
 */
export function httpsRedirect(url: string, headers: Headers, publicOrigin = "https://financer.my.id"): string | null {
  if (visitorScheme(headers) !== "http") return null;
  // Next sees its own address (localhost) in the URL; keep only the path and query.
  const u = new URL(url);
  return new URL(u.pathname + u.search, publicOrigin).toString();
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * A write to the API sent by a page on another site (browsers mark it with
 * Sec-Fetch-Site: cross-site). The phone app and the iPhone shortcut send no
 * fetch metadata, so they pass.
 */
export function crossSiteWrite(method: string, pathname: string, headers: Headers): boolean {
  return pathname.startsWith("/api/") && !SAFE_METHODS.has(method.toUpperCase()) && headers.get("sec-fetch-site") === "cross-site";
}
