import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, IndianRupee } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { formatINR } from "../utils/money";

function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export default function DayClosePage() {
  const [dateStr, setDateStr] = useState(todayIST);
  const [countedCashInput, setCountedCashInput] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["day-close", dateStr],
    queryFn: () => apiFetch(`/reports/day-close?date=${dateStr}`),
  });

  const expectedCashPaise = data?.totals?.cash_expected_paise || 0;
  const countedCashPaise = Math.round(Number(countedCashInput || 0) * 100);
  const diffPaise = countedCashPaise - expectedCashPaise;

  const byMode = data?.totals?.by_mode || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Day Close (Owner)"
        subtitle="Review today's sales, payments, and cash count helper."
      >
        <div className="flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-ink/60" />
          <input
            type="date"
            value={dateStr}
            onChange={(e) => setDateStr(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px] focus:border-primary focus:outline-none"
          />
        </div>
      </PageHeader>

      {isLoading ? (
        <div className="p-8 text-center">Loading day close...</div>
      ) : error ? (
        <div className="p-8 text-center text-danger">{error.message || "Failed to load day close"}</div>
      ) : !data ? (
        <div className="p-8 text-center text-ink/60">No data.</div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-line bg-white p-4">
              <div className="text-xs font-semibold text-ink/55">Bills (Saved)</div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums">{data.bill_count || 0}</div>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <div className="text-xs font-semibold text-ink/55">Total Sales</div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums text-primary">{formatINR(data.totals?.total_sales_paise || 0)}</div>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <div className="text-xs font-semibold text-ink/55">Expected Cash</div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums">{formatINR(expectedCashPaise)}</div>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <div className="text-xs font-semibold text-ink/55">Voided</div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums text-danger">{data.void_count || 0} ({formatINR(data.voided_amount_paise || 0)})</div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-3">
            <h2 className="font-bold text-lg">Payments by mode</h2>
            {byMode.length === 0 ? (
              <div className="text-sm text-ink/55">No payments recorded for this day.</div>
            ) : (
              <div className="divide-y divide-[#EFE7DF]">
                {byMode.map((m) => (
                  <div key={m.mode} className="py-2 flex justify-between text-sm">
                    <span className="capitalize font-medium">{m.mode}</span>
                    <span className="tabular-nums font-semibold">{formatINR(m.amount_paise)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-2">
            <h2 className="font-bold text-lg">Returns &amp; exchanges today</h2>
            <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <div>
                Exchanges: <strong>{data.exchange_count || 0}</strong>
              </div>
              <div>
                Return credit:{" "}
                <strong className="text-success">
                  {formatINR(data.return_credit_paise || 0)}
                </strong>
              </div>
            </div>
            <p className="text-xs text-ink/55">
              Original bills remain in sales; returned value is disclosed separately in reports.
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-3">
            <h2 className="font-bold text-lg">Cash count helper (not saved)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink/70 mb-1">Counted cash (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={countedCashInput}
                  onChange={(e) => setCountedCashInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[48px] tabular-nums focus:ring-2 focus:ring-primary focus:outline-none"
                  placeholder="0.00"
                />
              </div>
              <div>
                <div className="text-xs font-semibold text-ink/70 mb-1">Expected cash</div>
                <div className="px-3.5 py-2.5 rounded-xl border border-[#E8DFD5] bg-[#FBF7F2] min-h-[48px] flex items-center tabular-nums font-semibold">
                  {formatINR(expectedCashPaise)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-ink/70 mb-1">Difference</div>
                <div className={`px-3.5 py-2.5 rounded-xl border min-h-[48px] flex items-center tabular-nums font-semibold ${diffPaise === 0 ? "border-emerald-200 bg-emerald-50 text-success" : diffPaise > 0 ? "border-blue-200 bg-blue-50 text-blue-800" : "border-red-200 bg-red-50 text-danger"}`}>
                  {countedCashInput === "" ? "—" : formatINR(diffPaise)}
                </div>
              </div>
            </div>
            <div className="text-xs text-ink/55">Tip: enter the cash you counted in drawer; difference is counted minus expected.</div>
          </div>
        </div>
      )}
    </div>
  );
}