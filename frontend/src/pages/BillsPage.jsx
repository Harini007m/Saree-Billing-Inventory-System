import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ReceiptText, Search } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { formatINR, formatISTDateTime } from "../utils/money";

export default function BillsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (status) params.set("status", status);
  if (fromDate) params.set("from", fromDate);
  if (toDate) params.set("to", toDate);

  const { data, isLoading } = useQuery({
    queryKey: ["sales", q, status, fromDate, toDate],
    queryFn: () => apiFetch(`/sales?${params.toString()}`),
  });

  const sales = data?.sales || [];
  const shownTotal = sales.reduce((sum, sale) => sum + sale.total_paise, 0);
  const hasFilters = Boolean(q.trim() || status || fromDate || toDate);

  function clearFilters() {
    setQ("");
    setStatus("");
    setFromDate("");
    setToDate("");
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Bills" subtitle="Search, review and reprint customer bills.">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white hover:bg-primary-dark"
        >
          New sale
        </Link>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-ink/45" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search bill no, customer name, or phone..."
            className="w-full rounded-xl border border-[#D8CEC4] py-2.5 pl-10 pr-3 min-h-[44px] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-[#D8CEC4] bg-white px-3 py-2.5 min-h-[44px] focus:border-primary focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="saved">Saved</option>
          <option value="void">Voided</option>
        </select>
        <div className="flex gap-2">
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEC4] px-2.5 py-2 min-h-[44px] text-sm focus:border-primary focus:outline-none"
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEC4] px-2.5 py-2 min-h-[44px] text-sm focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {!isLoading && sales.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
          <span className="text-ink/60">
            Showing <strong className="text-ink">{sales.length}</strong> bill
            {sales.length === 1 ? "" : "s"}
            {hasFilters ? " matching your filters" : ""}
          </span>
          <div className="flex items-center gap-3">
            <span className="text-ink/60">
              Total: <strong className="tabular-nums text-ink">{formatINR(shownTotal)}</strong>
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-primary hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        {isLoading ? (
          <div className="p-8 text-center text-ink/60">Loading bills...</div>
        ) : sales.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cream text-primary">
              <ReceiptText className="h-6 w-6" />
            </div>
            <div>
              <div className="font-semibold text-ink">
                {hasFilters ? "No bills match these filters." : "No bills yet."}
              </div>
              <p className="mt-1 text-sm text-ink/55">
                {hasFilters
                  ? "Try a different date range, status or search term."
                  : "Generate the first bill from the New Sale screen."}
              </p>
            </div>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-xl border border-[#D8CEC4] px-4 py-2.5 text-sm font-semibold text-primary hover:bg-cream"
              >
                Clear filters
              </button>
            ) : (
              <Link
                to="/"
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark"
              >
                Start a new sale
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#EFE7DF]">
            {sales.map((s) => (
              <Link
                key={s.id}
                to={`/bills/${s.id}`}
                className="flex items-center justify-between gap-3 p-4 transition-colors hover:bg-[#FBF7F2]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-bold text-primary">
                    <span className="tabular-nums">{s.bill_no}</span>
                    {s.status === "void" && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-danger">
                        VOID
                      </span>
                    )}
                  </div>
                  <div className="truncate text-sm text-ink/75">
                    {s.customer_name}
                    {s.customer_phone ? ` • ${s.customer_phone}` : ""}
                  </div>
                  <div className="text-xs text-ink/55">{formatISTDateTime(s.created_at)}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-lg font-bold tabular-nums">{formatINR(s.total_paise)}</div>
                  {s.discount_paise > 0 && (
                    <div className="text-xs tabular-nums text-success">
                      Saved {formatINR(s.discount_paise)}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
