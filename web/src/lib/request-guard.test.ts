import { describe, expect, it } from "vitest";
import { crossSiteWrite, httpsRedirect } from "./request-guard";

const h = (o: Record<string, string>) => new Headers(o);

describe("httpsRedirect", () => {
  it("sends plain-http visitors (as Cloudflare reports them) to https", () => {
    expect(httpsRedirect("http://financer.my.id/beranda?x=1", h({ "cf-visitor": '{"scheme":"http"}' }))).toBe("https://financer.my.id/beranda?x=1");
  });
  it("redirects to the public address even though Next sees itself as localhost", () => {
    expect(httpsRedirect("http://localhost:3000/masuk?mode=masuk", h({ "cf-visitor": '{"scheme":"http"}' }), "https://financer.my.id")).toBe("https://financer.my.id/masuk?mode=masuk");
  });
  it("leaves https and local requests alone, whatever x-forwarded-proto says (Next sets it to http itself)", () => {
    expect(httpsRedirect("http://financer.my.id/", h({ "cf-visitor": '{"scheme":"https"}', "x-forwarded-proto": "http" }))).toBeNull();
    expect(httpsRedirect("http://localhost:3000/", h({ "x-forwarded-proto": "http" }))).toBeNull();
    expect(httpsRedirect("http://localhost:3000/", h({ "cf-visitor": "garbage" }))).toBeNull();
  });
});

describe("crossSiteWrite", () => {
  it("blocks writes to the API sent from another site", () => {
    expect(crossSiteWrite("POST", "/api/login", h({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(crossSiteWrite("DELETE", "/api/transactions/x", h({ "sec-fetch-site": "cross-site" }))).toBe(true);
  });
  it("allows same-site writes, reads, and clients that send no fetch metadata (phone app, shortcut)", () => {
    expect(crossSiteWrite("POST", "/api/login", h({ "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(crossSiteWrite("GET", "/api/data", h({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(crossSiteWrite("POST", "/api/notifications/ingest", h({}))).toBe(false);
    expect(crossSiteWrite("POST", "/beranda", h({ "sec-fetch-site": "cross-site" }))).toBe(false);
  });
});
