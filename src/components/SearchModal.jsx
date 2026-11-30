import { useEffect, useRef, useState } from "react";
import { Search, X, Package, Receipt, ShoppingBag, Users, Repeat } from "lucide-react";
import { search } from "../api/search";
import { formatMoney } from "../utils/currency";

const normalizeSearchText = (val) =>
  String(val ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const compactSearchText = (val) => normalizeSearchText(val).replace(/\s+/g, "");

const buildQueryVariants = (rawQuery) => {
  const trimmed = String(rawQuery ?? "").trim();
  if (!trimmed) return [];

  const variants = new Set([trimmed]);
  const compact = compactSearchText(trimmed);

  // e.g. "a1562" -> "a-1562", "ord123" -> "ord-123"
  const alphaNumMatch = compact.match(/^([a-z]{1,6})(\d+)$/);
  if (alphaNumMatch) {
    variants.add(`${alphaNumMatch[1]}-${alphaNumMatch[2]}`);
    variants.add(`${alphaNumMatch[1].toUpperCase()}-${alphaNumMatch[2]}`);
  }

  return Array.from(variants);
};

const mergeSearchPayloads = (payloads) => {
  const mergeById = (key) => {
    const seen = new Set();
    const out = [];
    for (const payload of payloads) {
      for (const item of payload?.[key] || []) {
        const id = item?._id ?? JSON.stringify(item);
        if (!seen.has(id)) {
          seen.add(id);
          out.push(item);
        }
      }
    }
    return out;
  };

  return {
    products: mergeById("products"),
    sales: mergeById("sales"),
    purchases: mergeById("purchases"),
    contacts: mergeById("contacts"),
  };
};

const matchesNormalizedQuery = (record, rawQuery) => {
  const normQ = normalizeSearchText(rawQuery);
  const compQ = compactSearchText(rawQuery);
  if (!normQ && !compQ) return true;

  const tokens = normQ.split(" ").filter(Boolean);
  const haystackParts = [];

  const collect = (item) => {
    if (!item) return;
    if (typeof item === "string" || typeof item === "number") {
      haystackParts.push(String(item));
      return;
    }
    if (Array.isArray(item)) {
      item.forEach(collect);
      return;
    }
    if (typeof item === "object") {
      Object.values(item).forEach((v) => {
        if (v && typeof v === "object") {
          collect(v);
        } else if (typeof v === "string" || typeof v === "number") {
          haystackParts.push(String(v));
        }
      });
    }
  };

  collect(record);

  const combinedRaw = haystackParts.join(" ");
  const normHaystack = normalizeSearchText(combinedRaw);
  const compHaystack = compactSearchText(combinedRaw);

  const allTokensMatch = tokens.every((t) => normHaystack.includes(t));
  const compactMatches = compQ ? compHaystack.includes(compQ) : false;

  return allTokensMatch || compactMatches;
};

/**
 * A Cmd/Ctrl+K search palette. Fans a query out across products, sales,
 * expenses (purchases), and contacts, letting the user jump straight
 * to the matching record's page.
 */
export default function SearchModal({ open, onClose, onNavigate }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState({
    products: [],
    sales: [],
    purchases: [],
    contacts: [],
  });
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);
  const cacheRef = useRef(new Map());
  const inFlightRef = useRef(new Map());
  const 
  activeQueryKeyRef = useRef("");

  useEffect(() => {
    if (open) {
      setQ("");
      setResults({ products: [], sales: [], purchases: [], contacts: [] });
      activeQueryKeyRef.current = "";
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = q.trim();
    if (!open || !trimmed) {
      activeQueryKeyRef.current = "";
      setResults({ products: [], sales: [], purchases: [], contacts: [] });
      setLoading(false);
      return;
    }

    const normKey = normalizeSearchText(trimmed) || trimmed.toLowerCase();
    const compactKey = compactSearchText(trimmed);
    const cacheKey = compactKey || normKey;
    activeQueryKeyRef.current = cacheKey;

    const applyFiltered = (rawRes, term) => {
      const base = {
        products: rawRes.products || [],
        sales: rawRes.sales || [],
        purchases: rawRes.purchases || [],
        contacts: rawRes.contacts || [],
      };

      const filtered = {
        products: base.products.filter((item) => matchesNormalizedQuery(item, term)),
        sales: base.sales.filter((item) => matchesNormalizedQuery(item, term)),
        purchases: base.purchases.filter((item) => matchesNormalizedQuery(item, term)),
        contacts: base.contacts.filter((item) => matchesNormalizedQuery(item, term)),
      };

      const anyFiltered =
        filtered.products.length ||
        filtered.sales.length ||
        filtered.purchases.length ||
        filtered.contacts.length;

      setResults(anyFiltered ? filtered : base);
    };

    if (cacheRef.current.has(cacheKey)) {
      applyFiltered(cacheRef.current.get(cacheKey), trimmed);
      setLoading(false);
      return;
    }

    setLoading(true);

    const handle = setTimeout(() => {
      let promise = inFlightRef.current.get(cacheKey);
      if (!promise) {
        const variants = buildQueryVariants(trimmed);
        promise = Promise.all(variants.map((v) => search(v))).then((payloads) => {
          const merged = mergeSearchPayloads(payloads);
          cacheRef.current.set(cacheKey, merged);
          return merged;
        });
        inFlightRef.current.set(cacheKey, promise);
      }

      promise
        .then((res) => {
          if (activeQueryKeyRef.current !== cacheKey) return;
          applyFiltered(res || {}, trimmed);
        })
        .catch(() => {
          if (activeQueryKeyRef.current !== cacheKey) return;
          setResults({ products: [], sales: [], purchases: [], contacts: [] });
        })
        .finally(() => {
          inFlightRef.current.delete(cacheKey);
          if (activeQueryKeyRef.current === cacheKey) {
            setLoading(false);
          }
        });
    }, 350);

    return () => {
      clearTimeout(handle);
    };
  }, [q, open]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && open) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const go = (view, term, selectedItem) => {
    onNavigate(view, term, selectedItem);
    onClose();
  };

  const hasAny =
    results.products.length ||
    results.sales.length ||
    results.purchases.length ||
    results.contacts.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-ink/40"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-card border border-line rounded-lg shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line focus-within:ring-0 focus-within:border-line">
          <Search size={16} className="text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products, orders, bills, expenses, contacts…"
            className="flex-1 bg-transparent text-sm outline-none border-none ring-0 shadow-none focus:outline-none focus:ring-0 focus:border-none"
          />
          <button onClick={onClose} className="text-muted hover:text-ink">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[50vh] overflow-y-auto">
          {!q.trim() && (
            <p className="px-4 py-6 text-sm text-muted text-center">
              Start typing to search across inventory, sales, bills, expenses, and contacts.
            </p>
          )}
          {q.trim() && !loading && !hasAny && (
            <p className="px-4 py-6 text-sm text-muted text-center">
              No matches for "{q}".
            </p>
          )}

          {results.products.length > 0 && (
            <ResultGroup label="Products" icon={Package}>
              {results.products.map((p) => (
                <ResultRow
                  key={p._id}
                  title={p.name}
                  subtitle={`${p.sku || "No SKU"} · ${p.currentStock} in stock`}
                  trailing={formatMoney(p.retailPrice)}
                  onClick={() => go("inventory", p.name, p)}
                />
              ))}
            </ResultGroup>
          )}

          {results.sales.length > 0 && (
            <ResultGroup label="Sales orders" icon={Receipt}>
              {results.sales.map((s) => {
                const isExchange = /exchange/i.test(
                  `${s.notes || ""} ${s.invoiceRemarks || ""} ${s.orderId || ""}`
                );
                const titleText = s.pointOfContact
                  ? `${s.orderId} — ${s.pointOfContact}`
                  : s.orderId;

                const productLabel = s.product?.name || "—";

                const billBadge = s.billNo ? `Bill #${s.billNo}` : null;
                const subtitleText = [
                  billBadge,
                  productLabel,
                  s.status,
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <ResultRow
                    key={s._id}
                    title={
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className="truncate">{titleText}</span>
                        {isExchange && (
                          <Repeat
                            size={13}
                            className="text-moss shrink-0"
                            title="Exchanged order"
                            aria-label="Exchanged order"
                          />
                        )}
                      </span>
                    }
                    subtitle={subtitleText}
                    trailing={formatMoney(s.grandTotal ?? s.lineTotal)}
                    onClick={() => go("sales", s.orderId || s.billNo || q.trim(), s)}
                  />
                );
              })}
            </ResultGroup>
          )}

          {results.purchases.length > 0 && (
            <ResultGroup label="Expenses" icon={ShoppingBag}>
              {results.purchases.map((p) => (
                <ResultRow
                  key={p._id}
                  title={p.productName}
                  subtitle={`${p.supplier || p.category} · ${p.status}${
                    p.tags?.length ? ` · ${p.tags.join(", ")}` : ""
                  }`}
                  trailing={formatMoney(p.cost)}
                  onClick={() => go("expenses", q.trim(), p)}
                />
              ))}
            </ResultGroup>
          )}

          {results.contacts.length > 0 && (
            <ResultGroup label="Contacts & Suppliers" icon={Users}>
              {results.contacts.map((c) => {
                const contactDetails = [c.phone, c.email].filter(Boolean).join(" · ");

                return (
                  <ResultRow
                    key={c._id}
                    title={c.name}
                    subtitle={contactDetails || "No contact info"}
                    onClick={() => go("contacts", c.name, c)}
                  />
                );
              })}
            </ResultGroup>
          )}
        </div>

        <div className="px-4 py-2 border-t border-line text-[11px] text-muted flex items-center justify-between">
          <span>Enter a search term to jump straight to a record</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}

function ResultGroup({ label, icon: Icon, children }) {
  return (
    <div className="py-1">
      <p className="px-4 pt-2 pb-1 text-[11px] uppercase tracking-wide text-muted flex items-center gap-1.5">
        <Icon size={11} /> {label}
      </p>
      {children}
    </div>
  );
}

function ResultRow({ title, subtitle, trailing, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center justify-between px-4 py-2 text-left hover:bg-paper transition-colors"
    >
      <div className="min-w-0">
        <p className="text-sm text-ink truncate">{title}</p>
        <p className="text-xs text-muted truncate">{subtitle}</p>
      </div>
      {trailing && (
        <span className="font-mono text-xs tabular text-muted shrink-0 ml-3">
          {trailing}
        </span>
      )}
    </button>
  );
}




