import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bell, CheckCircle2, ChevronRight, X } from "lucide-react";
import { apiFetch } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { getLabels } from "../i18n/translations";

export default function LowStockBell({ variant = "desktop" }) {
  const { lang } = useAuth();
  const t = getLabels(lang);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const { data } = useQuery({
    queryKey: ["inventory"],
    queryFn: () => apiFetch("/inventory"),
    refetchInterval: 60_000,
  });

  const lowItems = [...(data?.inventory || [])]
    .filter((item) => item.is_low_stock)
    .sort((a, b) => a.quantity - b.quantity);
  const count = lowItems.length;

  useEffect(() => {
    if (!open) return undefined;

    function handlePointer(event) {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    }
    function handleKey(event) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const isMobile = variant === "mobile";
  const summary =
    count > 0
      ? `${count} ${count === 1 ? t.itemNeedsRestock : t.itemsNeedRestock}`
      : t.allStockHealthy;
  const badge = count > 9 ? "9+" : String(count);

  const buttonClass = isMobile
    ? "relative p-2 rounded-lg text-ink/70 hover:bg-cream"
    : "relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E8DFD5] bg-white text-ink/70 transition-colors hover:border-primary/30 hover:text-primary";

  const panelClass = isMobile
    ? "fixed inset-x-4 top-[68px] z-50 overflow-hidden rounded-2xl border border-[#E8DFD5] bg-white shadow-xl"
    : "absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-[#E8DFD5] bg-white shadow-xl lg:w-96";

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={buttonClass}
        aria-label={count > 0 ? `${t.lowStockAlerts} (${count})` : t.lowStockAlerts}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={summary}
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white tabular-nums">
            {badge}
          </span>
        )}
      </button>

      <span className="sr-only" role="status" aria-live="polite">
        {count > 0 ? summary : ""}
      </span>

      {open && (
        <div role="dialog" aria-label={t.lowStockAlerts} className={panelClass}>
          <div className="flex items-center justify-between gap-3 border-b border-[#E8DFD5] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  count > 0
                    ? "bg-amber-100 text-amber-700"
                    : "bg-emerald-50 text-success"
                }`}
              >
                {count > 0 ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold">{t.lowStockAlerts}</div>
                <div className="truncate text-xs text-ink/55">{summary}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="shrink-0 rounded-lg p-1.5 text-ink/50 hover:bg-cream hover:text-ink"
              aria-label={t.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {count === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-ink/60">
              {t.allStockHealthy}
            </div>
          ) : (
            <ul className="max-h-72 divide-y divide-[#F0E8DF] overflow-y-auto">
              {lowItems.map((item) => (
                <li key={item.id}>
                  <Link
                    to="/stock"
                    onClick={() => setOpen(false)}
                    className="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#FBF7F2]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {item.category_name} — {item.material_name}
                      </div>
                      <div className="mt-0.5 text-xs text-ink/55">
                        {t.warnBelow} {item.low_stock_threshold} {item.unit}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 text-right text-sm font-bold tabular-nums ${
                        item.quantity <= 0 ? "text-danger" : "text-amber-700"
                      }`}
                    >
                      {item.quantity}
                      <div className="text-[11px] font-medium text-ink/50">
                        {item.unit} {t.left}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <Link
            to="/stock"
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-1 border-t border-[#E8DFD5] py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-[#FBF7F2]"
          >
            {t.openStockPage}
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  );
}
