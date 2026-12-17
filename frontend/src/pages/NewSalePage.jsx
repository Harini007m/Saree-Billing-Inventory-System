import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2, AlertTriangle, UserRound } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { getLabels } from "../i18n/translations";
import {
  computeBillPreview,
  computeLineEstimatePaise,
  formatINR,
  paiseToInput,
  rupeesToPaise,
} from "../utils/money";

const DRAFT_STORAGE_KEY = "sb_draft_bill_v1";

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `sb-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function NewSalePage() {
  const { lang } = useAuth();
  const t = getLabels(lang);
  const navigate = useNavigate();
  const amountInputRef = useRef(null);

  const { data: catalogData, isLoading: catalogLoading } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => apiFetch("/catalog"),
  });

  const { data: inventoryData } = useQuery({
    queryKey: ["inventory"],
    queryFn: () => apiFetch("/inventory"),
  });

  // Load persisted draft
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [matchedCustomer, setMatchedCustomer] = useState(null);
  const [lastOrderCount, setLastOrderCount] = useState(null);

  const [items, setItems] = useState([]);
  const [discountType, setDiscountType] = useState("none");
  const [discountValue, setDiscountValue] = useState("");
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstRatePercent, setGstRatePercent] = useState("5");
  const [gstInclusive, setGstInclusive] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey());
  const [payments, setPayments] = useState([{ mode: "cash", amount: "" }]);
  const [cashReceived, setCashReceived] = useState("");

  // Current item builder state
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedMaterialId, setSelectedMaterialId] = useState(null);
  const [selectedOptionIds, setSelectedOptionIds] = useState([]);
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("piece");
  const [rateInput, setRateInput] = useState("");
  const [sellingAmountInput, setSellingAmountInput] = useState("");
  const [amountEditedManually, setAmountEditedManually] = useState(false);
  const [deductStock, setDeductStock] = useState(true);
  const [editingIndex, setEditingIndex] = useState(null);

  const [itemError, setItemError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const categories = useMemo(() => catalogData?.categories || [], [catalogData]);
  const materials = useMemo(() => catalogData?.materials || [], [catalogData]);
  const options = useMemo(() => catalogData?.options || [], [catalogData]);
  const shopSettings = catalogData?.shop_settings;

  // Restore draft once
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
        if (parsed.customerName) setCustomerName(parsed.customerName);
        if (Array.isArray(parsed.items)) setItems(parsed.items);
        if (parsed.discountType) setDiscountType(parsed.discountType);
        if (parsed.discountValue !== undefined) setDiscountValue(parsed.discountValue);
        if (parsed.idempotencyKey) setIdempotencyKey(parsed.idempotencyKey);
      }
    } catch {
      // ignore invalid storage
    }
    setDraftLoaded(true);
  }, []);

  // Initialize GST defaults from shop settings when no items yet
  useEffect(() => {
    if (shopSettings) {
      setGstEnabled(Boolean(shopSettings.gst_enabled));
      setGstRatePercent(String((shopSettings.default_gst_rate_bps || 0) / 100));
      setGstInclusive(Boolean(shopSettings.gst_inclusive));
    }
  }, [shopSettings]);

  // Persist draft to localStorage
  useEffect(() => {
    if (!draftLoaded) return;
    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        customerPhone,
        customerName,
        items,
        discountType,
        discountValue,
        idempotencyKey,
      })
    );
  }, [draftLoaded, customerPhone, customerName, items, discountType, discountValue, idempotencyKey]);

  // Default selected category once catalog loads
  useEffect(() => {
    if (categories.length > 0 && selectedCategoryId === null) {
      const first = categories[0];
      setSelectedCategoryId(first.id);
      setUnit(first.default_unit || "piece");
    }
  }, [categories, selectedCategoryId]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) || null,
    [categories, selectedCategoryId]
  );

  const categoryMaterials = useMemo(
    () => materials.filter((m) => m.category_id === selectedCategoryId),
    [materials, selectedCategoryId]
  );

  const categoryOptions = useMemo(
    () => options.filter((o) => o.category_id === selectedCategoryId),
    [options, selectedCategoryId]
  );

  const activeMaterial = useMemo(
    () => categoryMaterials.find((m) => m.id === selectedMaterialId) || null,
    [categoryMaterials, selectedMaterialId]
  );

  // Stock map for low-stock / availability hint
  const stockByPair = useMemo(() => {
    const map = {};
    for (const inv of inventoryData?.inventory || []) {
      map[`${inv.category_id}:${inv.material_id}`] = inv;
    }
    return map;
  }, [inventoryData]);

  // Auto-select first material when category changes (unless editing an existing line)
  useEffect(() => {
    if (!activeCategory || editingIndex !== null) return;
    if (categoryMaterials.length > 0) {
      const firstMat = categoryMaterials[0];
      setSelectedMaterialId(firstMat.id);
      setDeductStock(Boolean(firstMat.track_stock));
      setUnit(activeCategory.default_unit || "piece");
      setQuantity("1");
      const defaultRate =
        activeCategory.kind === "fabric"
          ? firstMat.default_rate_per_metre_paise
          : firstMat.default_price_paise;
      setRateInput(paiseToInput(defaultRate));
      setAmountEditedManually(false);
    } else {
      setSelectedMaterialId(null);
      setRateInput("");
    }
    setSelectedOptionIds([]);
  }, [activeCategory, categoryMaterials, editingIndex]);

  // Update rate when material changes
  function handleSelectMaterial(mat) {
    setSelectedMaterialId(mat.id);
    setDeductStock(Boolean(mat.track_stock));
    const defaultRate =
      activeCategory?.kind === "fabric"
        ? mat.default_rate_per_metre_paise
        : mat.default_price_paise;
    setRateInput(paiseToInput(defaultRate));
    setAmountEditedManually(false);
    setItemError("");
    setTimeout(() => amountInputRef.current?.focus(), 0);
  }

  const estimatedPaise = useMemo(() => {
    if (!activeCategory || !activeMaterial) return 0;
    return computeLineEstimatePaise({
      categoryKind: activeCategory.kind,
      quantity,
      unit,
      defaultPricePaise: activeMaterial.default_price_paise,
      defaultRatePerMetrePaise: activeMaterial.default_rate_per_metre_paise,
      ratePaiseOverride: rateInput !== "" ? rupeesToPaise(rateInput) : undefined,
    });
  }, [activeCategory, activeMaterial, quantity, unit, rateInput]);

  useEffect(() => {
    if (!amountEditedManually) {
      setSellingAmountInput(estimatedPaise > 0 ? paiseToInput(estimatedPaise) : "");
    }
  }, [estimatedPaise, amountEditedManually]);

  // Customer phone lookup when 10 digits entered
  useEffect(() => {
    const clean = customerPhone.trim();
    if (!/^\d{10}$/.test(clean)) {
      setMatchedCustomer(null);
      setLastOrderCount(null);
      return;
    }
    let cancelled = false;
    apiFetch(`/customers?phone=${clean}`)
      .then(async (res) => {
        if (cancelled) return;
        const found = res.customers?.[0];
        if (found) {
          setMatchedCustomer(found);
          setCustomerName(found.name);
          const hist = await apiFetch(`/customers/${found.id}/sales`);
          if (!cancelled) setLastOrderCount(hist.sales?.length ?? 0);
        } else {
          setMatchedCustomer(null);
          setLastOrderCount(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customerPhone]);

  const phoneError =
    customerPhone.trim() !== "" && !/^\d{10}$/.test(customerPhone.trim())
      ? "Phone must be 10 digits (or leave blank)"
      : "";

  function toggleOption(optId) {
    setSelectedOptionIds((prev) =>
      prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
    );
  }

  function resetItemForm(targetCategory = activeCategory) {
    setEditingIndex(null);
    setAmountEditedManually(false);
    setQuantity("1");
    setSelectedOptionIds([]);
    if (targetCategory) {
      const mats = materials.filter((m) => m.category_id === targetCategory.id);
      const m = mats[0] || null;
      setSelectedMaterialId(m ? m.id : null);
      setUnit(targetCategory.default_unit || "piece");
      if (m) {
        const defaultRate =
          targetCategory.kind === "fabric"
            ? m.default_rate_per_metre_paise
            : m.default_price_paise;
        setRateInput(paiseToInput(defaultRate));
        setDeductStock(Boolean(m.track_stock));
      }
    }
    setItemError("");
  }

  function handleConfirmItem(e) {
    if (e) e.preventDefault();
    setItemError("");
    if (!activeCategory || !activeMaterial) {
      setItemError("Please select a category and material.");
      return;
    }
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setItemError("Quantity / length must be greater than zero.");
      return;
    }
    const amountPaise = rupeesToPaise(sellingAmountInput);
    if (amountPaise <= 0) {
      setItemError("Selling amount must be greater than ₹0.");
      return;
    }

    const optNames = categoryOptions
      .filter((o) => selectedOptionIds.includes(o.id))
      .map((o) => o.name)
      .join(", ");

    const newItem = {
      category_id: activeCategory.id,
      category_name: activeCategory.name,
      category_kind: activeCategory.kind,
      material_id: activeMaterial.id,
      material_name: activeMaterial.name,
      option_ids: selectedOptionIds,
      option_names: optNames,
      quantity: qtyNum,
      unit,
      rate_paise: rupeesToPaise(rateInput),
      estimated_paise: estimatedPaise,
      amount_paise: amountPaise,
      deduct_stock: deductStock,
    };

    if (editingIndex !== null) {
      setItems((prev) => prev.map((it, idx) => (idx === editingIndex ? newItem : it)));
    } else {
      setItems((prev) => [...prev, newItem]);
    }
    resetItemForm(activeCategory);
  }

  function handleEditItem(idx) {
    const it = items[idx];
    setEditingIndex(idx);
    setSelectedCategoryId(it.category_id);
    setSelectedMaterialId(it.material_id);
    setSelectedOptionIds(it.option_ids || []);
    setQuantity(String(it.quantity));
    setUnit(it.unit);
    setRateInput(paiseToInput(it.rate_paise));
    setSellingAmountInput(paiseToInput(it.amount_paise));
    setAmountEditedManually(true);
    setDeductStock(Boolean(it.deduct_stock));
  }

  function handleRemoveItem(idx) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    if (editingIndex === idx) resetItemForm();
  }

  const subtotalPaise = useMemo(
    () => items.reduce((sum, it) => sum + it.amount_paise, 0),
    [items]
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

  async function handleGenerateBill() {
    setSubmitError("");
    if (items.length === 0) {
      setSubmitError("Add at least one item before generating a bill.");
      return;
    }
    if (phoneError) {
      setSubmitError(phoneError);
      return;
    }
    if (totals.discountInvalid) {
      setSubmitError("Discount cannot exceed subtotal.");
      return;
    }
    const payList = payments
      .map((p) => ({ mode: p.mode, amount_paise: rupeesToPaise(p.amount) }))
      .filter((p) => p.amount_paise > 0);
    if (payList.length === 0) {
      setSubmitError("Add at least one payment entry.");
      return;
    }
    const paySum = payList.reduce((s, p) => s + p.amount_paise, 0);
    if (paySum !== totals.totalPaise) {
      setSubmitError(`Payment total (${formatINR(paySum)}) must equal bill total (${formatINR(totals.totalPaise)}).`);
      return;
    }
    const hasCash = payList.some((p) => p.mode === "cash");
    const cashSum = payList.filter((p) => p.mode === "cash").reduce((s, p) => s + p.amount_paise, 0);
    let cashReceivedPaise = null;
    if (hasCash) {
      cashReceivedPaise = rupeesToPaise(cashReceived);
      if (!cashReceivedPaise || cashReceivedPaise < cashSum) {
        setSubmitError("Cash received must be at least the cash portion.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/sales", {
        method: "POST",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          customer_name: customerName.trim() || null,
          customer_phone: customerPhone.trim() || null,
          discount_type: discountType,
          discount_value: discountType === "none" ? 0 : Number(discountValue || 0),
          gst_enabled: gstEnabled,
          gst_rate_bps: gstEnabled ? gstRateBps : 0,
          gst_inclusive: gstInclusive,
          payments: payList,
          cash_received_paise: cashReceivedPaise,
          items: items.map((it) => ({
            category_id: it.category_id,
            material_id: it.material_id,
            option_ids: it.option_ids,
            quantity: it.quantity,
            unit: it.unit,
            rate_paise: it.rate_paise,
            amount_paise: it.amount_paise,
            deduct_stock: it.deduct_stock,
          })),
        }),
      });
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      navigate(`/bills/${res.sale.id}`, { state: { warnings: res.warnings || [] } });
    } catch (err) {
      setSubmitError(err.message || "Could not save bill. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  const currentStock =
    activeCategory && activeMaterial
      ? stockByPair[`${activeCategory.id}:${activeMaterial.id}`]
      : null;

  if (catalogLoading) {
    return <div className="p-8 text-center text-ink/70">Loading billing catalog...</div>;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.newSale}
        subtitle="Choose the material, confirm the amount, and generate the bill."
      >
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setItems([]);
              setCustomerName("");
              setCustomerPhone("");
              setDiscountType("none");
              setDiscountValue("");
              setIdempotencyKey(newIdempotencyKey());
              localStorage.removeItem(DRAFT_STORAGE_KEY);
            }}
            className="rounded-xl border border-[#D8CEC4] px-4 py-2.5 min-h-[44px] text-sm font-semibold text-danger hover:bg-red-50"
          >
            Clear draft
          </button>
        )}
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Customer + Item Form */}
        <div className="lg:col-span-7 space-y-5">
          {/* Customer Card */}
          <section className="bg-white rounded-2xl border border-[#E8DFD5] p-4 md:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cream text-primary">
                <UserRound className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold">Customer (optional)</h2>
                <p className="text-xs text-ink/50">
                  Add a phone number to find repeat customers automatically.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-phone" className="block text-xs font-semibold text-ink/70 mb-1">
                  {t.phone}
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ""))}
                  placeholder="9876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] focus:ring-2 focus:ring-primary focus:outline-none"
                />
                {phoneError && <p className="text-xs text-danger mt-1">{phoneError}</p>}
              </div>
              <div>
                <label htmlFor="cust-name" className="block text-xs font-semibold text-ink/70 mb-1">
                  {t.customerName}
                </label>
                <input
                  id="cust-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.walkIn}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>
            </div>
            {matchedCustomer && (
              <div className="text-xs bg-emerald-50 text-success px-3 py-2 rounded-xl border border-emerald-200">
                Existing customer: <strong>{matchedCustomer.name}</strong>
                {lastOrderCount !== null && ` • ${lastOrderCount} previous bill(s)`}
              </div>
            )}
          </section>

          {/* Item Builder Card */}
          <form
            onSubmit={handleConfirmItem}
            className="bg-white rounded-2xl border border-[#E8DFD5] p-4 md:p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-lg">
                {editingIndex !== null ? "Edit item" : t.addItem}
              </h2>
              {currentStock && (
                <span
                  className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                    currentStock.is_low_stock
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-50 text-success"
                  }`}
                >
                  Stock: {currentStock.quantity} {currentStock.unit} ({t.approximate})
                </span>
              )}
            </div>

            {/* Category Tabs */}
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setEditingIndex(null);
                    setSelectedCategoryId(cat.id);
                  }}
                  className={`px-4 py-2.5 rounded-xl min-h-[48px] font-semibold text-sm transition-colors ${
                    selectedCategoryId === cat.id
                      ? "bg-primary text-white shadow-sm"
                      : "bg-[#F3ECE4] text-ink hover:bg-[#E7DDD2]"
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Material Chips */}
            <div>
              <div className="text-xs font-semibold text-ink/70 mb-2">{t.material}</div>
              <div className="flex flex-wrap gap-2">
                {categoryMaterials.map((mat) => (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => handleSelectMaterial(mat)}
                    className={`px-3.5 py-2 rounded-xl min-h-[48px] text-sm font-medium border transition-colors ${
                      selectedMaterialId === mat.id
                        ? "bg-primary text-white border-primary"
                        : "bg-white text-ink border-[#D8CEC4] hover:border-primary"
                    }`}
                  >
                    {mat.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Usage Option Chips */}
            {categoryOptions.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-ink/70 mb-2">{t.usageOption}</div>
                <div className="flex flex-wrap gap-2">
                  {categoryOptions.map((opt) => {
                    const active = selectedOptionIds.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleOption(opt.id)}
                        className={`px-3.5 py-2 rounded-xl min-h-[44px] text-sm font-medium border transition-colors ${
                          active
                            ? "bg-accent/20 text-primary border-accent font-semibold"
                            : "bg-white text-ink/80 border-[#D8CEC4] hover:border-accent"
                        }`}
                      >
                        {opt.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity / Fabric Length + Unit + Rate */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="item-qty" className="block text-xs font-semibold text-ink/70 mb-1">
                  {activeCategory?.kind === "fabric" ? t.length : t.quantity}
                </label>
                <input
                  id="item-qty"
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] tabular-nums focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="item-unit" className="block text-xs font-semibold text-ink/70 mb-1">
                  {t.unit}
                </label>
                <select
                  id="item-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] bg-white focus:ring-2 focus:ring-primary focus:outline-none"
                >
                  {activeCategory?.kind === "fabric" ? (
                    <>
                      <option value="metre">Metre (m)</option>
                      <option value="cm">Centimetre (cm)</option>
                      <option value="piece">Piece</option>
                    </>
                  ) : (
                    <>
                      <option value="piece">Piece</option>
                      <option value="metre">Metre (m)</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="item-rate" className="block text-xs font-semibold text-ink/70 mb-1">
                  {activeCategory?.kind === "fabric" ? "Rate / metre (₹)" : t.ratePerUnit}
                </label>
                <input
                  id="item-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={rateInput}
                  onChange={(e) => {
                    setRateInput(e.target.value);
                    setAmountEditedManually(false);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] tabular-nums focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>
            </div>

            {/* Estimated & Editable Selling Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end bg-[#FBF7F2] p-3.5 rounded-xl border border-[#E8DFD5]">
              <div>
                <div className="text-xs font-semibold text-ink/60">{t.estimated}</div>
                <div className="text-xl font-bold text-ink tabular-nums mt-0.5">
                  {formatINR(estimatedPaise)}
                </div>
              </div>
              <div>
                <label htmlFor="selling-amount" className="block text-xs font-semibold text-primary mb-1">
                  {t.sellingAmount}
                </label>
                <input
                  id="selling-amount"
                  ref={amountInputRef}
                  type="number"
                  step="0.01"
                  min="1"
                  inputMode="decimal"
                  value={sellingAmountInput}
                  onChange={(e) => {
                    setSellingAmountInput(e.target.value);
                    setAmountEditedManually(true);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-primary/50 focus:border-primary min-h-[48px] text-lg font-bold tabular-nums focus:outline-none bg-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={deductStock}
                  onChange={(e) => setDeductStock(e.target.checked)}
                  className="w-5 h-5 accent-primary rounded"
                />
                <span>{t.deductStock}</span>
              </label>

              <div className="flex gap-2">
                {editingIndex !== null && (
                  <button
                    type="button"
                    onClick={() => resetItemForm(activeCategory)}
                    className="px-4 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] font-medium"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 bg-primary hover:bg-primary-dark text-white font-semibold px-5 py-2.5 rounded-xl min-h-[48px] transition-colors"
                >
                  {editingIndex !== null ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                  {editingIndex !== null ? t.updateItem : t.confirmItem}
                </button>
              </div>
            </div>

            {itemError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-danger text-sm">
                {itemError}
              </div>
            )}
          </form>
        </div>

        {/* Right Column: Running Bill */}
        <aside className="lg:col-span-5 bg-white rounded-2xl border border-[#E8DFD5] p-4 md:p-5 space-y-4 lg:sticky lg:top-6">
          <div className="flex items-center justify-between border-b border-[#E8DFD5] pb-3">
            <h2 className="font-bold text-lg">{t.addedItems} ({items.length})</h2>
            <span className="text-xs text-ink/60">
              {customerName.trim() || t.walkIn}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="py-8 text-center text-sm text-ink/55">
              Tap a material, check the amount, and tap <strong>{t.confirmItem}</strong>.
            </div>
          ) : (
            <ul className="divide-y divide-[#EFE7DF] max-h-72 overflow-y-auto">
              {items.map((it, idx) => (
                <li key={idx} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">
                      {it.category_name} — {it.material_name}
                    </div>
                    <div className="text-xs text-ink/65">
                      {it.quantity} {it.unit}
                      {it.option_names ? ` • ${it.option_names}` : ""}
                      {it.amount_paise !== it.estimated_paise && (
                        <span className="ml-1.5 text-accent font-medium">
                          (Est: {formatINR(it.estimated_paise)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-bold tabular-nums text-sm mr-1">
                      {formatINR(it.amount_paise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEditItem(idx)}
                      className="p-2 rounded-lg hover:bg-[#F3ECE4] text-ink/70"
                      aria-label="Edit item"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      className="p-2 rounded-lg hover:bg-red-50 text-danger"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Discount & GST Controls */}
          <div className="border-t border-[#E8DFD5] pt-3 space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium w-20">{t.discount}</span>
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
                  inputMode="decimal"
                  aria-label="Discount value"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder={discountType === "percent" ? "5" : "100"}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#D8CEC4] min-h-[40px] tabular-nums"
                />
              )}
            </div>

            {totals.discountInvalid && (
              <div className="text-xs text-danger">Discount cannot exceed subtotal.</div>
            )}

            {/* Configurable GST Toggle */}
            <div className="flex items-center justify-between gap-2 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="w-4 h-4 accent-primary"
                />
                <span>{t.gst}</span>
              </label>
              {gstEnabled && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    aria-label="GST rate percent"
                    value={gstRatePercent}
                    onChange={(e) => setGstRatePercent(e.target.value)}
                    className="w-16 px-2 py-1 rounded-lg border border-[#D8CEC4] text-right tabular-nums text-xs"
                  />
                  <span className="text-xs text-ink/70">%</span>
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

          {/* Totals Summary */}
          <div className="border-t border-[#E8DFD5] pt-3 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-ink/70">{t.subtotal}</span>
              <span className="font-semibold tabular-nums">{formatINR(totals.subtotalPaise)}</span>
            </div>
            {totals.discountPaise > 0 && (
              <div className="flex justify-between text-success">
                <span>{t.discount}</span>
                <span className="font-semibold tabular-nums">− {formatINR(totals.discountPaise)}</span>
              </div>
            )}
            {gstEnabled && totals.gstPaise > 0 && (
              <div className="flex justify-between text-ink/80">
                <span>
                  {t.gst} ({gstRatePercent}% {gstInclusive ? "incl." : "excl."})
                </span>
                <span className="font-semibold tabular-nums">{formatINR(totals.gstPaise)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-[#E8DFD5]">
              <span className="font-bold text-base">{t.finalTotal}</span>
              <span className="text-3xl font-extrabold text-primary tabular-nums">
                {formatINR(totals.totalPaise)}
              </span>
            </div>
          </div>

          {/* Payments */}
          <div className="border-t border-[#E8DFD5] pt-3 space-y-2">
            <div className="text-sm font-semibold">Payments</div>
            {payments.map((p, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={p.mode}
                  onChange={(e) => setPayments((prev) => prev.map((x, i) => i === idx ? { ...x, mode: e.target.value } : x))}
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
                  onChange={(e) => setPayments((prev) => prev.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))}
                  className="flex-1 px-3 py-2 rounded-lg border border-[#D8CEC4] text-sm min-h-[40px] tabular-nums"
                />
                {payments.length > 1 && (
                  <button type="button" onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))} className="px-2 py-2 text-danger text-sm">Remove</button>
                )}
              </div>
            ))}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPayments((prev) => [...prev, { mode: "cash", amount: "" }])} className="text-sm text-primary font-medium">+ Add payment</button>
              <button type="button" onClick={() => { const remaining = totals.totalPaise - payments.reduce((s, p) => s + rupeesToPaise(p.amount), 0); if (remaining > 0) setPayments((prev) => [...prev, { mode: "cash", amount: (remaining/100).toFixed(2) }]); }} className="text-sm text-ink/60">Fill remaining</button>
            </div>
            {payments.some((p) => p.mode === "cash") && (
              <div>
                <label className="block text-xs font-semibold text-ink/70 mb-1">Cash received (₹)</label>
                <input type="number" step="0.01" min="0" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC4] min-h-[40px] tabular-nums" placeholder="0.00" />
                {(() => { const cashSum = payments.filter(p => p.mode === "cash").reduce((s,p) => s + rupeesToPaise(p.amount), 0); const recv = rupeesToPaise(cashReceived); const change = recv - cashSum; return recv >= cashSum && cashSum > 0 ? <div className="text-xs text-success mt-1">Change: {formatINR(change)}</div> : cashSum > 0 && recv > 0 && recv < cashSum ? <div className="text-xs text-danger mt-1">Received is less than cash portion</div> : null; })()}
              </div>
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
            disabled={submitting || items.length === 0 || Boolean(phoneError) || totals.discountInvalid}
            onClick={handleGenerateBill}
            className="w-full bg-primary hover:bg-primary-dark text-white font-bold text-lg py-3.5 rounded-xl min-h-[52px] transition-colors disabled:opacity-50"
          >
            {submitting ? "Saving..." : t.generateBill}
          </button>
        </aside>
      </div>
    </div>
  );
}
