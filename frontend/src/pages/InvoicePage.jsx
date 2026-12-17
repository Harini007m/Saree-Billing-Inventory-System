import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Ban, PlusCircle, Printer, RefreshCcw } from "lucide-react";
import { SHOP } from "../config/shop";
import { apiFetch } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { formatINR, formatISTDateTime } from "../utils/money";

export default function InvoicePage() {
  const { id } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";

  const [printMode, setPrintMode] = useState("a4"); // "a4" | "thermal"
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState("");
  const [voiding, setVoiding] = useState(false);

  const warnings = location.state?.warnings || [];

  const { data, isLoading, error } = useQuery({
    queryKey: ["sale", id],
    queryFn: () => apiFetch(`/sales/${id}`),
  });

  const { data: exchangeData } = useQuery({
    queryKey: ["sale-exchanges", id],
    queryFn: () => apiFetch(`/sales/${id}/exchanges`),
    enabled: isOwner,
  });
  const exchanges = exchangeData?.exchanges || [];

  async function handleVoid(e) {
    e.preventDefault();
    setVoidError("");
    setVoiding(true);
    try {
      await apiFetch(`/sales/${id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: voidReason }),
      });
      await queryClient.invalidateQueries({ queryKey: ["sale", id] });
      await queryClient.invalidateQueries({ queryKey: ["sales"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
      setShowVoidModal(false);
    } catch (err) {
      setVoidError(err.message || "Could not void bill.");
    } finally {
      setVoiding(false);
    }
  }

  if (isLoading) return <div className="p-8 text-center">Loading invoice...</div>;
  if (error) return <div className="p-8 text-center text-danger">{error.message}</div>;

  const sale = data.sale;
  const shop = data.shop;
  const shopName = shop?.shop_name || SHOP.name;
  const monogram = shopName.trim().charAt(0).toUpperCase() || SHOP.monogram;

  return (
    <div className="space-y-4">
      {/* Action Bar (hidden when printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/bills"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CEC4] bg-white px-3.5 py-2.5 text-sm font-medium min-h-[44px] hover:bg-cream"
          >
            <ArrowLeft className="w-4 h-4" />
            Bills
          </Link>
          <div className="inline-flex rounded-xl border border-[#D8CEC4] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setPrintMode("a4")}
              className={`px-3.5 py-2 text-sm font-medium min-h-[44px] ${
                printMode === "a4" ? "bg-primary text-white" : "text-ink"
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => setPrintMode("thermal")}
              className={`px-3.5 py-2 text-sm font-medium min-h-[44px] ${
                printMode === "thermal" ? "bg-primary text-white" : "text-ink"
              }`}
            >
              80 mm Roll
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary-dark text-white font-semibold px-4 py-2.5 rounded-xl min-h-[44px]"
          >
            <Printer className="w-4 h-4" />
            Print / PDF
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isOwner && sale.status === "saved" && (
            <Link
              to={`/bills/${id}/exchange`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-primary text-primary hover:bg-blue-50 font-medium min-h-[44px]"
            >
              <RefreshCcw className="w-4 h-4" />
              Exchange / Return
            </Link>
          )}
          {isOwner && sale.status === "saved" && (
            <button
              type="button"
              onClick={() => setShowVoidModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-danger text-danger hover:bg-red-50 font-medium min-h-[44px]"
            >
              <Ban className="w-4 h-4" />
              Void Bill
            </button>
          )}
          <Link
            to="/"
            className="inline-flex items-center gap-2 bg-accent text-white font-semibold px-4 py-2.5 rounded-xl min-h-[44px]"
          >
            <PlusCircle className="w-4 h-4" />
            New Sale
          </Link>
        </div>
      </div>

      {/* Stock warnings from creation */}
      {warnings.length > 0 && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-2 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Partial returns / exchanges linked to this bill */}
      {exchanges.length > 0 && (
        <div className="no-print bg-white border border-[#E8DFD5] rounded-xl p-4 space-y-3">
          <h2 className="font-bold text-lg">Returned / exchanged items</h2>
          {exchanges.map((ex) => (
            <div key={ex.id} className="border border-[#EFE7DF] rounded-xl p-3 space-y-1.5">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="font-semibold text-primary">{ex.exchange_no}</span>
                <span className="text-ink/70">
                  Credit: <strong className="text-success">{formatINR(ex.return_credit_paise)}</strong>
                  {" • "}New bill:{" "}
                  <Link to={`/bills/${ex.new_sale_id}`} className="underline">
                    #{ex.new_sale_id}
                  </Link>
                </span>
              </div>
              {ex.items.map((item) => (
                <div key={item.id} className="flex justify-between text-xs text-ink/75 pl-2">
                  <span>
                    {item.category_name} — {item.material_name} ({item.quantity} {item.unit})
                    {item.option_names ? ` • ${item.option_names}` : ""}
                  </span>
                  <span className="tabular-nums">{formatINR(item.credit_paise)}</span>
                </div>
              ))}
              {ex.reason && <div className="text-xs text-ink/55 italic">{ex.reason}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Printable Invoice Card */}
      <div
        className={`bg-white border border-[#E8DFD5] rounded-2xl p-6 shadow-sm mx-auto ${
          printMode === "thermal" ? "invoice-thermal max-w-[340px] text-xs" : "invoice-a4 max-w-3xl"
        }`}
      >
        {sale.status === "void" && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-danger text-danger text-center font-bold">
            VOIDED BILL — {sale.void_reason}
          </div>
        )}

        <div className="text-center border-b border-[#E8DFD5] pb-4 mb-4">
          <div
            className={`mx-auto mb-2 flex items-center justify-center rounded-full bg-primary font-display font-bold text-white ring-2 ring-accent/40 ${
              printMode === "thermal" ? "h-8 w-8 text-sm" : "h-11 w-11 text-xl"
            }`}
            aria-hidden="true"
          >
            {monogram}
          </div>
          <h1 className={`font-display font-bold text-primary ${printMode === "thermal" ? "text-base" : "text-2xl"}`}>
            {shopName}
          </h1>
          {shop?.address && <p className="text-ink/75 mt-0.5">{shop.address}</p>}
          <p className="text-ink/75">
            {shop?.phone && `Ph: ${shop.phone}`}
            {shop?.gstin && ` • GSTIN: ${shop.gstin}`}
          </p>
        </div>

        <div className="flex flex-wrap justify-between gap-2 text-sm mb-4">
          <div>
            <div>
              <span className="text-ink/60">Bill No:</span>{" "}
              <strong className="tabular-nums">{sale.bill_no}</strong>
            </div>
            <div>
              <span className="text-ink/60">Date:</span> {formatISTDateTime(sale.created_at)}
            </div>
          </div>
          <div className="text-right">
            <div>
              <span className="text-ink/60">Customer:</span>{" "}
              <strong>{sale.customer_name}</strong>
            </div>
            {sale.customer_phone && (
              <div className="tabular-nums text-ink/75">{sale.customer_phone}</div>
            )}
          </div>
        </div>

        <table className="w-full text-left border-collapse mb-4">
          <thead>
            <tr className="border-y border-[#D8CEC4] text-ink/70 text-xs">
              <th className="py-2">Item</th>
              <th className="py-2 text-right">Qty / Len</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0E8DF]">
            {sale.items.map((it) => (
              <tr key={it.id}>
                <td className="py-2 pr-2">
                  <div className="font-medium">
                    {it.category_name} — {it.material_name}
                  </div>
                  {it.option_names && (
                    <div className="text-xs text-ink/60">{it.option_names}</div>
                  )}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {it.quantity} {it.unit}
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  {formatINR(it.amount_paise)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-t border-[#D8CEC4] pt-3 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium">{formatINR(sale.subtotal_paise)}</span>
          </div>
          {sale.discount_paise > 0 && (
            <div className="flex justify-between text-success">
              <span>
                Discount ({sale.discount_type === "percent" ? `${sale.discount_value}%` : "Flat"})
              </span>
              <span className="tabular-nums">− {formatINR(sale.discount_paise)}</span>
            </div>
          )}
          {sale.gst_enabled && sale.gst_paise > 0 && (
            <div className="flex justify-between text-ink/80">
              <span>
                GST ({(sale.gst_rate_bps / 100).toFixed(1)}%{" "}
                {sale.gst_inclusive ? "incl." : "excl."})
              </span>
              <span className="tabular-nums">{formatINR(sale.gst_paise)}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-2 border-t border-[#D8CEC4] text-lg font-bold">
            <span>Grand Total</span>
            <span className="text-primary tabular-nums">{formatINR(sale.total_paise)}</span>
          </div>
          {sale.exchange_credit_paise > 0 && (
            <>
              <div className="flex justify-between text-success">
                <span>Less: exchange credit (returned items)</span>
                <span className="tabular-nums">− {formatINR(sale.exchange_credit_paise)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Payable at counter</span>
                <span className="tabular-nums">
                  {formatINR(sale.total_paise - sale.exchange_credit_paise)}
                </span>
              </div>
            </>
          )}
          {Array.isArray(sale.payments) && sale.payments.length > 0 && (
            <div className="pt-2 text-sm">
              <div className="font-semibold mb-1">Payments</div>
              {sale.payments.map((p, idx) => (
                <div key={idx} className="flex justify-between text-ink/80">
                  <span className="capitalize">{p.mode}</span>
                  <span className="tabular-nums">{formatINR(p.amount_paise)}</span>
                </div>
              ))}
              {sale.cash_received_paise != null && (
                <>
                  <div className="flex justify-between text-ink/80"><span>Cash received</span><span className="tabular-nums">{formatINR(sale.cash_received_paise)}</span></div>
                  <div className="flex justify-between text-ink/80"><span>Change</span><span className="tabular-nums">{formatINR(sale.change_paise || 0)}</span></div>
                </>
              )}
            </div>
          )}
        </div>

        <p className="text-center text-ink/65 text-xs mt-6 pt-3 border-t border-dashed border-[#D8CEC4]">
          {shop?.invoice_footer || `Thank you for shopping with ${SHOP.name}!`}
        </p>
      </div>

      {/* Void Confirmation Modal */}
      {showVoidModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleVoid}
            className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-danger">Void Bill {sale.bill_no}</h3>
            <p className="text-sm text-ink/75">
              Voiding removes this bill from sales reports and reverses any deducted stock.
            </p>
            <textarea
              required
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Enter reason for voiding..."
              className="w-full p-3 rounded-xl border border-[#D8CEC4] focus:outline-none focus:ring-2 focus:ring-danger"
            />
            {voidError && <div className="text-xs text-danger">{voidError}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowVoidModal(false)}
                className="px-4 py-2 rounded-xl border border-[#D8CEC4]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={voiding}
                className="px-4 py-2 rounded-xl bg-danger text-white font-semibold disabled:opacity-60"
              >
                {voiding ? "Voiding..." : "Confirm Void"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
