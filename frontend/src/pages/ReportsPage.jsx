import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BadgePercent,
  Boxes,
  Calculator,
  IndianRupee,
  Landmark,
  ReceiptText,
  Undo2,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { formatINR } from "../utils/money";

function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function monthEnd(monthStr) {
  const [year, month] = monthStr.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthStr}-${String(lastDay).padStart(2, "0")}`;
}

function StatCard({ label, value, hint, icon: Icon, accent = "text-ink" }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold text-ink/55">{label}</div>
        {Icon && (
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cream text-primary">
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className={`mt-2 text-2xl font-extrabold tabular-nums ${accent}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-ink/50">{hint}</div>}
    </div>
  );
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

  const exchangeRange =
    tab === "daily"
      ? { from: dateStr, to: dateStr }
      : { from: `${monthStr}-01`, to: monthEnd(monthStr) };
  const { data: exchangeReport } = useQuery({
    queryKey: ["report-exchanges", exchangeRange.from, exchangeRange.to],
    queryFn: () =>
      apiFetch(
        `/reports/exchanges?from=${exchangeRange.from}&to=${exchangeRange.to}`
      ),
    enabled: tab !== "inventory",
  });

  const maxCatAmount = Math.max(
    1,
    ...(salesReport?.by_category || []).map((c) => c.amount_paise)
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        subtitle="See how the shop is doing — daily, monthly and low stock."
      >
        <div className="inline-flex overflow-hidden rounded-xl border border-[#D8CEC4] bg-white">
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
                tab === t.key ? "bg-primary text-white" : "text-ink hover:bg-cream"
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
            className="px-3 py-2 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px] focus:border-primary focus:outline-none"
          />
        )}
        {tab === "monthly" && (
          <input
            type="month"
            value={monthStr}
            onChange={(e) => setMonthStr(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px] focus:border-primary focus:outline-none"
          />
        )}
      </PageHeader>

      {tab === "inventory" ? (
        invLoading ? (
          <div className="p-8 text-center">Loading inventory report...</div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                label="Tracked Categories / Materials"
                value={invReport.total_items}
                icon={Boxes}
              />
              <StatCard
                label="Low-Stock Items"
                value={invReport.low_stock_count}
                icon={AlertTriangle}
                accent="text-amber-700"
              />
              <StatCard
                label="Out-of-Stock Items"
                value={invReport.out_of_stock_count}
                icon={AlertTriangle}
                accent="text-danger"
              />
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
            <StatCard
              label="Total Revenue"
              value={formatINR(salesReport.total_revenue_paise)}
              icon={IndianRupee}
              accent="text-primary"
            />
            <StatCard
              label="Number of Bills"
              value={salesReport.bill_count}
              icon={ReceiptText}
            />
            <StatCard
              label="Average Bill"
              value={formatINR(salesReport.average_bill_paise)}
              icon={Calculator}
            />
            <StatCard
              label="Discounts Given"
              value={formatINR(salesReport.discount_summary.total_discount_paise)}
              hint={`on ${salesReport.discount_summary.discounted_bill_count} bill(s)`}
              icon={BadgePercent}
              accent="text-success"
            />
            <StatCard
              label="GST Collected"
              value={formatINR(salesReport.gst_summary.total_gst_paise)}
              hint={`Taxable: ${formatINR(salesReport.gst_summary.taxable_paise)}`}
              icon={Landmark}
            />
          </div>

          {/* Returns & Exchanges are disclosed separately from sales. */}
          <div className="bg-white p-5 rounded-2xl border border-[#E8DFD5] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Undo2 className="h-5 w-5 text-primary" />
                Returns &amp; Exchanges
              </h2>
              <span className="text-xs text-ink/55">
                Original bills stay in sales; credit is shown separately.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <StatCard
                label="Exchanges"
                value={salesReport.returns_summary.exchange_count}
                icon={Undo2}
              />
              <StatCard
                label="Return Credit"
                value={formatINR(salesReport.returns_summary.return_credit_paise)}
                hint={`${salesReport.returns_summary.returned_item_count} item(s) returned`}
                icon={IndianRupee}
                accent="text-success"
              />
              <StatCard
                label="Net Revenue"
                value={formatINR(salesReport.net_revenue_paise)}
                hint={`Gross sales: ${formatINR(salesReport.total_revenue_paise)}`}
                icon={IndianRupee}
                accent="text-primary"
              />
            </div>

            {(exchangeReport?.exchanges || []).length === 0 ? (
              <div className="text-sm text-ink/55">No exchanges in this period.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-y border-[#D8CEC4] text-xs text-ink/70">
                      <th className="py-2">Exchange</th>
                      <th className="py-2">Returned items</th>
                      <th className="py-2 text-right">Credit</th>
                      <th className="py-2 text-right">Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0E8DF]">
                    {exchangeReport.exchanges.map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-2 font-semibold whitespace-nowrap">
                          <Link
                            to={`/bills/${ex.original_sale_id}`}
                            className="text-primary hover:underline"
                          >
                            {ex.exchange_no}
                          </Link>
                        </td>
                        <td className="py-2 text-ink/75">
                          {ex.items
                            .map(
                              (item) =>
                                `${item.material_name} (${item.quantity} ${item.unit})`
                            )
                            .join(", ")}
                        </td>
                        <td className="py-2 text-right tabular-nums text-success">
                          {formatINR(ex.return_credit_paise)}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {formatINR(ex.net_payable_paise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
