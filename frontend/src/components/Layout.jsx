import { NavLink, Outlet } from "react-router-dom";
import {
  BarChart3,
  Boxes,
  CalendarDays,
  FileText,
  Languages,
  LogOut,
  PlusCircle,
  Settings,
  Users,
} from "lucide-react";
import BrandMark from "./BrandMark";
import LowStockBell from "./LowStockBell";
import { SHOP, BRAND } from "../config/shop";
import { useAuth } from "../context/AuthContext";
import { getLabels } from "../i18n/translations";

export default function Layout() {
  const { user, logout, lang, toggleLang } = useAuth();
  const t = getLabels(lang);
  const isOwner = user?.role === "owner";

  const navItems = [
    { to: "/", label: t.newSale, icon: PlusCircle, show: true },
    { to: "/bills", label: t.bills, icon: FileText, show: true },
    { to: "/customers", label: t.customers, icon: Users, show: true },
    { to: "/stock", label: t.stock, icon: Boxes, show: isOwner },
    { to: "/reports", label: t.reports, icon: BarChart3, show: isOwner },
    { to: "/day-close", label: "Day Close", icon: CalendarDays, show: isOwner },
    { to: "/settings", label: t.settings, icon: Settings, show: isOwner },
  ].filter((n) => n.show);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-bg text-ink">
      {/* Desktop / tablet left rail */}
      <aside className="no-print hidden md:flex md:w-[76px] lg:w-64 xl:w-72 flex-col bg-white border-r border-[#E8DFD5] shrink-0">
        <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />
        <div className="flex items-center gap-3 px-3 lg:px-4 py-4 border-b border-[#E8DFD5]">
          <BrandMark size="md" />
          <div className="hidden lg:block min-w-0">
            <div className="font-display text-xl font-semibold leading-tight text-primary truncate">
              {SHOP.name}
            </div>
            <div className="text-[11px] uppercase tracking-[0.14em] text-ink/50">
              {BRAND.tagline}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-2 lg:p-3 space-y-1" aria-label="Main navigation">
          <div className="hidden lg:block px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink/40">
            Workspace
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                title={item.label}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-xl px-3 py-3 min-h-[48px] font-medium transition-colors ${
                    isActive
                      ? "bg-primary text-white shadow-sm"
                      : "text-ink/75 hover:bg-[#F6F0E9] hover:text-primary"
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0 mx-auto lg:mx-0" />
                <span className="hidden lg:inline truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-2 lg:p-3 border-t border-[#E8DFD5] space-y-1">
          <div className="hidden lg:flex items-center gap-2 px-3 py-2 mb-1 rounded-xl bg-[#FBF7F2]">
            <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold uppercase">
              {(user?.name || "?").slice(0, 1)}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user?.name}</div>
              <div className="text-[10px] uppercase tracking-wide text-ink/45">
                {user?.role}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === "en" ? "Switch to Tamil" : "Switch to English"}
            title={lang === "en" ? "Switch to Tamil" : "Switch to English"}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl min-h-[44px] text-sm font-medium text-ink/75 hover:bg-[#F6F0E9]"
          >
            <Languages className="w-5 h-5 shrink-0 mx-auto lg:mx-0" />
            <span className="hidden lg:inline">{lang === "en" ? "தமிழ்" : "English"}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label={t.logout}
            title={t.logout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl min-h-[44px] text-sm font-medium text-danger hover:bg-red-50"
          >
            <LogOut className="w-5 h-5 shrink-0 mx-auto lg:mx-0" />
            <span className="hidden lg:inline">{t.logout}</span>
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="no-print md:hidden sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 bg-white/95 backdrop-blur border-b border-[#E8DFD5]">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size="sm" />
          <div className="min-w-0">
            <div className="font-display font-semibold leading-tight text-primary truncate">
              {SHOP.name}
            </div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-ink/45">
              {BRAND.tagline}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isOwner && <LowStockBell variant="mobile" />}
          <button
            type="button"
            onClick={toggleLang}
            aria-label="Switch language"
            className="px-2.5 py-1.5 rounded-lg border border-[#E8DFD5] text-xs font-semibold text-ink/70"
          >
            {lang === "en" ? "தமிழ்" : "EN"}
          </button>
          <button
            type="button"
            onClick={logout}
            className="p-2 text-danger rounded-lg hover:bg-red-50"
            aria-label={t.logout}
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print sticky top-0 z-30 hidden items-center justify-between gap-3 border-b border-[#E8DFD5] bg-white/90 px-6 py-2 backdrop-blur md:flex lg:px-8">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink/40">
            {new Intl.DateTimeFormat("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
            }).format(new Date())}
          </div>
          {isOwner && <LowStockBell />}
        </div>

        <main className="flex-1 pb-24 md:pb-6 overflow-x-hidden">
          <div className="mx-auto w-full max-w-7xl p-4 md:p-6 lg:p-8">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-[#E8DFD5] flex justify-around safe-bottom">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center py-2 px-1 min-h-[58px] text-[11px] font-medium flex-1 min-w-0 transition-colors ${
                  isActive ? "text-primary" : "text-ink/55"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex items-center justify-center w-9 h-7 rounded-full mb-0.5 transition-colors ${
                      isActive ? "bg-primary/10" : ""
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="truncate max-w-[68px]">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
