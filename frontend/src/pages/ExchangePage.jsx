import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Plus, Trash2, Undo2 } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import {
  computeBillPreview,
  formatINR,
  paiseToInput,
  rupeesToPaise,
} from "../utils/money";

function makeItem(category, material) {
  const rate =
    category.kind === "fabric"
      ? material.default_rate_per_metre_paise
      : material.default_price_paise;
  return {
    key: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    category_id: category.id,
    material_id: material.id,
    quantity: "1",
    unit: category.kind === "fabric" ? "metre" : category.default_unit || "piece",
    rateInput: paiseToInput(rate),
    amountInput: paiseToInput(rate),
  };
}

export default function ExchangePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["sale", id],
    queryFn: () => apiFetch(`/sales/${id}`),
  });
  const { data: catalogData } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => apiFetch("/catalog"),
  });

  const categories = catalogData?.categories || [];
  const materials = catalogData?.materials || [];
  const shopSettings = catalogData?.shop_settings;

  const [returnState, setReturnState] = useState({});
  const [newItems, setNewItems] = useState([]);
  const [reason, setReason] = useState("");
  const [discountType, setDiscountType] = useState("none");
  const [discountValue, setDiscountValue] = useState("");
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstRatePercent, setGstRatePercent] = useState("5");
  const [gstInclusive, setGstInclusive] = useState(false);
  const [payments, setPayments] = useState([{ mode: "cash", amount: "" }]);
  const [cashReceived, setCashReceived] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const sale = data?.sale;

  useEffect(() => {
    if (!sale) return;
    const initial = {};
    for (const item of sale.items || []) {
      initial[item.id] = { selected: false, quantity: String(item.quantity) };
    }
    setReturnState(initial);
  }, [sale]);

  useEffect(() => {
    if (!shopSettings) return;
    setGstEnabled(Boolean(shopSettings.gst_enabled));
    setGstRatePercent(String((shopSettings.default_gst_rate_bps || 0) / 100));
    setGstInclusive(Boolean(shopSettings.gst_inclusive));
  }, [shopSettings]);

  const materialsFor = (categoryId) =>
    materials.filter((m) => m.category_id === categoryId);

  const returnLines = useMemo(() => {
    if (!sale) return [];
    return (sale.items || [])
      .map((item) => {
        const state = returnState[item.id];
        const qty = Number(state?.quantity || 0);
        const billedQty = Number(item.quantity) || 1;
        const selected = Boolean(state?.selected) && qty > 0;
        const credit = selected
          ? Math.round((item.amount_paise * Math.min(qty, billedQty)) / billedQty)
          : 0;
        return { item, state, qty, billedQty, selected, credit };
      })
      .filter((line) => line.selected);
  }, [sale, returnState]);

  const returnCreditPaise = returnLines.reduce((sum, line) => sum + line.credit, 0);

  const subtotalPaise = newItems.reduce(
    (sum, item) => sum + rupeesToPaise(item.amountInput),
    0
  );
  const gstRateBps = Math.round(Number(gstRatePercent || 0) * 100);
  const totals = useMemo(
    () =>
      computeBillPreview({
        subtotalPaise,
        discountType,
        discountValue,
        gstEnabled,
        gstRateBps,
        gstInclusive,
      }),
    [subtotalPaise, discountType, discountValue, gstEnabled, gstRateBps, gstInclusive]
  );

  const payablePaise = totals.totalPaise - returnCreditPaise;
  const refundDue = payablePaise < 0;

  function updateReturn(itemId, patch) {
    setReturnState((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] || {}), ...patch },
    }));
  }

  function addNewItem() {
    const category = categories[0];
    if (!category) return;
    const material = materialsFor(category.id)[0];
    if (!material) return;
    setNewItems((prev) => [...prev, makeItem(category, material)]);
  }

  function updateNewItem(index, patch) {
    setNewItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function changeCategory(index, categoryId) {
    const category = categories.find((c) => c.id === categoryId);
    const material = materialsFor(categoryId)[0];
    if (!category || !material) return;
    updateNewItem(index, makeItemWithKey(newItems[index].key, category, material));
  }

  function changeMaterial(index, materialId) {
    const category = categories.find((c) => c.id === newItems[index].category_id);
    const material = materials.find((m) => m.id === materialId);
    if (!category || !material) return;
    updateNewItem(index, makeItemWithKey(newItems[index].key, category, material));
  }

  function makeItemWithKey(key, category, material) {
    return { ...makeItem(category, material), key };
  }

  async function handleSubmit() {
    setSubmitError("");
    if (returnLines.length === 0) {
      setSubmitError("Select at least one item to return.");
      return;
    }
    for (const line of returnLines) {
      if (line.qty > line.billedQty) {
        setSubmitError(
          `Cannot return more than ${line.billedQty} ${line.item.unit} of ${line.item.material_name}.`
        );
        return;
      }
    }
    if (newItems.length === 0) {
      setSubmitError("Add at least one replacement item.");
      return;
    }
    if (newItems.some((item) => !item.material_id || rupeesToPaise(item.amountInput) <= 0)) {
      setSubmitError("Every replacement item needs a material and a selling amount above ₹0.");
      return;
    }
    if (totals.discountInvalid) {
      setSubmitError("Discount cannot exceed the replacement items subtotal.");
      return;
    }
    if (refundDue) {
      setSubmitError(
        "Cash refunds are not supported in this version. Choose replacement items of equal or greater value."
      );
      return;
    }

    const payList = payments
      .map((p) => ({ mode: p.mode, amount_paise: rupeesToPaise(p.amount) }))
      .filter((p) => p.amount_paise > 0);
    const paySum = payList.reduce((sum, p) => sum + p.amount_paise, 0);
    if (payablePaise > 0) {
      if (paySum === 0) {
        setSubmitError(
          `Enter a payment of ${formatINR(payablePaise)} (or less if paying on credit).`
        );
        return;
      }
      if (paySum > payablePaise) {
        setSubmitError(
          `Payment total (${formatINR(paySum)}) cannot exceed the amount payable (${formatINR(payablePaise)}).`
        );
        return;
      }
    }

    const cashSum = payList
      .filter((p) => p.mode === "cash")
      .reduce((sum, p) => sum + p.amount_paise, 0);
    let cashReceivedPaise = null;
    if (cashSum > 0) {
      cashReceivedPaise = rupeesToPaise(cashReceived);
      if (!cashReceivedPaise || cashReceivedPaise < cashSum) {
        setSubmitError("Cash received must be at least the cash portion.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(`/sales/${id}/exchange`, {
        method: "POST",
        body: JSON.stringify({
          return_items: returnLines.map((line) => ({
            sale_item_id: line.item.id,
            quantity: line.qty,
          })),
          items: newItems.map((item) => ({
            category_id: item.category_id,
            material_id: item.material_id,
            quantity: Number(item.quantity),
            unit: item.unit,
            rate_paise: rupeesToPaise(item.rateInput),
            amount_paise: rupeesToPaise(item.amountInput),
            deduct_stock: true,
          })),
          payments: payablePaise > 0 ? payList : [],
          cash_received_paise: cashReceivedPaise,
          reason: reason.trim() || null,
          discount_type: discountType,
          discount_value: discountType === "none" ? 0 : Number(discountValue || 0),
          gst_enabled: gstEnabled,
          gst_rate_bps: gstEnabled ? gstRateBps : 0,
          gst_inclusive: gstInclusive,
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sale", id] }),
        queryClient.invalidateQueries({ queryKey: ["sale-exchanges", id] }),
        queryClient.invalidateQueries({ queryKey: ["sales"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["report"] }),
        queryClient.invalidateQueries({ queryKey: ["day-close"] }),
      ]);
      navigate(`/bills/${res.new_sale.id}`, {
        state: { warnings: res.warnings || [] },
      });
    } catch (err) {
      setSubmitError(err.message || "Could not process this exchange. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isLoading) return <div className="p-8 text-center">Loading bill...</div>;
  if (error || !sale) {
    return <div className="p-8 text-center text-danger">{error?.message || "Bill not found."}</div>;
  }
  if (sale.status !== "saved") {
    return (
      <div className="p-8 text-center text-danger">
        Only saved bills can be exchanged. This bill is {sale.status}.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Exchange / Partial Return"
        subtitle={`Return selected items from ${sale.bill_no} and bill the replacement items.`}
      >
        <Link
          to={`/bills/${id}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CEC4] bg-white px-3.5 py-2.5 text-sm font-medium min-h-[44px] hover:bg-cream"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to bill
        </Link>
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Return items from the original bill */}
          <section className="bg-white rounded-2xl border border-[#E8DFD5] p-4 md:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-lg">1. Select items to return</h2>
                <p className="text-xs text-ink/60">
                  Returned stock goes back to inventory and is credited to the new bill.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                <Undo2 className="w-4 h-4" />
                {formatINR(returnCreditPaise)}
              </span>
            </div>

            <div className="divide-y divide-[#EFE7DF]">
              {(sale.items || []).map((item) => {
                const state = returnState[item.id] || { selected: false, quantity: "1" };
                const billedQty = Number(item.quantity) || 1;
                const qty = Number(state.quantity || 0);
                const credit = state.selected
                  ? Math.round((item.amount_paise * Math.min(qty, billedQty)) / billedQty)
                  : 0;
                return (
                  <div key={item.id} className="py-3 flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(state.selected)}
                        onChange={(e) =>
                          updateReturn(item.id, { selected: e.target.checked })
                        }
                        className="w-5 h-5 accent-primary rounded shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold text-sm truncate">
                          {item.category_name} — {item.material_name}
                        </span>
                        <span className="block text-xs text-ink/60">
                          {billedQty} {item.unit} billed • {formatINR(item.amount_paise)}
                          {item.option_names ? ` • ${item.option_names}` : ""}
                        </span>
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={billedQty}
                        value={state.quantity}
                        onChange={(e) =>
                          updateReturn(item.id, { quantity: e.target.value })
                        }
                        disabled={!state.selected}
                        aria-label={`Return quantity for ${item.material_name}`}
                        className="w-20 px-2 py-2 rounded-lg border border-[#D8CEC4] text-sm tabular-nums disabled:opacity-50"
                      />
                      <span className="text-xs text-ink/60">{item.unit}</span>
                      <span className="w-20 text-right text-sm font-bold text-success tabular-nums">
                        {formatINR(credit)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Replacement items */}
          <section className="bg-white rounded-2xl border border-[#E8DFD5] p-4 md:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-lg">2. Replacement items</h2>
                <p className="text-xs text-ink/60">
                  These items are billed on a new bill. Stock is deducted normally.
                </p>
              </div>
              <button
                type="button"
                onClick={addNewItem}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-primary text-primary text-sm font-semibold min-h-[44px] hover:bg-blue-50"
              >
                <Plus className="w-4 h-4" />
                Add item
              </button>
            </div>

            {newItems.length === 0 ? (
              <div className="py-6 text-center text-sm text-ink/55">
                Tap <strong>Add item</strong> to choose the new saree or fabric.
              </div>
            ) : (
              <div className="space-y-3">
                {newItems.map((item, index) => {
                  const category = categories.find((c) => c.id === item.category_id);
                  const categoryMaterials = materialsFor(item.category_id);
                  return (
                    <div
                      key={item.key}
                      className="rounded-xl border border-[#EFE7DF] bg-[#FBF7F2] p-3 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={item.category_id}
                          onChange={(e) => changeCategory(index, Number(e.target.value))}
                          aria-label="Replacement category"
                          className="px-3 py-2 rounded-lg border border-[#D8CEC4] bg-white text-sm min-h-[44px]"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={item.material_id}
                          onChange={(e) => changeMaterial(index, Number(e.target.value))}
                          aria-label="Replacement material"
                          className="px-3 py-2 rounded-lg border border-[#D8CEC4] bg-white text-sm min-h-[44px]"
                        >
                          {categoryMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                        <div>
                          <label className="block text-xs font-semibold text-ink/70 mb-1">
                            Qty / length
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={item.quantity}
                            onChange={(e) =>
                              updateNewItem(index, { quantity: e.target.value })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-[#D8CEC4] text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink/70 mb-1">
                            Unit
                          </label>
                          <select
                            value={item.unit}
                            onChange={(e) =>
                              updateNewItem(index, { unit: e.target.value })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-[#D8CEC4] bg-white text-sm"
                          >
                            <option value="piece">Piece</option>
                            <option value="metre">Metre</option>
                            <option value="cm">cm</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink/70 mb-1">
                            Rate (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.rateInput}
                            onChange={(e) =>
                              updateNewItem(index, { rateInput: e.target.value })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-[#D8CEC4] text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-primary mb-1">
                            Amount (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="1"
                            value={item.amountInput}
                            onChange={(e) =>
                              updateNewItem(index, { amountInput: e.target.value })
                            }
                            className="w-full px-2 py-2 rounded-lg border-2 border-primary/40 bg-white text-sm font-bold tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-ink/50">
                          {category?.name || ""} —{" "}
                          {categoryMaterials.find((m) => m.id === item.material_id)?.name || ""}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setNewItems((prev) => prev.filter((_, i) => i !== index))
                          }
                          className="inline-flex items-center gap-1 text-xs text-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink/70 mb-1">
                Exchange reason (optional)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Returned saree, took a different design"
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4] text-sm"
              />
            </div>
          </section>
        </div>

        {/* Summary + payments */}
        <aside className="lg:col-span-5 bg-white rounded-2xl border border-[#E8DFD5] p-4 md:p-5 space-y-4 lg:sticky lg:top-6">
          <h2 className="font-bold text-lg border-b border-[#E8DFD5] pb-3">Exchange summary</h2>

          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span>Replacement items</span>
              <span className="font-semibold tabular-nums">{formatINR(subtotalPaise)}</span>
            </div>
            {totals.discountPaise > 0 && (
              <div className="flex justify-between text-success">
                <span>Discount</span>
                <span className="tabular-nums">− {formatINR(totals.discountPaise)}</span>
              </div>
            )}
            {gstEnabled && totals.gstPaise > 0 && (
              <div className="flex justify-between">
                <span>GST ({gstRatePercent}% {gstInclusive ? "incl." : "excl."})</span>
                <span className="tabular-nums">{formatINR(totals.gstPaise)}</span>
              </div>
            )}
            <div className="flex justify-between font-semibold">
              <span>New bill total</span>
              <span className="tabular-nums">{formatINR(totals.totalPaise)}</span>
            </div>
            <div className="flex justify-between text-success">
              <span>Less: return credit</span>
              <span className="tabular-nums">− {formatINR(returnCreditPaise)}</span>
            </div>
            <div className="flex justify-between items-baseline pt-2 border-t border-[#D8CEC4]">
              <span className="font-bold">Amount payable</span>
              <span
                className={`text-2xl font-extrabold tabular-nums ${
                  refundDue ? "text-danger" : "text-primary"
                }`}
              >
                {formatINR(payablePaise)}
              </span>
            </div>
            {refundDue && (
              <p className="text-xs text-danger">
                Cash refunds are not supported. Add higher-value replacement items.
              </p>
            )}
          </div>

          {/* Discount + GST */}
          <div className="border-t border-[#E8DFD5] pt-3 space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium w-16">Discount</span>
              <div className="flex rounded-xl border border-[#D8CEC4] overflow-hidden">
                {[
                  { key: "none", label: "None" },
                  { key: "flat", label: "₹" },
                  { key: "percent", label: "%" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setDiscountType(opt.key);
                      if (opt.key === "none") setDiscountValue("");
                    }}
                    className={`px-3 py-2 text-xs font-semibold min-h-[40px] ${
                      discountType === opt.key ? "bg-primary text-white" : "bg-white text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {discountType !== "none" && (
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  aria-label="Discount value"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#D8CEC4] min-h-[40px] tabular-nums text-sm"
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="w-4 h-4 accent-primary"
                />
                GST
              </label>
              {gstEnabled && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    value={gstRatePercent}
                    onChange={(e) => setGstRatePercent(e.target.value)}
                    aria-label="GST rate percent"
                    className="w-16 px-2 py-1 rounded-lg border border-[#D8CEC4] text-right tabular-nums text-xs"
                  />
                  <span className="text-xs">%</span>
                  <button
                    type="button"
                    onClick={() => setGstInclusive((v) => !v)}
                    className="text-xs px-2 py-1 rounded-lg border border-[#D8CEC4] bg-[#FBF7F2]"
                  >
                    {gstInclusive ? "Incl." : "Excl."}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Payments for the difference */}
          <div className="border-t border-[#E8DFD5] pt-3 space-y-2">
            <div className="text-sm font-semibold">
              Payment {payablePaise === 0 ? "(none due)" : "for the difference"}
            </div>
            {payablePaise > 0 ? (
              <>
                <p className="text-xs text-ink/55">
                  Pay in full or less; any remaining amount is recorded as credit.
                </p>
                {payments.map((p, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={p.mode}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, mode: e.target.value } : x
                          )
                        )
                      }
                      aria-label="Payment mode"
                      className="px-2 py-2 rounded-lg border border-[#D8CEC4] text-sm min-h-[40px]"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                      <option value="credit">Credit</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Amount ₹"
                      value={p.amount}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, amount: e.target.value } : x
                          )
                        )
                      }
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#D8CEC4] text-sm min-h-[40px] tabular-nums"
                    />
                    {payments.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPayments((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="px-2 py-2 text-danger text-sm"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPayments((prev) => [...prev, { mode: "cash", amount: "" }])
                    }
                    className="text-sm text-primary font-medium"
                  >
                    + Add payment
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const paid = payments.reduce(
                        (sum, p) => sum + rupeesToPaise(p.amount),
                        0
                      );
                      const remaining = payablePaise - paid;
                      if (remaining > 0) {
                        setPayments((prev) => [
                          ...prev,
                          { mode: "cash", amount: (remaining / 100).toFixed(2) },
                        ]);
                      }
                    }}
                    className="text-sm text-ink/60"
                  >
                    Fill remaining
                  </button>
                </div>
                {payments.some((p) => p.mode === "cash") && (
                  <div>
                    <label className="block text-xs font-semibold text-ink/70 mb-1">
                      Cash received (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-lg border border-[#D8CEC4] min-h-[40px] tabular-nums text-sm"
                    />
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-ink/55">
                The return credit covers the full replacement value.
              </p>
            )}
          </div>

          {submitError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-danger text-sm flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting || returnLines.length === 0 || newItems.length === 0 || refundDue}
            onClick={handleSubmit}
            className="w-full bg-primary hover:bg-primary-dark text-white font-bold text-lg py-3.5 rounded-xl min-h-[52px] disabled:opacity-50"
          >
            {submitting ? "Processing..." : "Confirm exchange"}
          </button>
        </aside>
      </div>
    </div>
  );
}
