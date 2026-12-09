import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { formatINR } from "../utils/money";

function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export default function ReportsPage() {
  const [tab, setTab] = useState("daily"); // "daily" | "monthly" | "inventory"
  const [dateStr, setDateStr] = useState(todayIST);
  const [monthStr, setMonthStr] = useState(() => todayIST().slice(0, 7));

  const { data: salesReport, isLoading } = useQuery({
    queryKey: ["report", tab, dateStr, monthStr],
    queryFn: () =>
      tab === "daily"
        ? apiFetch(`/reports/daily?date=${dateStr}`)
        : apiFetch(`/reports/monthly?month=${monthStr}`),
    enabled: tab !== "inventory",
  });

  const { data: invReport, isLoading: invLoading } = useQuery({
    queryKey: ["report-inventory"],
    queryFn: () => apiFetch("/reports/inventory"),
    enabled: tab === "inventory",
  });

  const maxCatAmount = Math.max(
    1,
    ...(salesReport?.by_category || []).map((c) => c.amount_paise)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-primary">Reports</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#D8CEC4] bg-white overflow-hidden">
            {[
              { key: "daily", label: "Daily" },
              { key: "monthly", label: "Monthly" },
              { key: "inventory", label: "Inventory & Low Stock" },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-4 py-2 text-sm font-semibold min-h-[44px] ${
                  tab === t.key ? "bg-primary text-white" : "text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === "daily" && (
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px]"
            />
          )}
          {tab === "monthly" && (
            <input
              type="month"
              value={monthStr}
              onChange={(e) => setMonthStr(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px]"
            />
          )}
        </div>
      </div>

      {tab === "inventory" ? (
        invLoading ? (
          <div className="p-8 text-center">Loading inventory report...</div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5]">
                <div className="text-xs font-semibold text-ink/60">Tracked Categories/Materials</div>
                <div className="text-3xl font-bold tabular-nums mt-1">{invReport.total_items}</div>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5]">
                <div className="text-xs font-semibold text-ink/60">Low-Stock Items</div>
                <div className="text-3xl font-bold text-amber-700 tabular-nums mt-1">
                  {invReport.low_stock_count}
                </div>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5]">
                <div className="text-xs font-semibold text-ink/60">Out-of-Stock Items</div>
                <div className="text-3xl font-bold text-danger tabular-nums mt-1">
                  {invReport.out_of_stock_count}
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-3">
              <h2 className="font-bold text-lg">Low-Stock Warnings</h2>
              {invReport.low_stock_items.length === 0 ? (
                <div className="text-sm text-success">All tracked stock levels are healthy.</div>
              ) : (
                <div className="divide-y divide-[#EFE7DF]">
                  {invReport.low_stock_items.map((item) => (
                    <div
                      key={item.inventory_id}
                      className="py-2.5 flex justify-between items-center"
                    >
                      <span className="font-medium">
                        {item.category_name} — {item.material_name}
                      </span>
                      <span className="font-bold text-danger tabular-nums">
                        {item.quantity} {item.unit} (min {item.low_stock_threshold})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      ) : isLoading ? (
        <div className="p-8 text-center">Loading sales report...</div>
      ) : (
        <div className="space-y-5">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-[#E8DFD5]">
              <div className="text-xs font-semibold text-ink/60">Total Revenue</div>
              <div className="text-2xl font-extrabold text-primary tabular-nums mt-1">
                {formatINR(salesReport.total_revenue_paise)}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E8DFD5]">
              <div className="text-xs font-semibold text-ink/60">Number of Bills</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{salesReport.bill_count}</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E8DFD5]">
              <div className="text-xs font-semibold text-ink/60">Average Bill</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                {formatINR(salesReport.average_bill_paise)}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E8DFD5]">
              <div className="text-xs font-semibold text-ink/60">Discounts Given</div>
              <div className="text-2xl font-bold text-success tabular-nums mt-1">
                {formatINR(salesReport.discount_summary.total_discount_paise)}
              </div>
              <div className="text-xs text-ink/55">
                on {salesReport.discount_summary.discounted_bill_count} bill(s)
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E8DFD5]">
              <div className="text-xs font-semibold text-ink/60">GST Collected</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                {formatINR(salesReport.gst_summary.total_gst_paise)}
              </div>
              <div className="text-xs text-ink/55">
                Taxable: {formatINR(salesReport.gst_summary.taxable_paise)}
              </div>
            </div>
          </div>

          {/* Category Breakdown Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-3">
              <h2 className="font-bold text-lg">By Category</h2>
              {salesReport.by_category.length === 0 ? (
                <div className="text-sm text-ink/55">No sales recorded in this period.</div>
              ) : (
                <div className="space-y-3">
                  {salesReport.by_category.map((c) => (
                    <div key={c.category_name}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium">
                          {c.category_name} ({c.item_count})
                        </span>
                        <span className="font-bold tabular-nums">{formatINR(c.amount_paise)}</span>
                      </div>
                      <div className="h-2.5 bg-[#F3ECE4] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{
                            width: `${Math.round((c.amount_paise / maxCatAmount) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-3">
              <h2 className="font-bold text-lg">By Material</h2>
              {salesReport.by_material.length === 0 ? (
                <div className="text-sm text-ink/55">No sales recorded in this period.</div>
              ) : (
                <div className="divide-y divide-[#EFE7DF] text-sm">
                  {salesReport.by_material.map((m) => (
                    <div
                      key={`${m.category_name}-${m.material_name}`}
                      className="py-2 flex justify-between"
                    >
                      <span>
                        {m.category_name} — <strong>{m.material_name}</strong> ({m.item_count})
                      </span>
                      <span className="font-bold tabular-nums">{formatINR(m.amount_paise)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
