import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  Trash2,
  Pencil,
  AlertTriangle,
  X,
  History,
  Loader2,
  ArrowLeftRight,
  MapPin,
} from "lucide-react";
import {
  fetchProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  fetchProductTypes,
  createProductType,
  updateProductType,
  deleteProductType,
  fetchStockLog,
} from "../api/products";
import { fetchLocations, createLocation, updateLocation, deleteLocation, transferStock } from "../api/locations";
import DataTable, { Badge } from "../components/DataTable";
import { focusNextOnEnter } from "../utils/formNav";
import { formatMoney } from "../utils/currency";

const DEFAULT_TYPES = [
  "Lamp",
  "Wallet",
  "Pouch",
  "Decor",
  "Packaging",
  "Miscellaneous",
];
const ADD_TYPE_OPTION = "__add_new__";

const emptyForm = {
  name: "",
  sku: "",
  type: "Lamp",
  retailPrice: "",
  costPrice: "",
  currentStock: 0,
  lowStockAlert: 5,
  colors: [],
  locationStocks: [],
  stockChangeComment: "",
};

const emptyTransferForm = {
  productId: "",
  color: "",
  fromLocationId: "",
  toLocationId: "",
  quantity: "1",
  notes: "",
};

export default function Inventory({
  initialSearch,
  initialLowStockOnly,
  navState,
  selectedSearchResult,
}) {
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [types, setTypes] = useState(DEFAULT_TYPES);
  const [search, setSearch] = useState(navState?.search ?? initialSearch ?? "");
  const [type, setType] = useState("");
  const [locationId, setLocationId] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(
    Boolean(navState?.lowStockOnly ?? initialLowStockOnly ?? false),
  );
  const [addingType, setAddingType] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [originalStock, setOriginalStock] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [stockError, setStockError] = useState(null);

  // New Location Modal State
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locationName, setLocationName] = useState("");
  const [locationAddress, setLocationAddress] = useState("");
  const [isDefaultLoc, setIsDefaultLoc] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  // Stock transfer modal state
  const [transferProduct, setTransferProduct] = useState(null);
  const [transferForm, setTransferForm] = useState(emptyTransferForm);
  const [transferring, setTransferring] = useState(false);

  // Stock-change history modal
  const [historyFor, setHistoryFor] = useState(null);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    setSearch(initialSearch || "");
  }, [initialSearch]);

  useEffect(() => {
    const nextSearch = navState?.search ?? initialSearch;
    if (nextSearch !== undefined) {
      setSearch(nextSearch || "");
    }
    const nextLowStock = navState?.lowStockOnly ?? initialLowStockOnly;
    if (nextLowStock !== undefined) {
      setLowStockOnly(Boolean(nextLowStock));
    }
  }, [initialSearch, initialLowStockOnly, navState]);

  const load = useCallback(() => {
    fetchProducts({
      search,
      type,
      lowStockOnly: lowStockOnly || undefined,
    }).then(setProducts);
  }, [search, type, lowStockOnly]);

  const loadTypes = useCallback(async () => {
    const next = await fetchProductTypes();
    setTypes(next);
  }, []);

  const loadLocs = useCallback(async () => {
    const locs = await fetchLocations();
    setLocations(locs);
  }, []);

  useEffect(() => {
    load();
    loadTypes();
    loadLocs();
  }, [load, loadTypes, loadLocs]);

  // Clamped at 0 to prevent negative stock display issues (sums all locations if locId is empty)
  const getStockForLocation = useCallback((product, locId) => {
    const locStocks = product.locationStocks || [];
    if (!locId) {
      if (locStocks.length > 0) {
        return Math.max(0, locStocks.reduce((sum, ls) => sum + (ls.stock || 0), 0));
      }
      return Math.max(0, product.currentStock || 0);
    }
    const matches = locStocks.filter(
      (ls) => ls.location && ls.location.toString() === locId.toString()
    );
    if (matches.length > 0) {
      return Math.max(0, matches.reduce((sum, ls) => sum + (ls.stock || 0), 0));
    }
    return 0;
  }, []);

  // Clamped at 0 to prevent negative stock display issues (sums all locations if locId is empty)
  const getColorStockForLocation = useCallback((product, colorName, locId) => {
    const locStocks = product.locationStocks || [];
    if (!locId) {
      const matches = locStocks.filter(
        (ls) => (ls.color || "") === (colorName || "")
      );
      if (matches.length > 0) {
        return Math.max(0, matches.reduce((sum, ls) => sum + (ls.stock || 0), 0));
      }
      const c = (product.colors || []).find((x) => x.name === colorName);
      return c ? Math.max(0, c.stock || 0) : 0;
    }
    const match = locStocks.find(
      (ls) =>
        ls.location &&
        ls.location.toString() === locId.toString() &&
        (ls.color || "") === (colorName || "")
    );
    return match ? Math.max(0, match.stock || 0) : 0;
  }, []);

  const filteredProducts = products
    .filter((p) => {
      if (!locationId) return true;
      const locStocks = p.locationStocks || [];
      return locStocks.some(
        (ls) => ls.location && ls.location.toString() === locationId.toString()
      );
    })
    .sort((a, b) => {
      const selectedId = selectedSearchResult?._id;
      if (!selectedId) return 0;
      if (a._id === selectedId && b._id !== selectedId) return -1;
      if (a._id !== selectedId && b._id === selectedId) return 1;
      return 0;
    });

  const handleCreateLocation = async (e) => {
    e.preventDefault();
    if (!locationName.trim()) return;

    setSavingLocation(true);
    try {
      await createLocation({
        name: locationName.trim(),
        address: locationAddress.trim(),
        isDefault: isDefaultLoc,
      });
      setLocationName("");
      setLocationAddress("");
      setIsDefaultLoc(false);
      setShowLocationModal(false);
      loadLocs();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setSavingLocation(false);
    }
  };

  const handleSetDefaultLocation = async (id) => {
    try {
      await updateLocation(id, { isDefault: true });
      loadLocs();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const handleDeleteLocation = async (id) => {
    if (!confirm("Are you sure you want to delete this location?")) return;
    try {
      await deleteLocation(id);
      loadLocs();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const handleDelete = async (id) => {
    if (
      !confirm(
        "Delete this product? Existing sales referencing it will be orphaned.",
      )
    )
      return;
    await deleteProduct(id);
    load();
  };

  const handleTypeChange = (nextType) => {
    if (nextType === ADD_TYPE_OPTION) {
      setAddingType(true);
      setNewTypeName("");
      return;
    }
    setForm((f) => ({ ...f, type: nextType }));
  };

  const confirmNewType = async () => {
    const name = newTypeName.trim();
    if (!name) {
      setAddingType(false);
      return;
    }

    try {
      const saved = await createProductType({ name });
      const merged = [...new Set([...types, saved.name || name])].sort();
      setTypes(merged);
      setForm((f) => ({ ...f, type: saved.name || name }));
      setAddingType(false);
      setNewTypeName("");
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const handleTypeEdit = async () => {
    const current = form.type;
    if (!current || current === "Miscellaneous") return;

    const nextName = window.prompt("Edit type name", current);
    const cleaned = nextName?.trim();
    if (!cleaned || cleaned === current) return;

    try {
      const result = await updateProductType(current, { name: cleaned });
      const merged = [
        ...new Set([
          ...types.filter((value) => value !== current),
          result.newName || cleaned,
        ]),
      ].sort();
      setTypes(merged);
      setForm((f) => ({ ...f, type: result.newName || cleaned }));
      if (type === current) setType(result.newName || cleaned);
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const handleTypeDelete = async () => {
    const current = form.type;
    if (!current || current === "Miscellaneous") return;

    const confirmed = window.confirm(
      `Delete type "${current}"? Products using it will be moved to "Miscellaneous".`,
    );
    if (!confirmed) return;

    try {
      const result = await deleteProductType(current);
      const merged = [
        ...new Set(types.filter((value) => value !== current)),
      ].sort();
      setTypes(merged);
      setForm((f) => ({ ...f, type: "Miscellaneous" }));
      if (type === current) setType("Miscellaneous");
      if (result.message) {
        alert(result.message);
      }
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const startEdit = (p) => {
    setEditingId(p._id);
    const totalStock = (p.locationStocks && p.locationStocks.length > 0)
      ? p.locationStocks.reduce((sum, ls) => sum + (ls.stock || 0), 0)
      : (p.currentStock || 0);
    setOriginalStock(totalStock);
    setForm({
      name: p.name,
      sku: p.sku || "",
      type: p.type,
      retailPrice: p.retailPrice,
      costPrice: p.costPrice || "",
      currentStock: totalStock,
      lowStockAlert: p.lowStockAlert,
      colors: p.colors?.length ? p.colors.map((c) => ({ ...c })) : [],
      locationStocks: p.locationStocks?.length ? p.locationStocks.map((ls) => ({ ...ls })) : [],
      stockChangeComment: "",
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
    setStockError(null);
  };

  const addColorRow = () =>
    setForm((f) => ({ ...f, colors: [...f.colors, { name: "", stock: 0 }] }));
  
  const updateColorRow = (i, key, value) =>
    setForm((f) => ({
      ...f,
      colors: f.colors.map((c, idx) =>
        idx === i ? { ...c, [key]: value } : c,
      ),
    }));

  const removeColorRow = (i) =>
    setForm((f) => ({ ...f, colors: f.colors.filter((_, idx) => idx !== i) }));

  const getFormLocationStock = (locId, colorName = "") => {
    const found = (form.locationStocks || []).find(
      (ls) =>
        ls.location &&
        ls.location.toString() === locId.toString() &&
        (ls.color || "") === (colorName || "")
    );
    return found && found.stock !== undefined && found.stock !== null ? found.stock : "";
  };

  const updateFormLocationStock = (locId, colorName = "", stockVal) => {
    const rawVal = stockVal === "" ? "" : Math.max(0, Number(stockVal) || 0);
    const existing = [...(form.locationStocks || [])];
    const index = existing.findIndex(
      (ls) =>
        ls.location &&
        ls.location.toString() === locId.toString() &&
        (ls.color || "") === (colorName || "")
    );
    if (index > -1) {
      existing[index] = { ...existing[index], stock: rawVal, location: locId, color: colorName };
    } else {
      existing.push({ location: locId, color: colorName, stock: rawVal });
    }

    const newGlobalStock = existing.reduce((sum, ls) => sum + (Number(ls.stock) || 0), 0);
    const updatedColors = form.colors.map((c) => {
      const colorTotal = existing
        .filter((ls) => (ls.color || "") === c.name)
        .reduce((sum, ls) => sum + (Number(ls.stock) || 0), 0);
      return { ...c, stock: colorTotal };
    });

    setForm({
      ...form,
      locationStocks: existing,
      currentStock: form.colors.length > 0 ? updatedColors.reduce((s, c) => s + (Number(c.stock) || 0), 0) : newGlobalStock,
      colors: updatedColors,
    });
  };

  const hasColors = form.colors.length > 0;
  const colorStockTotal = form.colors.reduce(
    (s, c) => s + (Number(c.stock) || 0),
    0,
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStockError(null);

    let finalLocationStocks = (form.locationStocks || []).map(ls => ({
      ...ls,
      stock: ls.stock === "" ? 0 : Number(ls.stock) || 0
    }));
    const calculatedGlobalStock = hasColors ? colorStockTotal : Number(form.currentStock);

    if (finalLocationStocks.length === 0 && locations.length > 0) {
      const defaultLoc = locations.find((l) => l.isDefault) || locations[0];
      if (hasColors) {
        finalLocationStocks = form.colors.map((c) => ({
          location: defaultLoc._id,
          color: c.name,
          stock: Number(c.stock) || 0,
        }));
      } else {
        finalLocationStocks = [{
          location: defaultLoc._id,
          color: "",
          stock: Number(form.currentStock) || 0,
        }];
      }
    }

    if (
      editingId &&
      calculatedGlobalStock !== originalStock &&
      !form.stockChangeComment.trim()
    ) {
      setStockError("Please explain why you're changing the stock quantity.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        sku: form.sku || undefined,
        retailPrice: Number(form.retailPrice),
        costPrice: form.costPrice === "" ? 0 : Number(form.costPrice),
        currentStock: calculatedGlobalStock,
        lowStockAlert: Number(form.lowStockAlert),
        colors: form.colors
          .filter((c) => c.name.trim())
          .map((c) => ({ name: c.name.trim(), stock: Number(c.stock) || 0 })),
        locationStocks: finalLocationStocks,
        stockChangeComment: form.stockChangeComment.trim() || undefined,
      };
      if (editingId) {
        await updateProduct(editingId, payload);
      } else {
        await createProduct(payload);
      }
      cancelForm();
      load();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setSaving(false);
    }
  };

  const openTransferModal = (p) => {
    setTransferProduct(p);
    const defaultLoc = locations.find((l) => l.isDefault) || locations[0];
    setTransferForm({
      productId: p._id,
      color: p.colors?.length ? p.colors[0].name : "",
      fromLocationId: defaultLoc?._id || "",
      toLocationId: locations.find((l) => l._id !== defaultLoc?._id)?._id || "",
      quantity: "1",
      notes: "",
    });
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    setTransferring(true);
    try {
      await transferStock({
        ...transferForm,
        quantity: Number(transferForm.quantity) || 1,
      });
      setTransferProduct(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setTransferring(false);
    }
  };

  const openHistory = async (product) => {
    setHistoryFor(product);
    setHistoryLoading(true);
    try {
      const logs = await fetchStockLog(product._id);
      setHistoryLogs(logs);
    } catch {
      setHistoryLogs([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const columns = [
    { key: "name", header: "Product" },
    { key: "sku", header: "SKU", render: (r) => r.sku || "—" },
    {
      key: "type",
      header: "Type",
      render: (r) => <Badge tone="muted">{r.type}</Badge>,
    },
    {
      key: "retailPrice",
      header: "Retail price",
      render: (r) => (
        <span className="font-mono tabular">{formatMoney(r.retailPrice)}</span>
      ),
    },
    {
      key: "costPrice",
      header: "Cost price",
      render: (r) => (
        <span className="font-mono tabular text-muted">
          {r.costPrice ? formatMoney(r.costPrice) : "—"}
        </span>
      ),
    },
    {
      key: "currentStock",
      header: "Stock on hand",
      render: (r) => {
        const stock = getStockForLocation(r, locationId);
        const isLow = stock <= r.lowStockAlert;
        return (
          <span
            className={`font-mono tabular ${isLow ? "text-clay font-medium" : ""}`}
          >
            {stock}
            {isLow && (
              <AlertTriangle size={12} className="inline ml-1.5 -mt-0.5" />
            )}
          </span>
        );
      },
    },
    {
      key: "colors",
      header: "Colours",
      render: (r) =>
        r.colors?.length ? (
          <span className="text-xs text-muted">
            {r.colors
              .map((c) => `${c.name} (${getColorStockForLocation(r, c.name, locationId)})`)
              .join(", ")}
          </span>
        ) : (
          "—"
        ),
    },
    { key: "lowStockAlert", header: "Reorder at" },
    {
      key: "value",
      header: "Asset value",
      render: (r) => (
        <span className="font-mono tabular text-muted">
          {formatMoney(getStockForLocation(r, locationId) * r.retailPrice)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      render: (r) => (
        <div className="flex items-center gap-3">
          <button
            onClick={() => openTransferModal(r)}
            className="text-muted hover:text-moss-dark"
            title="Transfer stock between locations"
          >
            <ArrowLeftRight size={14} />
          </button>
          <button
            onClick={() => startEdit(r)}
            className="text-xs text-muted hover:text-moss-dark"
          >
            Edit
          </button>
          <button
            onClick={() => openHistory(r)}
            className="text-muted hover:text-ink"
            title="Stock change history"
          >
            <History size={14} />
          </button>
          <button
            onClick={() => handleDelete(r._id)}
            className="text-muted hover:text-clay"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 px-2 sm:px-4 lg:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl text-ink">
            Inventory
          </h1>
          <p className="text-sm text-muted mt-1">
            Stock is deducted as soon as a sales order is placed (through
            Packed, Delivered, and Damaged — restored on Returned) and added
            once an inventory expense is marked Delivered.
          </p>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowLocationModal(true)}
            className="flex items-center gap-1.5 border border-line text-ink text-sm px-3 py-2 rounded-md hover:border-moss transition-colors shrink-0"
          >
            <MapPin size={15} />
            Location
          </button>

          <button
            onClick={() => (showForm ? cancelForm() : setShowForm(true))}
            className="flex items-center justify-center gap-1.5 bg-ink text-paper text-sm px-4 py-2 rounded-md hover:bg-moss-dark transition-colors shrink-0"
          >
            {showForm ? <X size={15} /> : <Plus size={15} />}
            {showForm ? "Cancel" : "New product"}
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          onKeyDown={focusNextOnEnter}
          className="bg-card border border-line rounded-lg p-4 sm:p-5 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <input
              required
              placeholder="Product name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />
            <input
              placeholder="SKU (optional)"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />
            {addingType ? (
              <div className="flex gap-2 items-center">
                <input
                  autoFocus
                  placeholder="New type name"
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      confirmNewType();
                    }
                  }}
                  className="flex-1 px-3 py-2 text-sm bg-paper rounded-md border border-line"
                />
                <button
                  type="button"
                  onClick={confirmNewType}
                  className="px-3 py-2 text-sm rounded-md border border-line text-ink hover:border-moss transition-colors"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setAddingType(false)}
                  className="px-2 text-sm text-muted hover:text-ink"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="flex gap-2 items-center">
                <select
                  value={form.type}
                  onChange={(e) => handleTypeChange(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm bg-paper rounded-md border border-line"
                >
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                  <option value={ADD_TYPE_OPTION}>+ Add new type…</option>
                </select>
                {form.type !== "Miscellaneous" && (
                  <>
                    <button
                      type="button"
                      onClick={handleTypeEdit}
                      className="text-muted hover:text-moss-dark shrink-0"
                      title="Edit type"
                      aria-label="Edit type"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={handleTypeDelete}
                      className="text-muted hover:text-clay shrink-0"
                      title="Delete type"
                      aria-label="Delete type"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            )}
            <input
              required
              type="number"
              min="0"
              step="0.01"
              placeholder="Retail price"
              value={form.retailPrice}
              onChange={(e) =>
                setForm({ ...form, retailPrice: e.target.value })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Cost price (for P&L)"
              value={form.costPrice}
              onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />
            <input
              type="number"
              min="0"
              placeholder="Low stock alert threshold"
              value={form.lowStockAlert}
              onChange={(e) =>
                setForm({ ...form, lowStockAlert: e.target.value })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />
            <input
              type="number"
              min="0"
              placeholder="Starting stock"
              disabled={hasColors || locations.length > 0}
              value={hasColors ? colorStockTotal : form.currentStock}
              onChange={(e) =>
                setForm({ ...form, currentStock: e.target.value })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line disabled:opacity-50"
            />
          </div>

          {editingId && (
            <div>
              <input
                placeholder="Reason for stock change (required if you adjust the quantity)"
                value={form.stockChangeComment}
                onChange={(e) => {
                  setForm({ ...form, stockChangeComment: e.target.value });
                  if (stockError) setStockError(null);
                }}
                className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line"
              />
              {stockError && (
                <p className="text-xs text-clay mt-1">{stockError}</p>
              )}
            </div>
          )}

          <div className="border-t border-line pt-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs uppercase tracking-wide text-muted">
                Colour variants (optional — stock is tracked per colour when set)
              </p>
              <button
                type="button"
                onClick={addColorRow}
                className="text-xs text-moss-dark hover:underline"
              >
                + Add colour
              </button>
            </div>
            {form.colors.length === 0 ? (
              <p className="text-xs text-muted">
                No colour variants — this product uses a single stock count.
              </p>
            ) : (
              <div className="space-y-2">
                {form.colors.map((c, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      placeholder="Colour name (e.g. Black)"
                      value={c.name}
                      onChange={(e) =>
                        updateColorRow(i, "name", e.target.value)
                      }
                      className="flex-1 px-3 py-1.5 text-sm bg-paper rounded-md border border-line"
                    />
                    <input
                      type="number"
                      min="0"
                      placeholder="Stock"
                      disabled={locations.length > 0}
                      value={c.stock}
                      onChange={(e) =>
                        updateColorRow(i, "stock", e.target.value)
                      }
                      className="w-28 px-3 py-1.5 text-sm bg-paper rounded-md border border-line disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => removeColorRow(i)}
                      className="text-muted hover:text-clay"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Stock by Location Section */}
          <div className="border-t border-line pt-3">
            <p className="text-xs uppercase tracking-wide text-muted mb-2">
              Stock by Location
            </p>
            {locations.length === 0 ? (
              <p className="text-xs text-muted">No locations defined yet.</p>
            ) : (
              <div className="space-y-3">
                {locations.map((loc) => (
                  <div key={loc._id} className="bg-paper p-3 rounded-md border border-line space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ink flex items-center gap-1.5">
                        <MapPin size={13} className="text-muted" />
                        {loc.name}
                        {loc.isDefault && (
                          <span className="text-[10px] bg-success-light text-success-dark px-1.5 py-0.5 rounded-full">
                            Default
                          </span>
                        )}
                      </span>
                    </div>

                    {form.colors.length === 0 ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted">Stock:</span>
                        <input
                          type="number"
                          min="0"
                          value={getFormLocationStock(loc._id, "")}
                          onChange={(e) => updateFormLocationStock(loc._id, "", e.target.value)}
                          className="w-32 px-2.5 py-1 text-sm bg-card rounded-md border border-line font-mono"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {form.colors.map((c) => (
                          <div key={c.name} className="flex items-center justify-between gap-2">
                            <span className="text-xs text-muted pl-2">• {c.name}:</span>
                            <input
                              type="number"
                              min="0"
                              value={getFormLocationStock(loc._id, c.name)}
                              onChange={(e) => updateFormLocationStock(loc._id, c.name, e.target.value)}
                              className="w-32 px-2.5 py-1 text-sm bg-card rounded-md border border-line font-mono"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            disabled={saving}
            className="w-full sm:w-auto bg-moss text-white text-sm rounded-md py-2 px-6 hover:bg-moss-dark disabled:opacity-50 font-medium transition-colors"
          >
            {saving ? "Saving…" : editingId ? "Update product" : "Save product"}
          </button>
        </form>
      )}

      {/* MANAGE LOCATIONS MODAL */}
      {showLocationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-sm px-4"
          onClick={() => setShowLocationModal(false)}
        >
          <div
            className="bg-card w-full max-w-md rounded-lg border border-line p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <p className="font-display text-lg text-ink">Manage Locations</p>
              <button
                onClick={() => setShowLocationModal(false)}
                className="text-muted hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs uppercase tracking-wide text-muted font-medium">
                Existing Locations
              </p>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {locations.map((loc) => (
                  <div
                    key={loc._id}
                    className="flex items-center justify-between px-3 py-2 bg-paper rounded-md border border-line text-sm text-ink gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium truncate">{loc.name}</span>
                        {loc.isDefault && (
                          <span className="text-[10px] bg-success-light text-success-dark px-2 py-0.5 rounded-full font-medium shrink-0">
                            Default
                          </span>
                        )}
                      </div>
                      {loc.address && (
                        <p className="text-xs text-muted truncate">{loc.address}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!loc.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultLocation(loc._id)}
                          className="text-[11px] text-moss-dark hover:underline"
                          title="Set as default fulfillment location"
                        >
                          Make default
                        </button>
                      )}
                      {locations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLocation(loc._id)}
                          className="text-muted hover:text-clay"
                          title="Delete location"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={handleCreateLocation} className="space-y-3 pt-2 border-t border-line">
              <p className="text-xs uppercase tracking-wide text-muted font-medium">
                Add New Location
              </p>
              <input
                required
                placeholder="Location Name (e.g. Retail Store)"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
              />
              <input
                placeholder="Address (optional)"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
              />
              <label className="flex items-center gap-2 text-xs text-muted cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDefaultLoc}
                  onChange={(e) => setIsDefaultLoc(e.target.checked)}
                  className="accent-moss"
                />
                Set as default fulfillment location
              </label>

              <button
                disabled={savingLocation}
                className="w-full bg-moss text-white text-sm rounded-md py-2 font-medium hover:bg-moss-dark disabled:opacity-50 transition-colors"
              >
                {savingLocation ? "Saving…" : "Add Location"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MOBILE CARD VIEW */}
      <div className="md:hidden space-y-3">
        <div className="space-y-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or SKU..."
            className="w-full px-3 py-2 text-xs bg-paper rounded-md border border-line"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-paper rounded-md border border-line"
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-paper rounded-md border border-line"
            >
              <option value="">All locations</option>
              {locations.map((loc) => (
                <option key={loc._id} value={loc._id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs text-muted bg-paper px-2.5 py-1.5 rounded-md border border-line cursor-pointer select-none">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="accent-clay h-3.5 w-3.5"
              />
              Low stock
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-muted px-0.5">
          <span>Showing {filteredProducts.length} products</span>
        </div>

        <div className="space-y-3">
          {filteredProducts.map((r) => {
            const stock = getStockForLocation(r, locationId);
            const isLow = stock <= r.lowStockAlert;
            return (
              <div
                key={r._id}
                className={`bg-card border rounded-lg p-3.5 shadow-sm space-y-3 transition-colors ${
                  isLow
                    ? "border-clay/40 bg-clay-light/5"
                    : "border-line"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-medium text-sm text-ink leading-tight">
                        {r.name}
                      </h3>
                      {r.sku && (
                        <span className="text-[10px] text-muted font-mono">
                          ({r.sku})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="muted">{r.type}</Badge>
                      <span className="text-xs font-mono text-ink font-medium">
                        {formatMoney(r.retailPrice)}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-medium ${
                        isLow
                          ? "bg-clay text-white"
                          : "bg-success-light text-success-dark"
                      }`}
                    >
                      {isLow && <AlertTriangle size={12} />}
                      {stock} in stock
                    </span>
                  </div>
                </div>

                {r.colors?.length > 0 && (
                  <div className="rounded-md space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {r.colors.map((c) => (
                        <div
                          key={c.name}
                          className="flex items-center gap-1 bg-card border border-line px-2 py-1 rounded text-xs text-ink"
                        >
                          <span className="font-medium">{c.name}:</span>
                          <span className="font-mono text-muted">
                            {getColorStockForLocation(r, c.name, locationId)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-line/60 text-xs text-muted">
                  <span className="text-[11px] font-mono">
                    Value:
                    <span className="margin-left-1 top-0.5 relative text-ink">
                      {formatMoney(stock * r.retailPrice)}
                    </span>
                  </span>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => openTransferModal(r)}
                      className="flex items-center gap-1 hover:text-moss-dark transition-colors"
                      title="Transfer stock"
                    >
                      <ArrowLeftRight size={13} />
                    </button>
                    <button
                      onClick={() => openHistory(r)}
                      className="flex items-center gap-1 hover:text-ink transition-colors"
                    >
                      <History size={13} />
                    </button>
                    <button
                      onClick={() => startEdit(r)}
                      className="flex items-center gap-1 hover:text-moss-dark transition-colors"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => handleDelete(r._id)}
                      className="flex items-center gap-1 hover:text-clay transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {filteredProducts.length === 0 && (
            <div className="py-12 text-center text-sm text-muted bg-card rounded-lg border border-line">
              No products match your filters.
            </div>
          )}
        </div>
      </div>

      {/* DESKTOP TABLE VIEW */}
      <div className="hidden md:block w-full overflow-x-auto min-w-full">
        <DataTable
          columns={columns}
          rows={filteredProducts}
          searchValue={search}
          onSearchChange={setSearch}
          onRowDoubleClick={startEdit}
          searchPlaceholder="Search name or SKU…"
          filters={
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="text-sm bg-paper rounded-md border border-line px-3 py-1.5"
              >
                <option value="">All types</option>
                {types.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="text-sm bg-paper rounded-md border border-line px-3 py-1.5"
              >
                <option value="">All locations</option>
                {locations.map((loc) => (
                  <option key={loc._id} value={loc._id}>
                    {loc.name}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => setLowStockOnly(e.target.checked)}
                  className="accent-clay"
                />
                Low stock only
              </label>
            </div>
          }
          page={1}
          pages={1}
          onPageChange={() => {}}
          emptyLabel="No products match your filters."
        />
      </div>

      {/* TRANSFER MODAL */}
      {transferProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-sm px-4"
          onClick={() => setTransferProduct(null)}
        >
          <div
            className="bg-card w-full max-w-md rounded-lg border border-line p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <p className="font-display text-lg text-ink">Transfer Stock</p>
                <p className="text-xs text-muted">{transferProduct.name}</p>
              </div>
              <button
                onClick={() => setTransferProduct(null)}
                className="text-muted hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleTransferSubmit} className="space-y-3">
              {transferProduct.colors?.length > 0 && (
                <label className="block text-xs text-muted space-y-1">
                  Colour variant
                  <select
                    value={transferForm.color}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, color: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
                  >
                    {transferProduct.colors.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.stock} in stock)
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-muted space-y-1">
                  From Location
                  <select
                    required
                    value={transferForm.fromLocationId}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        fromLocationId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
                  >
                    <option value="">Select source…</option>
                    {locations.map((loc) => (
                      <option key={loc._id} value={loc._id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs text-muted space-y-1">
                  To Location
                  <select
                    required
                    value={transferForm.toLocationId}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        toLocationId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
                  >
                    <option value="">Select target…</option>
                    {locations.map((loc) => (
                      <option key={loc._id} value={loc._id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs text-muted space-y-1">
                Quantity
                <input
                  required
                  type="number"
                  min="1"
                  value={transferForm.quantity}
                  onChange={(e) =>
                    setTransferForm({
                      ...transferForm,
                      quantity: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
                />
              </label>

              <label className="block text-xs text-muted space-y-1">
                Notes (optional)
                <input
                  type="text"
                  placeholder="e.g. Replenishing store display"
                  value={transferForm.notes}
                  onChange={(e) =>
                    setTransferForm({ ...transferForm, notes: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-ink"
                />
              </label>

              <button
                disabled={transferring}
                className="w-full bg-moss text-white text-sm rounded-md py-2 font-medium hover:bg-moss-dark disabled:opacity-50 transition-colors"
              >
                {transferring ? "Transferring…" : "Confirm Transfer"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HISTORY MODAL */}
      {historyFor && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 backdrop-blur-sm px-0 sm:px-4"
          onClick={() => setHistoryFor(null)}
        >
          <div
            className="bg-card w-full sm:max-w-lg sm:rounded-lg rounded-t-lg border border-line max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <div>
                <p className="font-display text-lg text-ink">
                  Stock change history
                </p>
                <p className="text-xs text-muted mt-0.5">{historyFor.name}</p>
              </div>
              <button
                onClick={() => setHistoryFor(null)}
                className="text-muted hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-4">
              {historyLoading ? (
                <p className="text-sm text-muted flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" /> Loading…
                </p>
              ) : historyLogs.length === 0 ? (
                <p className="text-sm text-muted">
                  No manual stock changes logged yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {historyLogs.map((log) => (
                    <div
                      key={log._id}
                      className="border-b border-line pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-mono tabular text-ink">
                          {log.previousStock} → {log.newStock}
                        </span>
                        <span
                          className={`font-mono text-xs font-medium ${
                            log.delta >= 0 ? "text-success-dark" : "text-clay"
                          }`}
                        >
                          {log.delta >= 0 ? `+${log.delta}` : log.delta}
                        </span>
                      </div>
                      <p className="text-sm text-ink mt-1">{log.comment}</p>
                      <p className="text-xs text-muted mt-0.5">
                        {new Date(log.createdAt).toLocaleString()}
                      </p>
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
