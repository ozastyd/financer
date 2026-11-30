import { describe, expect, it } from "vitest";
import { CURRENCIES, currencyScale, detectCurrency, isCurrency, toMajor, toMinor } from "./currency";

describe("currency table", () => {
  it("keeps Rupiah at zero decimals (ISO says 2)", () => {
    expect(CURRENCIES.IDR.decimals).toBe(0);
    expect(CURRENCIES.MYR.decimals).toBe(2);
    expect(CURRENCIES.JPY.decimals).toBe(0);
  });
  it("knows which codes the ECB publishes", () => {
    expect(CURRENCIES.MYR.ecb).toBe(true);
    expect(CURRENCIES.VND.ecb).toBe(false);
    expect(CURRENCIES.AED.ecb).toBe(false);
  });
  it("validates codes", () => {
    expect(isCurrency("MYR")).toBe(true);
    expect(isCurrency("XYZ")).toBe(false);
    expect(isCurrency(5)).toBe(false);
  });
});

describe("minor units", () => {
  it("converts between major and minor", () => {
    expect(toMinor(67.4, "MYR")).toBe(6740);
    expect(toMinor(0.1 + 0.2, "MYR")).toBe(30);
    expect(toMinor(15000, "IDR")).toBe(15000);
    expect(toMajor(6740, "MYR")).toBe(67.4);
    expect(toMajor(15000, "IDR")).toBe(15000);
  });
});

describe("detectCurrency", () => {
  it.each([
    ["RM67.40", "MYR"],
    ["67,40 MYR", "MYR"],
    ["S$ 8", "SGD"],
    ["US$12.5", "USD"],
    ["$12.5", "USD"],
    ["€ 3", "EUR"],
    ["¥1200", "JPY"],
    ["฿ 90", "THB"],
    ["£4", "GBP"],
    ["Rp 15.000", "IDR"],
    ["15000 idr", "IDR"],
    ["120 aud", "AUD"],
  ])("%s → %s", (text, code) => expect(detectCurrency(text)).toBe(code));
  it("returns null without a currency hint", () => {
    expect(detectCurrency("67,40")).toBeNull();
    expect(detectCurrency("rumah")).toBeNull();
  });
});

describe("currencyScale", () => {
  it("is 1 for Rupiah and positive for others", () => {
    expect(currencyScale("IDR")).toBe(1);
    expect(currencyScale("MYR")).toBeGreaterThan(1000);
  });
});

import { guessCurrency } from "./currency";

describe("guessCurrency", () => {
  it.each([
    ["Asia/Kuala_Lumpur", "ms-MY", "MYR"],
    ["Asia/Kuching", "en-US", "MYR"],
    ["Asia/Singapore", "en-SG", "SGD"],
    ["Asia/Bangkok", "th-TH", "THB"],
    ["Asia/Tokyo", "ja-JP", "JPY"],
    ["Asia/Jakarta", "id-ID", "IDR"],
    ["Europe/Berlin", "de-DE", "EUR"],
    ["America/New_York", "en-US", "USD"],
    ["Antarctica/Troll", "xx", "IDR"],
  ])("%s / %s → %s", (tz, lang, code) => expect(guessCurrency(tz, lang)).toBe(code));
});

import { rescaleMinor } from "./currency";

describe("rescaleMinor", () => {
  it("keeps the written number when the currency is corrected", () => {
    expect(rescaleMinor(8_650_000, "MYR", "IDR")).toBe(86_500); // read as RM86.500,00, really Rp86.500
    expect(rescaleMinor(86_500, "IDR", "MYR")).toBe(8_650_000);
    expect(rescaleMinor(6740, "MYR", "SGD")).toBe(6740);
    expect(rescaleMinor(-420, "MYR", "IDR")).toBe(-4);
  });
});
