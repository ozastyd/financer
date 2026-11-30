import { describe, expect, it } from "vitest";
import { formatMoney, formatShortMoney, formatSignedMoney, mainCurrency, parseMoneyInput, setMainCurrency, shortMoney } from "./money";
import { formatPercent, formatShort, percent, roundUpTo } from "./money";

const formatRupiah = (v: number) => formatMoney(v, "IDR");
const formatSigned = (v: number) => formatSignedMoney(v, "IDR");
const parseRupiahInput = (t: string) => parseMoneyInput(t, "IDR");

describe("formatRupiah", () => {
  it("formats with dot thousands separators and no space", () => {
    expect(formatRupiah(1_500_000)).toBe("Rp1.500.000");
    expect(formatRupiah(0)).toBe("Rp0");
    expect(formatRupiah(35_000)).toBe("Rp35.000");
    expect(formatRupiah(999)).toBe("Rp999");
  });
  it("uses a real minus sign for negatives", () => {
    expect(formatRupiah(-87_000)).toBe("−Rp87.000");
  });
  it("rounds fractional input", () => {
    expect(formatRupiah(1000.6)).toBe("Rp1.001");
  });
});

describe("formatSigned", () => {
  it("prefixes + and −", () => {
    expect(formatSigned(350_000)).toBe("+Rp350.000");
    expect(formatSigned(-35_000)).toBe("−Rp35.000");
    expect(formatSigned(0)).toBe("Rp0");
  });
});

describe("formatShort", () => {
  it("abbreviates", () => {
    expect(formatShort(2_930_000)).toBe("2,93 jt");
    expect(formatShort(750_000)).toBe("750 rb");
    expect(formatShort(12_500_000)).toBe("12,5 jt");
    expect(formatShort(1_200_000_000)).toBe("1,2 M");
    expect(formatShort(500)).toBe("500");
  });
});

describe("parseRupiahInput", () => {
  it("keeps digits only", () => {
    expect(parseRupiahInput("Rp 1.500.000")).toBe(1_500_000);
    expect(parseRupiahInput("35000")).toBe(35_000);
  });
  it("returns null for empty or oversized input", () => {
    expect(parseRupiahInput("")).toBeNull();
    expect(parseRupiahInput("abc")).toBeNull();
    expect(parseRupiahInput("99999999999999")).toBeNull();
  });
});

describe("percent helpers", () => {
  it("clamps and formats", () => {
    expect(percent(4_250_000, 10_000_000)).toBe(42.5);
    expect(percent(5, 0)).toBe(0);
    expect(percent(20, 10)).toBe(100);
    expect(formatPercent(42.5)).toBe("42,5%");
    expect(formatPercent(10)).toBe("10%");
  });
  it("rounds up to a step", () => {
    expect(roundUpTo(821_429, 5_000)).toBe(825_000);
  });
});


// The formatter from before multi-currency; Rupiah output must stay byte-identical.
const oldRupiah = (value: number) => {
  const n = Math.round(value);
  const body = `Rp${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.abs(n))}`;
  return n < 0 ? `−${body}` : body;
};

describe("formatMoney", () => {
  it("matches the old Rupiah output exactly", () => {
    for (const v of [0, 1, 999, 35_000, 241_191, 1_500_000, -87_000, 1000.6, 1_000_000_000_000]) expect(formatMoney(v, "IDR")).toBe(oldRupiah(v));
  });
  it("formats other currencies from minor units", () => {
    expect(formatMoney(6740, "MYR")).toBe("RM67,40");
    expect(formatMoney(1250, "USD")).toBe("US$12,50");
    expect(formatMoney(1200, "JPY")).toBe("¥1.200");
    expect(formatMoney(150_000_00, "MYR")).toBe("RM150.000,00");
    expect(formatMoney(-6740, "MYR")).toBe("−RM67,40");
  });
  it("defaults to the main currency", () => {
    setMainCurrency("MYR");
    expect(mainCurrency()).toBe("MYR");
    expect(formatMoney(6740)).toBe("RM67,40");
    setMainCurrency("IDR");
    expect(formatMoney(6740)).toBe("Rp6.740");
  });
});

describe("formatSignedMoney / formatShortMoney", () => {
  it("signs non-Rupiah amounts", () => {
    expect(formatSignedMoney(6740, "MYR")).toBe("+RM67,40");
    expect(formatSignedMoney(0, "MYR")).toBe("RM0,00");
    expect(formatSignedMoney(350_000, "IDR")).toBe("+Rp350.000");
  });
  it("keeps Rupiah short form and prefixes others", () => {
    expect(formatShortMoney(1_200_000, "IDR")).toBe("1,2 jt");
    expect(formatShortMoney(120_000, "MYR")).toBe("RM1 rb");
    expect(formatShortMoney(1_250_000_00, "MYR")).toBe("RM1,25 jt");
    expect(formatShortMoney(4500, "MYR")).toBe("RM45");
  });
});

describe("parseMoneyInput", () => {
  it("reads decimals for currencies that have them", () => {
    expect(parseMoneyInput("RM 67,40", "MYR")).toBe(6740);
    expect(parseMoneyInput("67.40", "MYR")).toBe(6740);
    expect(parseMoneyInput("67,4", "MYR")).toBe(6740);
    expect(parseMoneyInput("67", "MYR")).toBe(6700);
    expect(parseMoneyInput("1.500,50", "MYR")).toBe(150050);
    expect(parseMoneyInput("1,500.50", "USD")).toBe(150050);
  });
  it("keeps Rupiah digits-only parsing", () => {
    expect(parseMoneyInput("1.500.000", "IDR")).toBe(1_500_000);
    expect(parseMoneyInput("Rp 15.000", "IDR")).toBe(15_000);
    expect(parseMoneyInput("", "IDR")).toBeNull();
    expect(parseMoneyInput("abc", "MYR")).toBeNull();
  });
});


describe("shortMoney", () => {
  it("keeps the Rupiah short form", () => {
    expect(shortMoney(1_200_000, "IDR")).toBe("Rp1,2 jt");
    expect(shortMoney(910_400, "IDR")).toBe("Rp910 rb");
    expect(shortMoney(-910_400, "IDR")).toBe("Rp910 rb");
    expect(shortMoney(850, "IDR")).toBe("Rp850");
  });
  it("shortens other currencies from minor units", () => {
    expect(shortMoney(125_000_000, "MYR")).toBe("RM1,3 jt");
    expect(shortMoney(450_000, "MYR")).toBe("RM5 rb");
    expect(shortMoney(6740, "MYR")).toBe("RM67,40");
  });
});

import { idrStep } from "./money";

describe("idrStep", () => {
  it("returns Rupiah amounts unchanged", () => {
    expect(idrStep(5_000, "IDR")).toBe(5_000);
    expect(idrStep(50_000, "IDR")).toBe(50_000);
  });
  it("turns a Rupiah-sized step into a round amount in another currency (minor units)", () => {
    expect(idrStep(5_000, "MYR")).toBe(100); // RM1
    expect(idrStep(10_000, "MYR")).toBe(200); // RM2
    expect(idrStep(50_000, "MYR")).toBe(1_000); // RM10
    expect(idrStep(1_000_000, "MYR")).toBe(20_000); // RM200
    expect(idrStep(10_000, "JPY")).toBe(100); // ¥100
  });
});

import { rateText } from "./money";

describe("rateText", () => {
  it("shows whichever direction reads naturally", () => {
    expect(rateText(4458.05, "MYR", "IDR")).toBe("1 RM = Rp4.458");
    expect(rateText(0.0002247, "IDR", "MYR")).toBe("RM1 = Rp4.450");
  });
});
