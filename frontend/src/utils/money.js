/** Format integer paise as Indian Rupees (e.g. ₹3,800 or ₹3,800.50). */
export function formatINR(paise) {
  const num = (Number(paise || 0) / 100);
  const hasDecimals = Math.abs(Number(paise || 0) % 100) > 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

/** Format paise as plain rupee string for numeric inputs (e.g. "1200" or "1200.50"). */
export function paiseToInput(paise) {
  const n = Number(paise || 0) / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** Convert rupee input string/number to integer paise safely. */
export function rupeesToPaise(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

/** Compute live fabric/piece estimate in integer paise matching backend rounding. */
export function computeLineEstimatePaise({
  categoryKind,
  quantity,
  unit,
  defaultPricePaise,
  defaultRatePerMetrePaise,
  ratePaiseOverride,
}) {
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) return 0;

  if (categoryKind === "fabric" || unit === "metre" || unit === "cm") {
    const rate =
      ratePaiseOverride !== undefined && ratePaiseOverride !== null
        ? Number(ratePaiseOverride)
        : Number(defaultRatePerMetrePaise || 0);
    const metres = unit === "cm" ? qty / 100 : qty;
    return Math.round(metres * rate);
  }
  const price =
    ratePaiseOverride !== undefined && ratePaiseOverride !== null
      ? Number(ratePaiseOverride)
      : Number(defaultPricePaise || 0);
  return Math.round(qty * price);
}

/** Compute live bill totals matching backend compute_bill_totals(). */
export function computeBillPreview({
  subtotalPaise,
  discountType,
  discountValue,
  gstEnabled,
  gstRateBps,
  gstInclusive,
}) {
  let discountPaise = 0;
  const dVal = Number(discountValue || 0);
  if (discountType === "flat" && dVal > 0) {
    discountPaise = Math.round(dVal * 100);
  } else if (discountType === "percent" && dVal > 0) {
    discountPaise = Math.round((subtotalPaise * dVal) / 100);
  }

  const discountInvalid = discountPaise > subtotalPaise || discountPaise < 0;
  const effectiveDiscount = discountInvalid ? 0 : discountPaise;
  const net = Math.max(0, subtotalPaise - effectiveDiscount);

  if (!gstEnabled || !gstRateBps) {
    return {
      subtotalPaise,
      discountPaise: effectiveDiscount,
      discountInvalid,
      taxablePaise: net,
      gstPaise: 0,
      totalPaise: net,
    };
  }

  if (gstInclusive) {
    const taxablePaise = Math.round((net * 10000) / (10000 + gstRateBps));
    return {
      subtotalPaise,
      discountPaise: effectiveDiscount,
      discountInvalid,
      taxablePaise,
      gstPaise: net - taxablePaise,
      totalPaise: net,
    };
  }

  const gstPaise = Math.round((net * gstRateBps) / 10000);
  return {
    subtotalPaise,
    discountPaise: effectiveDiscount,
    discountInvalid,
    taxablePaise: net,
    gstPaise,
    totalPaise: net + gstPaise,
  };
}

export function formatISTDateTime(isoString) {
  if (!isoString) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoString));
}
