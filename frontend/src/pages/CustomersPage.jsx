import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, User, UsersRound } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { formatINR, formatISTDateTime } from "../utils/money";

export default function CustomersPage() {
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  const { data: listData, isLoading } = useQuery({
    queryKey: ["customers", q],
    queryFn: () => apiFetch(`/customers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ["customer-sales", selectedId],
    queryFn: () => apiFetch(`/customers/${selectedId}/sales`),
    enabled: Boolean(selectedId),
  });

  const customers = listData?.customers || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers"
        subtitle="Find a customer and see their full purchase history."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8DFD5] p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-ink/45" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name or 10-digit phone..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          {!isLoading && customers.length > 0 && (
            <div className="px-1 text-xs font-medium text-ink/50">
              {customers.length} customer{customers.length === 1 ? "" : "s"}
            </div>
          )}

          {isLoading ? (
            <div className="py-6 text-center text-sm text-ink/60">Loading customers...</div>
          ) : customers.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-cream text-primary">
                <UsersRound className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold text-ink">No customers found.</div>
              <p className="max-w-[16rem] text-xs text-ink/55">
                Customers are saved automatically when you add a 10-digit phone number to a bill.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFE7DF] max-h-[500px] overflow-y-auto">
              {customers.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left p-3 rounded-xl flex items-center gap-3 transition-colors ${
                      selectedId === c.id ? "bg-primary text-white" : "hover:bg-[#FBF7F2]"
                    }`}
                  >
                    <User className="w-5 h-5 shrink-0" />
                    <div>
                      <div className="font-semibold">{c.name}</div>
                      <div
                        className={`text-xs tabular-nums ${
                          selectedId === c.id ? "text-white/80" : "text-ink/65"
                        }`}
                      >
                        {c.phone || "No phone"}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8DFD5] p-5">
          {!selectedId ? (
            <div className="flex flex-col items-center gap-3 py-14 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cream text-primary">
                <User className="h-7 w-7" />
              </div>
              <div>
                <div className="font-semibold text-ink">Select a customer</div>
                <p className="mt-1 text-sm text-ink/55">
                  Choose a name on the left to see every bill they have shopped with.
                </p>
              </div>
            </div>
          ) : detailLoading ? (
            <div className="py-12 text-center text-ink/55">Loading history...</div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-[#E8DFD5] pb-3">
                <h2 className="text-xl font-bold">{detailData.customer.name}</h2>
                <p className="text-sm text-ink/70 tabular-nums">{detailData.customer.phone}</p>
              </div>
              {detailData.sales.length === 0 ? (
                <div className="text-sm text-ink/60">No bills recorded yet.</div>
              ) : (
                <div className="divide-y divide-[#EFE7DF]">
                  {detailData.sales.map((s) => (
                    <Link
                      key={s.id}
                      to={`/bills/${s.id}`}
                      className="py-3 flex items-center justify-between hover:bg-[#FBF7F2] px-2 rounded-lg"
                    >
                      <div>
                        <div className="font-semibold text-primary tabular-nums">
                          {s.bill_no}{" "}
                          {s.status === "void" && (
                            <span className="text-xs text-danger ml-1">(VOID)</span>
                          )}
                        </div>
                        <div className="text-xs text-ink/60">{formatISTDateTime(s.created_at)}</div>
                      </div>
                      <div className="font-bold tabular-nums">{formatINR(s.total_paise)}</div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
