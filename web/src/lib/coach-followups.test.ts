import { describe, expect, it } from "vitest";
import { FOLLOW_UP_MARK, splitFollowUps } from "./coach";

describe("splitFollowUps", () => {
  it("takes the questions after the mark and keeps the answer clean", () => {
    const r = splitFollowUps(`Bulan ini kamu masih aman.\n\n${FOLLOW_UP_MARK}\n- Gimana cara hemat makan?\n- Kapan dana daruratku penuh?`);
    expect(r.body).toBe("Bulan ini kamu masih aman.");
    expect(r.followUps).toEqual(["Gimana cara hemat makan?", "Kapan dana daruratku penuh?"]);
  });

  it("holds back a half-written mark while streaming", () => {
    expect(splitFollowUps("Masih aman.\n\n[[lan").body).toBe("Masih aman.");
    expect(splitFollowUps("Masih aman.\n\n[[lan").followUps).toEqual([]);
  });

  it("leaves an answer without the mark alone", () => {
    expect(splitFollowUps("Harga iPhone sekitar Rp15 juta [1].")).toEqual({ body: "Harga iPhone sekitar Rp15 juta [1].", followUps: [] });
  });

  it("accepts numbered lists, quotes and odd casing; drops repeats and keeps three", () => {
    const r = splitFollowUps(`Oke.\n[[ Lanjut ]]\n1. "Cara nabung lebih cepat?"\n2) cara nabung lebih cepat?\n• Utangku lunas kapan?\n- Aman pakai paylater?\n- Perlu asuransi nggak?`);
    expect(r.followUps).toEqual(["Cara nabung lebih cepat?", "Utangku lunas kapan?", "Aman pakai paylater?"]);
  });

  it("ignores empty and overly long lines", () => {
    const long = "a".repeat(120);
    expect(splitFollowUps(`Oke.\n${FOLLOW_UP_MARK}\n-\n- ${long}\n- Bisa beli motor?`).followUps).toEqual(["Bisa beli motor?"]);
  });
});
