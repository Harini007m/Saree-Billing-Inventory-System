import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Boxes, Plus, SlidersHorizontal } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { formatISTDateTime } from "../utils/money";

export default function StockPage() {
  const queryClient = useQueryClient();
  const [modalItem, setModalItem] = useState(null);
  const [mode, setMode] = useState("add");
  const [quantity, setQuantity] = useState("");
  const [threshold, setThreshold] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: invData, isLoading } = useQuery({
    queryKey: ["inventory"],
    queryFn: () => apiFetch("/inventory"),
  });

  const { data: movData } = useQuery({
    queryKey: ["inventory-movements"],
    queryFn: () => apiFetch("/inventory/movements"),
  });

  function openModal(item, adjustMode) {
    setModalItem(item);
    setMode(adjustMode);
    setQuantity(adjustMode === "correct" ? String(item.quantity) : "");
    setThreshold(String(item.low_stock_threshold));
    setNote("");
    setError("");
  }

  async function handleSave(e) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await apiFetch("/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          category_id: modalItem.category_id,
          material_id: modalItem.material_id,
          mode,
          quantity: Number(quantity),
          note,
          low_stock_threshold: threshold !== "" ? Number(threshold) : null,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      setModalItem(null);
    } catch (err) {
      setError(err.message || "Could not adjust stock.");
    } finally {
      setSaving(false);
    }
  }

  const rows = invData?.inventory || [];
  const movements = movData?.movements || [];
  const lowStockCount = rows.filter((row) => row.is_low_stock).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock (Approximate)"
        subtitle="Counts are approximate. Adjust them anytime after a shelf check."
      >
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm">
          <Boxes className="h-4 w-4 text-primary" />
          <span className="text-ink/60">Tracked</span>
          <strong className="tabular-nums">{rows.length}</strong>
        </div>
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
            lowStockCount > 0
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-success"
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          <span>{lowStockCount > 0 ? "Low stock" : "Stock healthy"}</span>
          {lowStockCount > 0 && <strong className="tabular-nums">{lowStockCount}</strong>}
        </div>
      </PageHeader>

      <div className="bg-white rounded-2xl border border-[#E8DFD5] overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-ink/60">Loading inventory...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink/60">
            No tracked stock items yet. Add materials in Settings to start tracking.
          </div>
        ) : (
          <div className="divide-y divide-[#EFE7DF]">
            {rows.map((r) => (
              <div
                key={r.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold flex items-center gap-2">
                    <span>
                      {r.category_name} — {r.material_name}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F3ECE4] text-ink/70 font-medium">
                      Approximate
                    </span>
                    {r.is_low_stock && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        Low stock
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink/60 mt-0.5">
                    Warn below {r.low_stock_threshold} {r.unit}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <div
                    className={`text-xl font-bold tabular-nums ${
                      r.quantity <= 0
                        ? "text-danger"
                        : r.is_low_stock
                        ? "text-amber-700"
                        : "text-success"
                    }`}
                  >
                    {r.quantity} <span className="text-sm font-medium">{r.unit}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModal(r, "add")}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-primary text-white text-sm font-semibold min-h-[44px] hover:bg-primary-dark"
                  >
                    <Plus className="w-4 h-4" />
                    Add stock
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal(r, "correct")}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#D8CEC4] text-sm font-medium min-h-[44px] hover:bg-cream"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    Correct
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Movement History */}
      <div className="bg-white rounded-2xl border border-[#E8DFD5] p-5 space-y-3">
        <h2 className="font-bold text-lg">Recent Stock Movements</h2>
        {movements.length === 0 ? (
          <div className="text-sm text-ink/60">No stock movements recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-[#E8DFD5] text-ink/65 text-xs">
                  <th className="py-2">When</th>
                  <th className="py-2">Item</th>
                  <th className="py-2">Reason</th>
                  <th className="py-2 text-right">Change</th>
                  <th className="py-2 text-right">Balance</th>
                  <th className="py-2 pl-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8DF]">
                {movements.slice(0, 30).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 text-xs text-ink/65 whitespace-nowrap">
                      {formatISTDateTime(m.created_at)}
                    </td>
                    <td className="py-2 font-medium">
                      {m.category_name} — {m.material_name}
                    </td>
                    <td className="py-2 capitalize">{m.reason}</td>
                    <td
                      className={`py-2 text-right font-semibold tabular-nums ${
                        m.delta >= 0 ? "text-success" : "text-danger"
                      }`}
                    >
                      {m.delta >= 0 ? `+${m.delta}` : m.delta} {m.unit}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {m.balance_after} {m.unit}
                    </td>
                    <td className="py-2 pl-4 text-xs text-ink/75">{m.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalItem && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-primary">
              {mode === "add" ? "Add stock" : "Correct stock count"} — {modalItem.category_name}{" "}
              ({modalItem.material_name})
            </h3>
            <div>
              <label className="block text-sm font-medium mb-1">
                {mode === "add"
                  ? `Quantity to add (${modalItem.unit})`
                  : `Actual shelf count (${modalItem.unit})`}
              </label>
              <input
                type="number"
                step="0.01"
                min={mode === "add" ? "0.01" : "0"}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Low-stock warning threshold ({modalItem.unit})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Note (required)</label>
              <input
                type="text"
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., New weaver shipment / Monthly count"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px]"
              />
            </div>
            {error && <div className="text-sm text-danger">{error}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalItem(null)}
                className="px-4 py-2.5 rounded-xl border border-[#D8CEC4]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-primary text-white font-semibold disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
