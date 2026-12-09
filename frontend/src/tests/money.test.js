import { describe, expect, it } from "vitest";
import { computeBillPreview, computeLineEstimatePaise, formatINR } from "../utils/money";

describe("money & billing preview helpers", () => {
  it("computes fabric cm and metre estimates accurately", () => {
    expect(
      computeLineEstimatePaise({
        categoryKind: "fabric",
        quantity: 2,
        unit: "metre",
        defaultRatePerMetrePaise: 10000,
      })
    ).toBe(20000);

    expect(
      computeLineEstimatePaise({
        categoryKind: "fabric",
        quantity: 150,
        unit: "cm",
        defaultRatePerMetrePaise: 12000,
      })
    ).toBe(18000);
  });

  it("matches TRD worked examples for discount and GST", () => {
    const noGst = computeBillPreview({
      subtotalPaise: 390000,
      discountType: "flat",
      discountValue: 100,
      gstEnabled: false,
      gstRateBps: 0,
      gstInclusive: false,
    });
    expect(noGst.discountPaise).toBe(10000);
    expect(noGst.totalPaise).toBe(380000);

    const withGst = computeBillPreview({
      subtotalPaise: 390000,
      discountType: "flat",
      discountValue: 100,
      gstEnabled: true,
      gstRateBps: 500,
      gstInclusive: false,
    });
    expect(withGst.gstPaise).toBe(19000);
    expect(withGst.totalPaise).toBe(399000);
  });

  it("formats INR values cleanly", () => {
    expect(formatINR(380000)).toContain("3,800");
  });
});
