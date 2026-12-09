import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { apiFetch } from "../api/client";
import { paiseToInput, rupeesToPaise } from "../utils/money";

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("materials");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const { data: catalog } = useQuery({
    queryKey: ["catalog-admin"],
    queryFn: () => apiFetch("/catalog?include_inactive=true"),
  });
  const { data: usersData } = useQuery({
    queryKey: ["users"],
    queryFn: () => apiFetch("/users"),
    enabled: tab === "users",
  });

  const categories = useMemo(() => catalog?.categories || [], [catalog]);
  const materials = useMemo(() => catalog?.materials || [], [catalog]);
  const options = useMemo(() => catalog?.options || [], [catalog]);

  // Forms state
  const [catName, setCatName] = useState("");
  const [catKind, setCatKind] = useState("saree");
  const [catUnit, setCatUnit] = useState("piece");

  const [matCatId, setMatCatId] = useState("");
  const [matName, setMatName] = useState("");
  const [matPrice, setMatPrice] = useState("");
  const [matRate, setMatRate] = useState("");

  const [optCatId, setOptCatId] = useState("");
  const [optName, setOptName] = useState("");

  const [shopForm, setShopForm] = useState(null);
  const [userForm, setUserForm] = useState({
    name: "",
    username: "",
    password: "",
    role: "staff",
  });

  useEffect(() => {
    if (categories.length > 0 && !matCatId) {
      setMatCatId(String(categories[0].id));
      setOptCatId(String(categories[0].id));
    }
  }, [categories, matCatId]);

  useEffect(() => {
    if (catalog?.shop_settings && !shopForm) {
      const s = catalog.shop_settings;
      setShopForm({
        ...s,
        gst_percent: String((s.default_gst_rate_bps || 0) / 100),
      });
    }
  }, [catalog, shopForm]);

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog-admin"] });
    await queryClient.invalidateQueries({ queryKey: ["inventory"] });
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiFetch("/categories", {
        method: "POST",
        body: JSON.stringify({ name: catName, kind: catKind, default_unit: catUnit }),
      });
      setCatName("");
      setStatusMsg("Category added.");
      await refreshAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleAddMaterial(e) {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiFetch("/materials", {
        method: "POST",
        body: JSON.stringify({
          category_id: Number(matCatId),
          name: matName,
          default_price_paise: rupeesToPaise(matPrice || 0),
          default_rate_per_metre_paise: rupeesToPaise(matRate || 0),
          track_stock: true,
        }),
      });
      setMatName("");
      setMatPrice("");
      setMatRate("");
      setStatusMsg("Material added.");
      await refreshAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleAddOption(e) {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiFetch("/options", {
        method: "POST",
        body: JSON.stringify({ category_id: Number(optCatId), name: optName }),
      });
      setOptName("");
      setStatusMsg("Option added.");
      await refreshAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeactivate(endpoint) {
    setErrorMsg("");
    try {
      await apiFetch(endpoint, { method: "DELETE" });
      setStatusMsg("Removed from active billing options.");
      await refreshAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleSaveShop(e) {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiFetch("/settings/shop", {
        method: "PUT",
        body: JSON.stringify({
          shop_name: shopForm.shop_name,
          address: shopForm.address,
          phone: shopForm.phone,
          gstin: shopForm.gstin,
          gst_enabled: shopForm.gst_enabled,
          default_gst_rate_bps: Math.round(Number(shopForm.gst_percent || 0) * 100),
          gst_inclusive: shopForm.gst_inclusive,
          allow_negative_stock: shopForm.allow_negative_stock,
          default_low_stock_threshold: Number(shopForm.default_low_stock_threshold || 5),
          invoice_footer: shopForm.invoice_footer,
        }),
      });
      setStatusMsg("Shop settings saved.");
      await refreshAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiFetch("/users", { method: "POST", body: JSON.stringify(userForm) });
      setUserForm({ name: "", username: "", password: "", role: "staff" });
      setStatusMsg("User created.");
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage the catalog, shop details, GST and staff accounts."
      />

      <div className="flex flex-wrap gap-2">
        {[
          { key: "materials", label: "Materials" },
          { key: "options", label: "Usage Options" },
          { key: "categories", label: "Categories" },
          { key: "shop", label: "Shop & GST" },
          { key: "users", label: "Users" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setStatusMsg("");
              setErrorMsg("");
            }}
            className={`px-4 py-2.5 rounded-xl font-semibold text-sm min-h-[44px] transition-colors ${
              tab === t.key
                ? "bg-primary text-white"
                : "bg-white border border-[#D8CEC4] hover:border-primary/40"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-success text-sm">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-danger text-sm">
          {errorMsg}
        </div>
      )}

      {tab === "categories" && (
        <div className="bg-white rounded-2xl border border-[#E8DFD5] p-5 space-y-4">
          <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              placeholder="Category name"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px]"
            />
            <select
              value={catKind}
              onChange={(e) => setCatKind(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px]"
            >
              <option value="saree">Saree</option>
              <option value="fabric">Fabric</option>
              <option value="other">Other</option>
            </select>
            <select
              value={catUnit}
              onChange={(e) => setCatUnit(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px]"
            >
              <option value="piece">Piece</option>
              <option value="metre">Metre</option>
              <option value="cm">Centimetre</option>
            </select>
            <button type="submit" className="bg-primary text-white font-semibold rounded-xl min-h-[44px]">
              Add Category
            </button>
          </form>
          <div className="divide-y divide-[#EFE7DF]">
            {categories.filter((c) => c.active).map((c) => (
              <div key={c.id} className="py-2.5 flex justify-between items-center">
                <span>
                  <strong>{c.name}</strong> ({c.kind}, {c.default_unit})
                </span>
                <button
                  type="button"
                  onClick={() => handleDeactivate(`/categories/${c.id}`)}
                  className="text-danger p-2"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "materials" && (
        <div className="bg-white rounded-2xl border border-[#E8DFD5] p-5 space-y-4">
          <form onSubmit={handleAddMaterial} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <select
              value={matCatId}
              onChange={(e) => setMatCatId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px]"
            >
              {categories.filter((c) => c.active).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Material name"
              value={matName}
              onChange={(e) => setMatName(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px]"
            />
            <input
              type="number"
              placeholder="Default price (₹)"
              value={matPrice}
              onChange={(e) => setMatPrice(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px]"
            />
            <input
              type="number"
              placeholder="Rate / metre (₹)"
              value={matRate}
              onChange={(e) => setMatRate(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px]"
            />
            <button type="submit" className="bg-primary text-white font-semibold rounded-xl min-h-[44px]">
              Add Material
            </button>
          </form>
          <div className="divide-y divide-[#EFE7DF]">
            {materials.filter((m) => m.active).map((m) => {
              const cat = categories.find((c) => c.id === m.category_id);
              return (
                <div key={m.id} className="py-2.5 flex justify-between items-center text-sm">
                  <span>
                    <span className="text-ink/60">{cat?.name}:</span> <strong>{m.name}</strong> — ₹
                    {paiseToInput(m.default_price_paise)} / ₹
                    {paiseToInput(m.default_rate_per_metre_paise)} per m
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeactivate(`/materials/${m.id}`)}
                    className="text-danger p-2"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "options" && (
        <div className="bg-white rounded-2xl border border-[#E8DFD5] p-5 space-y-4">
          <form onSubmit={handleAddOption} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={optCatId}
              onChange={(e) => setOptCatId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] bg-white min-h-[44px]"
            >
              {categories.filter((c) => c.active).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Usage option (e.g., Party wear)"
              value={optName}
              onChange={(e) => setOptName(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] min-h-[44px]"
            />
            <button type="submit" className="bg-primary text-white font-semibold rounded-xl min-h-[44px]">
              Add Option
            </button>
          </form>
          <div className="divide-y divide-[#EFE7DF]">
            {options.filter((o) => o.active).map((o) => {
              const cat = categories.find((c) => c.id === o.category_id);
              return (
                <div key={o.id} className="py-2.5 flex justify-between items-center text-sm">
                  <span>
                    <span className="text-ink/60">{cat?.name}:</span> <strong>{o.name}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeactivate(`/options/${o.id}`)}
                    className="text-danger p-2"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "shop" && shopForm && (
        <form
          onSubmit={handleSaveShop}
          className="bg-white rounded-2xl border border-[#E8DFD5] p-5 space-y-4 max-w-2xl"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-primary">Shop & GST</h2>
            <p className="text-xs text-ink/55">
              These details appear on every printed bill and invoice.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Shop Name</label>
              <input
                required
                value={shopForm.shop_name}
                onChange={(e) => setShopForm({ ...shopForm, shop_name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input
                value={shopForm.phone}
                onChange={(e) => setShopForm({ ...shopForm, phone: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Address</label>
            <input
              value={shopForm.address}
              onChange={(e) => setShopForm({ ...shopForm, address: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold mb-1">GSTIN</label>
              <input
                value={shopForm.gstin}
                onChange={(e) => setShopForm({ ...shopForm, gstin: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default GST (%)</label>
              <input
                type="number"
                step="0.5"
                value={shopForm.gst_percent}
                onChange={(e) => setShopForm({ ...shopForm, gst_percent: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Low-Stock Min</label>
              <input
                type="number"
                step="1"
                value={shopForm.default_low_stock_threshold}
                onChange={(e) =>
                  setShopForm({ ...shopForm, default_low_stock_threshold: e.target.value })
                }
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shopForm.gst_enabled}
                onChange={(e) => setShopForm({ ...shopForm, gst_enabled: e.target.checked })}
                className="w-4 h-4 accent-primary"
              />
              Enable GST by default
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shopForm.gst_inclusive}
                onChange={(e) => setShopForm({ ...shopForm, gst_inclusive: e.target.checked })}
                className="w-4 h-4 accent-primary"
              />
              Prices are GST-inclusive
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shopForm.allow_negative_stock}
                onChange={(e) =>
                  setShopForm({ ...shopForm, allow_negative_stock: e.target.checked })
                }
                className="w-4 h-4 accent-primary"
              />
              Allow billing below zero stock (warn only)
            </label>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Invoice Footer</label>
            <input
              value={shopForm.invoice_footer}
              onChange={(e) => setShopForm({ ...shopForm, invoice_footer: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
            />
          </div>
          <button
            type="submit"
            className="bg-primary text-white font-semibold px-6 py-3 rounded-xl min-h-[48px]"
          >
            Save Shop Settings
          </button>
        </form>
      )}

      {tab === "users" && (
        <div className="bg-white rounded-2xl border border-[#E8DFD5] p-5 space-y-4">
          <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              required
              placeholder="Full name"
              value={userForm.name}
              onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
            />
            <input
              required
              placeholder="Username"
              value={userForm.username}
              onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={userForm.password}
              onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4]"
            />
            <select
              value={userForm.role}
              onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-[#D8CEC4] bg-white"
            >
              <option value="staff">Staff</option>
              <option value="owner">Owner</option>
            </select>
            <button type="submit" className="bg-primary text-white font-semibold rounded-xl min-h-[44px]">
              Add User
            </button>
          </form>
          <div className="divide-y divide-[#EFE7DF] text-sm">
            {(usersData?.users || []).map((u) => (
              <div key={u.id} className="py-2.5 flex justify-between">
                <span>
                  <strong>{u.name}</strong> (@{u.username})
                </span>
                <span className="capitalize font-medium text-primary">{u.role}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
