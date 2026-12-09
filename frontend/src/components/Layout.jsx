import { NavLink, Outlet } from "react-router-dom";
import {
  BarChart3,
  Boxes,
  FileText,
  Languages,
  LogOut,
  PlusCircle,
  Settings,
  Users,
} from "lucide-react";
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
    { to: "/settings", label: t.settings, icon: Settings, show: isOwner },
  ].filter((n) => n.show);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-bg text-ink">
      {/* Desktop / Tablet Left Rail */}
      <aside className="no-print hidden md:flex md:w-20 lg:w-60 flex-col bg-white border-r border-[#E8DFD5] shrink-0">
        <div className="p-4 border-b border-[#E8DFD5] flex items-center justify-between">
          <div className="hidden lg:block">
            <div className="text-lg font-bold text-primary leading-tight">Saree Billing</div>
            <div className="text-xs text-ink/60">{user?.name} ({user?.role})</div>
          </div>
          <div className="lg:hidden font-bold text-primary text-center w-full">SB</div>
        </div>

        <nav className="flex-1 p-2 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-3 rounded-xl min-h-[48px] font-medium transition-colors ${
                    isActive
                      ? "bg-primary text-white"
                      : "text-ink/80 hover:bg-[#F3ECE4]"
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0 mx-auto lg:mx-0" />
                <span className="hidden lg:inline">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-2 border-t border-[#E8DFD5] space-y-1">
          <button
            type="button"
            onClick={toggleLang}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl min-h-[48px] text-sm font-medium text-ink/80 hover:bg-[#F3ECE4]"
          >
            <Languages className="w-5 h-5 shrink-0 mx-auto lg:mx-0" />
            <span className="hidden lg:inline">{lang === "en" ? "தமிழ்" : "English"}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl min-h-[48px] text-sm font-medium text-danger hover:bg-red-50"
          >
            <LogOut className="w-5 h-5 shrink-0 mx-auto lg:mx-0" />
            <span className="hidden lg:inline">{t.logout}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="no-print md:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-[#E8DFD5]">
        <div>
          <span className="font-bold text-primary text-lg">Saree Billing</span>
          <span className="ml-2 text-xs text-ink/60">({user?.role})</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLang}
            className="px-2.5 py-1.5 rounded-lg border border-[#E8DFD5] text-xs font-medium"
          >
            {lang === "en" ? "தமிழ்" : "EN"}
          </button>
          <button
            type="button"
            onClick={logout}
            className="p-2 text-danger rounded-lg"
            aria-label={t.logout}
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-24 md:pb-6 overflow-x-hidden">
        <div className="max-w-7xl mx-auto p-4 md:p-6">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-[#E8DFD5] flex justify-around z-30">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 px-1 min-h-[56px] text-[11px] font-medium flex-1 ${
                  isActive ? "text-primary" : "text-ink/65"
                }`
              }
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
