import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { apiFetch } from "../api/client";

const IST = "Asia/Kolkata";
const IST_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_LABEL = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const DAY_HEADING = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const TIME_ONLY = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST,
  hour: "numeric",
  minute: "2-digit",
});
const DATE_AND_TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const REASON_LABELS = {
  sale: "Sold",
  void: "Sale voided",
  restock: "Stock added",
  correction: "Count corrected",
};

const REASON_CLASSES = {
  sale: "bg-emerald-50 text-emerald-800",
  void: "bg-blue-50 text-blue-800",
  restock: "bg-blue-50 text-blue-800",
  correction: "bg-amber-50 text-amber-800",
};

function pad(value) {
  return String(value).padStart(2, "0");
}

function istParts(date) {
  const parts = IST_PARTS.formatToParts(date);
  const read = (type) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

function istDayKey(value) {
  const { year, month, day } = istParts(new Date(value));
  return `${year}-${pad(month)}-${pad(day)}`;
}

function monthRange(year, month) {
  const start = new Date(Date.UTC(year, month, 1) - 330 * 60 * 1000);
  const end = new Date(Date.UTC(year, month + 1, 1) - 330 * 60 * 1000);
  return { from: start.toISOString(), to: end.toISOString() };
}

function monthKey(year, month) {
  return `${year}-${pad(month + 1)}`;
}

function dayKey(year, month, day) {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

export default function StockMovementCalendar() {
  const today = new Date();
  const todayParts = istParts(today);
  const [view, setView] = useState({
    year: todayParts.year,
    month: todayParts.month - 1,
  });
  const [selectedDay, setSelectedDay] = useState(null);

  const range = monthRange(view.year, view.month);

  const { data, isLoading } = useQuery({
    queryKey: ["inventory-movements", monthKey(view.year, view.month)],
    queryFn: () =>
      apiFetch(
        `/inventory/movements?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`
      ),
  });

  const movements = useMemo(() => data?.movements || [], [data]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const movement of movements) {
      const key = istDayKey(movement.created_at);
      const entry = map.get(key) || { sold: 0, added: 0, movements: [] };
      if (movement.delta < 0) entry.sold += 1;
      if (movement.delta > 0) entry.added += 1;
      entry.movements.push(movement);
      map.set(key, entry);
    }
    return map;
  }, [movements]);

  const cells = useMemo(() => {
    const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();
    const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
    const result = Array(firstWeekday).fill(null);
    for (let day = 1; day <= daysInMonth; day += 1) result.push(day);
    while (result.length % 7 !== 0) result.push(null);
    return result;
  }, [view]);

  const isCurrentMonth =
    todayParts.year === view.year && todayParts.month - 1 === view.month;
  const selectedSummary = selectedDay ? byDay.get(selectedDay) : null;
  const visibleMovements = selectedDay
    ? selectedSummary?.movements || []
    : movements;
  const shownMovements = visibleMovements.slice(0, 300);

  function changeMonth(offset) {
    setView((current) => {
      const next = new Date(Date.UTC(current.year, current.month + offset, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
    setSelectedDay(null);
  }

  function goToday() {
    setView({ year: todayParts.year, month: todayParts.month - 1 });
    setSelectedDay(dayKey(todayParts.year, todayParts.month - 1, todayParts.day));
  }

  function circleStyle(sold, added) {
    if (sold && added) {
      return {
        background:
          "conic-gradient(#059669 0deg 180deg, #2563eb 180deg 360deg)",
      };
    }
    if (sold) return { background: "#059669" };
    if (added) return { background: "#2563eb" };
    return undefined;
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[#E8DFD5] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Recent Stock Movements</h2>
          <p className="mt-0.5 text-xs text-ink/55">
            Tap a circled date to see that day&apos;s movements. All times are IST.
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            className="rounded-lg border border-[#D8CEC4] p-2 text-ink/70 hover:bg-cream"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="min-w-[9.5rem] text-center text-sm font-semibold capitalize">
            {MONTH_LABEL.format(new Date(Date.UTC(view.year, view.month, 1)))}
          </div>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            className="rounded-lg border border-[#D8CEC4] p-2 text-ink/70 hover:bg-cream"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="ml-1 rounded-lg border border-[#D8CEC4] px-3 py-2 text-xs font-semibold text-ink/70 hover:bg-cream"
          >
            Today
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink/70">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full ring-2 ring-emerald-600" />
          Green = stock sold / removed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full ring-2 ring-blue-600" />
          Blue = stock added
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-3.5 w-3.5 rounded-full"
            style={{
              background:
                "conic-gradient(#059669 0deg 180deg, #2563eb 180deg 360deg)",
            }}
          />
          Split = both on the same day
        </span>
      </div>

      <div className="rounded-xl border border-[#EFE7DF] bg-[#FDFBF8] p-2 sm:p-3">
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((label) => (
            <div
              key={label}
              className="pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink/40"
            >
              {label}
            </div>
          ))}

          {cells.map((day, index) => {
            if (day === null) {
              return <div key={`blank-${index}`} className="h-10" />;
            }

            const key = dayKey(view.year, view.month, day);
            const summary = byDay.get(key);
            const sold = (summary?.sold || 0) > 0;
            const added = (summary?.added || 0) > 0;
            const isSelected = selectedDay === key;
            const isToday = isCurrentMonth && day === todayParts.day;
            const ring = circleStyle(sold, added);
            const titleParts = [];
            if (summary?.sold) titleParts.push(`${summary.sold} sold`);
            if (summary?.added) titleParts.push(`${summary.added} added`);

            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDay(isSelected ? null : key)}
                aria-pressed={isSelected}
                title={titleParts.join(", ") || undefined}
                className="group mx-auto flex h-10 w-10 items-center justify-center"
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-full p-[2px] transition-transform group-hover:scale-105"
                  style={ring}
                >
                  <span
                    className={`flex h-full w-full items-center justify-center rounded-full text-sm tabular-nums transition-colors ${
                      isSelected
                        ? "bg-primary font-bold text-white"
                        : `bg-white font-medium ${
                            sold && !added
                              ? "text-emerald-800"
                              : added && !sold
                                ? "text-blue-800"
                                : "text-ink/75"
                          } group-hover:bg-[#FBF7F2]`
                    } ${isToday && !isSelected ? "ring-1 ring-primary/30" : ""}`}
                  >
                    {day}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[#EFE7DF] pt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <CalendarDays className="h-4 w-4 text-primary" />
            {selectedDay
              ? DAY_HEADING.format(
                  new Date(
                    Date.UTC(
                      Number(selectedDay.slice(0, 4)),
                      Number(selectedDay.slice(5, 7)) - 1,
                      Number(selectedDay.slice(8, 10))
                    )
                  )
                )
              : "All movements this month"}
          </h3>
          {selectedDay && (
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="text-xs font-semibold text-primary hover:underline"
            >
              Show whole month
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="py-6 text-center text-sm text-ink/60">
            Loading movements...
          </div>
        ) : shownMovements.length === 0 ? (
          <div className="py-6 text-center text-sm text-ink/60">
            {selectedDay
              ? "No stock movements on this day."
              : "No stock movements in this month yet."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD5] text-xs text-ink/65">
                  <th className="py-2">
                    {selectedDay ? "Time" : "Date & time"}
                  </th>
                  <th className="py-2">Item</th>
                  <th className="py-2">Reason</th>
                  <th className="py-2 text-right">Change</th>
                  <th className="py-2 text-right">Balance</th>
                  <th className="py-2 pl-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8DF]">
                {shownMovements.map((movement) => (
                  <tr key={movement.id}>
                    <td className="whitespace-nowrap py-2 text-xs text-ink/65">
                      {selectedDay
                        ? TIME_ONLY.format(new Date(movement.created_at))
                        : DATE_AND_TIME.format(new Date(movement.created_at))}
                    </td>
                    <td className="py-2 font-medium">
                      {movement.category_name} — {movement.material_name}
                    </td>
                    <td className="py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          REASON_CLASSES[movement.reason] ||
                          "bg-[#F3ECE4] text-ink/70"
                        }`}
                      >
                        {REASON_LABELS[movement.reason] || movement.reason}
                      </span>
                    </td>
                    <td
                      className={`py-2 text-right font-semibold tabular-nums ${
                        movement.delta < 0 ? "text-emerald-700" : "text-blue-700"
                      }`}
                    >
                      {movement.delta >= 0 ? `+${movement.delta}` : movement.delta}{" "}
                      {movement.unit}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {movement.balance_after} {movement.unit}
                    </td>
                    <td className="py-2 pl-4 text-xs text-ink/75">
                      {movement.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleMovements.length > shownMovements.length && (
              <div className="pt-2 text-center text-xs text-ink/50">
                Showing the latest {shownMovements.length} of{" "}
                {visibleMovements.length} movements.
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
