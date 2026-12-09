import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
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

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-primary">Bills</h1>

      <div className="bg-white rounded-2xl border border-[#E8DFD5] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-ink/45" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search bill no, customer name, or phone..."
            className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px]"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px] bg-white"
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
            className="w-full px-2.5 py-2 rounded-xl border border-[#D8CEC4] min-h-[44px] text-sm"
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#D8CEC4] min-h-[44px] text-sm"
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8DFD5] overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-ink/60">Loading bills...</div>
        ) : sales.length === 0 ? (
          <div className="p-8 text-center text-ink/60">No matching bills found.</div>
        ) : (
          <div className="divide-y divide-[#EFE7DF]">
            {sales.map((s) => (
              <Link
                key={s.id}
                to={`/bills/${s.id}`}
                className="flex items-center justify-between p-4 hover:bg-[#FBF7F2] transition-colors"
              >
                <div>
                  <div className="font-bold text-primary flex items-center gap-2">
                    <span className="tabular-nums">{s.bill_no}</span>
                    {s.status === "void" && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-100 text-danger font-semibold">
                        VOID
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-ink/75">
                    {s.customer_name}
                    {s.customer_phone ? ` • ${s.customer_phone}` : ""}
                  </div>
                  <div className="text-xs text-ink/55">{formatISTDateTime(s.created_at)}</div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold tabular-nums">{formatINR(s.total_paise)}</div>
                  {s.discount_paise > 0 && (
                    <div className="text-xs text-success tabular-nums">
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
