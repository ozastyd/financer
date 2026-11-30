import { describe, expect, it } from "vitest";
import { citationParts, stripCitations } from "./coach-chat";

describe("citationParts", () => {
  it("attaches each marker group to the text before it", () => {
    expect(citationParts("Harganya Rp5 juta di Tokopedia [1]. Di Shopee lebih murah [2][3], tapi stok terbatas.")).toEqual([
      { text: "Harganya Rp5 juta di Tokopedia", cite: ["1"] },
      { text: ". " },
      { text: "Di Shopee lebih murah", cite: ["2", "3"] },
      { text: ", tapi stok terbatas." },
    ]);
  });

  it("reads comma lists and drops repeats", () => {
    expect(citationParts("Promo sampai akhir bulan [1, 2][2]")).toEqual([{ text: "Promo sampai akhir bulan", cite: ["1", "2"] }]);
  });

  it("leaves an answer without markers whole", () => {
    expect(citationParts("Pengeluaranmu bulan ini Rp1.200.000.")).toEqual([{ text: "Pengeluaranmu bulan ini Rp1.200.000." }]);
  });

  it("cites only the sentence or line before the marker", () => {
    expect(citationParts("Pengeluaranmu Rp43.500.\nHarga AirPods 4: Rp2.249.000 [1]")).toEqual([
      { text: "Pengeluaranmu Rp43.500.\n" },
      { text: "Harga AirPods 4: Rp2.249.000", cite: ["1"] },
    ]);
  });

  it("leaves other brackets alone", () => {
    expect(citationParts("Pilih [opsi A] saja [1]")).toEqual([{ text: "Pilih [opsi A] saja", cite: ["1"] }]);
  });
});

describe("stripCitations", () => {
  it("removes markers and the space before them", () => {
    expect(stripCitations("Harganya Rp5 juta [1]. Lebih murah [2][3], ya [1, 2]")).toBe("Harganya Rp5 juta. Lebih murah, ya");
  });
});
