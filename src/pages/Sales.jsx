import { useEffect, useState, useCallback, useMemo, useRef } from "react";

import {
  fetchSales,
  createSale,
  createBatchSales,
  updateSale,
  deleteSale,
  salesExportUrl,
  fetchSaleLogs,
} from "../api/sales";
import api from "../api/client";
import { fetchProducts } from "../api/products";
import { fetchLocations } from "../api/locations";
import { fetchBusinessProfile } from "../api/businessProfile";
import DataTable from "../components/DataTable";
import { focusNextOnEnter } from "../utils/formNav";
import { formatDate, todayStr } from "../utils/dateFmt";
import { formatMoney, formatMoneyText } from "../utils/currency";
import {
  fetchAndSyncBusinessProfile,
  getBusinessProfile,
  printInvoice,
  printThermalInvoice,
  downloadThermalPng,
  downloadThermalPdf,
  buildThermalReceiptData,
  buildThermalBarcodeMarkup,
  formatLabelMoneyText,
  baseOrderId,
} from "../utils/billing";
import {
  Plus,
  Trash2,
  Pencil,
  X,
  FileDown,
  Printer,
  ChevronDown,
  Truck,
  LucideReceiptText,
  Repeat,
  History,
  Download,
  Search,
} from "lucide-react";

// Tone mappings (including Returning status for items on transit back to warehouse)
const STATUS_TONE = {
  "In progress": "bg-sky-light text-sky",
  Packed: "bg-amber-light text-amber",
  Transit: "bg-amber-light text-amber",
  Delivered: "bg-success-light text-success-dark",
  Returning: "bg-amber-light text-amber",
  Returned: "bg-clay-light text-clay",
  Damaged: "bg-rose-light text-rose",
};

const PAYMENT_TONE = {
  Paid: "bg-success-light text-success-dark",
  COD: "bg-amber-light text-amber",
  Unpaid: "bg-rose-light text-rose",
};

const STATUSES = ["In progress", "Packed", "Transit", "Delivered", "Returning", "Returned", "Damaged"];

const PAID_STATUSES = ["COD", "Paid", "Unpaid"];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const resolvePanNo = (profile) => {
  if (!profile || typeof profile !== "object") return "";
  return String(
    profile.panNo ??
      profile.panNumber ??
      profile.pan_no ??
      profile.pan ??
      profile.vatPan ??
      profile.taxId ??
      profile.data?.panNo ??
      profile.data?.panNumber ??
      profile.data?.pan ??
      "",
  ).trim();
};

const normalizeProfilePan = (profile) => {
  if (!profile || typeof profile !== "object") return profile;
  const resolvedPan = resolvePanNo(profile);
  return {
    ...profile,
    panNo: resolvedPan || profile.panNo || "",
  };
};

// Nepali fiscal year runs Shrawan 1 (~July 17) to Ashadh end (~July 16 next year)
const getFiscalYearMeta = (dateInput) => {
  const d = dateInput ? new Date(dateInput) : new Date();
  const baseDate = Number.isNaN(d.getTime()) ? new Date() : d;

  const year = baseDate.getFullYear();
  const month = baseDate.getMonth() + 1;
  const day = baseDate.getDate();

  const afterShrawanStart = month > 7 || (month === 7 && day >= 17);
  const fyStartAdYear = afterShrawanStart ? year : year - 1;
  const bsYear = afterShrawanStart ? year + 57 : year + 56;
  const fyStartBs = afterShrawanStart ? bsYear : bsYear - 1;
  const fyEndBs = fyStartBs + 1;

  return {
    fyLabel: `${String(fyStartBs).slice(-2)}/${String(fyEndBs).slice(-2)}`,
    fyStartDate: `${fyStartAdYear}-07-17`,
  };
};

const makeEmptyLine = () => ({
  product: "",
  color: "",
  quantity: 1,
  unitPrice: "",
  lineTotal: "",
  priceTouched: false,
});

const DELIVERY_PARTNER_DEFAULTS = [
  "Upaya",
  "Pathao",
  "Indrive",
  "Yango",
  "Fabbud",
  "Self",
];

const makeEmptyOrderForm = () => ({
  orderId: "",
  billNo: "",
  billIssued: false,
  status: "In progress",
  paidStatus: "COD",
  pointOfContact: "",
  customerPhone: "",
  orderDate: todayStr(),
  location: "",
  notes: "",
  invoiceRemarks: "",
  deliveryPartner: "",
  deliveryFeeCharged: "",
  deliveryCost: "",
});

function SearchableProductSelect({
  products,
  value,
  onChange,
  placeholder = "Select product…",
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const indexedProducts = useMemo(
    () =>
      products.map((p) => ({
        product: p,
        searchText: `${p.name || ""} ${p.sku || ""} ${(p.colors || [])
          .map((c) => c.name)
          .join(" ")}`.toLowerCase(),
      })),
    [products],
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p._id === value) || null,
    [products, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return indexedProducts.slice(0, 60);
    const terms = q.split(/\s+/);
    const out = [];
    for (let i = 0; i < indexedProducts.length; i++) {
      const item = indexedProducts[i];
      if (terms.every((t) => item.searchText.includes(t))) {
        out.push(item);
        if (out.length >= 60) break;
      }
    }
    return out;
  }, [indexedProducts, query]);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [open]);

  const openMenu = () => {
    setQuery("");
    setActiveIdx(0);
    setOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const selectProduct = (id) => {
    onChange(id);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative col-span-2 sm:col-span-1">
      <input
        type="text"
        required
        tabIndex={-1}
        value={value || ""}
        onChange={() => {}}
        aria-hidden="true"
        className="sr-only"
      />

      <button
        type="button"
        onClick={openMenu}
        className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-left flex items-center justify-between gap-2 focus:outline-none focus:border-moss"
      >
        <span className={`truncate ${selectedProduct ? "text-ink" : "text-muted"}`}>
          {selectedProduct
            ? `${selectedProduct.name} — ${selectedProduct.currentStock} total stock`
            : placeholder}
        </span>
        <ChevronDown size={14} className="text-muted shrink-0" />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[240px] rounded-md border border-line bg-paper shadow-md overflow-hidden">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 border-b border-line bg-card">
            <Search size={13} className="text-muted shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIdx((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIdx((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter" && filtered[activeIdx]) {
                  e.preventDefault();
                  selectProduct(filtered[activeIdx].product._id);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setOpen(false);
                }
              }}
              placeholder="Search product…"
              className="w-full text-xs bg-transparent text-ink focus:outline-none"
            />
          </div>

          <div className="max-h-56 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-muted">No matching products</div>
            ) : (
              filtered.map(({ product: p }, idx) => {
                const isSelected = p._id === value;
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={p._id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => selectProduct(p._id)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 border-b border-line/50 last:border-b-0 ${
                      isActive ? "bg-moss-light/40 text-ink" : "text-ink hover:bg-card"
                    } ${isSelected ? "font-semibold" : ""}`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="text-[11px] text-muted shrink-0">
                      {p.currentStock} stock
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PrintBillModal({ group, onClose }) {
  const [mode, setMode] = useState("thermal"); // "normal" | "thermal"
  const [paperWidthMm, setPaperWidthMm] = useState(50);
  const [paperHeightMm, setPaperHeightMm] = useState(120);
  const [exporting, setExporting] = useState(null); // "png" | "pdf" | null
  const [profile, setProfile] = useState(() =>
    normalizeProfilePan(getBusinessProfile()),
  );

  useEffect(() => {
    let active = true;
    const currentLogo = (profile?.logoUrl || "").trim();
    if (currentLogo) {
      const preload = new Image();
      preload.decoding = "sync";
      preload.src = currentLogo;
    }

    fetchAndSyncBusinessProfile()
      .then((latest) => {
        if (!active || !latest) return;
        const normalized = normalizeProfilePan(latest);
        if (normalized?.logoUrl) {
          const img = new Image();
          img.decoding = "sync";
          img.src = normalized.logoUrl;
        }
        setProfile((prev) => {
          const merged = normalizeProfilePan({ ...prev, ...normalized });
          return JSON.stringify(prev) === JSON.stringify(merged) ? prev : merged;
        });
      })
      .catch(() => {});

    fetchBusinessProfile()
      .then((apiProfile) => {
        if (!active || !apiProfile) return;
        setProfile((prev) => {
          const merged = normalizeProfilePan({ ...prev, ...apiProfile });
          return JSON.stringify(prev) === JSON.stringify(merged) ? prev : merged;
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const mmWidth = Math.max(48, Number(paperWidthMm) || 50);
  const mmHeight = Math.max(40, Number(paperHeightMm) || 120);

  const thermalGroup = useMemo(() => {
    return {
      ...group,
      paperWidthMm: mmWidth,
      paperHeightMm: mmHeight,
      thermalSize: `${mmWidth}x${mmHeight}mm`,
    };
  }, [group, mmWidth, mmHeight]);

  const receipt = useMemo(() => {
    const data = buildThermalReceiptData(thermalGroup, profile);
    return {
      ...data,
      panNo: resolvePanNo(profile) || data.panNo || "",
    };
  }, [thermalGroup, profile]);

  const handleDownloadPng = async () => {
    if (exporting) return;
    setExporting("png");
    try {
      await downloadThermalPng(thermalGroup, profile, mmWidth, mmHeight);
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (exporting) return;
    setExporting("pdf");
    try {
      await downloadThermalPdf(thermalGroup, profile, mmWidth, mmHeight);
    } finally {
      setExporting(null);
    }
  };

  const handlePrint = () => {
    if (mode === "normal") {
      printInvoice(group);
    } else {
      printThermalInvoice(thermalGroup, profile, mmWidth, mmHeight);
    }
  };

  const previewWidthPx = Math.min(340, Math.max(190, mmWidth * 3.8));
  const previewMinHeightPx = Math.round(previewWidthPx * (mmHeight / mmWidth));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 px-0 sm:px-4"
      onClick={onClose}
    >
      <div
        className="bg-card w-full sm:max-w-lg sm:rounded-lg rounded-t-lg border border-line max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <p className="font-display text-lg text-ink">
            Print Bill — {baseOrderId(group.primary.orderId) || "Order"}
          </p>
          <button onClick={onClose} className="text-muted hover:text-ink">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("normal")}
              className={`py-2 px-3 text-sm rounded-md border transition-colors ${
                mode === "normal"
                  ? "border-moss bg-moss-light/40 text-ink font-medium"
                  : "border-line bg-paper text-muted hover:text-ink"
              }`}
            >
              Normal print (A4)
            </button>
            <button
              type="button"
              onClick={() => setMode("thermal")}
              className={`py-2 px-3 text-sm rounded-md border transition-colors ${
                mode === "thermal"
                  ? "border-moss bg-moss-light/40 text-ink font-medium"
                  : "border-line bg-paper text-muted hover:text-ink"
              }`}
            >
              Thermal print
            </button>
          </div>

          {mode === "thermal" && (
            <>
              {/* Paper Size Controls (Width × Length) */}
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wide text-muted">
                  Thermal paper size ({mmWidth}×{mmHeight}mm)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="48"
                    step="1"
                    value={paperWidthMm}
                    onChange={(e) => setPaperWidthMm(e.target.value)}
                    className="w-20 px-2.5 py-1.5 text-sm bg-paper rounded-md border border-line"
                    aria-label="Thermal paper width in mm"
                  />
                  <span className="text-sm text-muted">×</span>
                  <input
                    type="number"
                    min="40"
                    step="1"
                    value={paperHeightMm}
                    onChange={(e) => setPaperHeightMm(e.target.value)}
                    className="w-24 px-2.5 py-1.5 text-sm bg-paper rounded-md border border-line"
                    aria-label="Thermal paper length in mm"
                  />
                  <span className="text-sm text-muted">mm</span>
                  {[
                    { w: 50, h: 120, label: "50×120" },
                    { w: 58, h: 120, label: "58×120" },
                    { w: 80, h: 150, label: "80×150" },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setPaperWidthMm(preset.w);
                        setPaperHeightMm(preset.h);
                      }}
                      className={`text-[11px] px-2.5 py-1 rounded border transition-colors ${
                        mmWidth === preset.w && mmHeight === preset.h
                          ? "border-moss bg-moss-light/40 text-ink font-medium"
                          : "border-line bg-paper text-muted hover:text-ink"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Thermal Preview (aligned to printThermalInvoice) */}
              <div className="bg-paper border border-line rounded-md p-3 flex justify-center overflow-x-auto">
                <div
                  className="bg-[#f7f5f0] text-[#111] border border-gray-300 shadow-sm shrink-0"
                  style={{
                    width: `${previewWidthPx}px`,
                    minHeight: `${previewMinHeightPx}px`,
                    padding: "4mm 3.5mm",
                  }}
                >
                  {receipt.logoUrl && (
                    <img
                      src={receipt.logoUrl}
                      alt=""
                      decoding="sync"
                      className="w-[28mm] max-w-full h-auto object-contain block mx-auto mb-1.5"
                    />
                  )}
                  <div className="text-center text-xs font-bold text-[#222] mt-0.5">
                    {receipt.upperCompany}
                  </div>
                  {receipt.address && (
                    <div className="text-center text-[10px] leading-snug mt-0.5">
                      {receipt.address}
                    </div>
                  )}
                  {(receipt.phone || receipt.panNo) && (
                    <div className="text-center text-[10px] leading-snug mt-0.5">
                      {[
                        receipt.phone ? `Tel: ${receipt.phone}` : "",
                        receipt.panNo ? `PAN: ${receipt.panNo}` : "",
                      ]
                        .filter(Boolean)
                        .join(" | ")}
                    </div>
                  )}
                  {receipt.email && (
                    <div className="text-center text-[10px] leading-snug mt-0.5">
                      {receipt.email}
                    </div>
                  )}

                  <div className="border-t border-dashed border-[#555] my-2" />
                  <div className="text-center text-xs font-extrabold mb-1">
                    SALES INVOICE
                  </div>
                  <div className="text-[10px] leading-relaxed">
                    {[
                      receipt.billNo ? `Bill No.: ${receipt.billNo}` : "",
                      `Date: ${receipt.dateText}`,
                    ]
                      .filter(Boolean)
                      .join(" | ")}
                  </div>
                  {receipt.cleanOrderId && (
                    <div className="text-[10px] leading-relaxed">
                      Order No: {receipt.cleanOrderId}
                    </div>
                  )}

                  <div className="border-t border-dashed border-[#555] my-2" />
                  <div className="text-[10px] font-bold leading-relaxed">
                    CUSTOMER DETAILS:
                  </div>
                  <div className="text-[10px] leading-relaxed">
                    Name: {receipt.customerName}
                  </div>
                  {receipt.customerPhone && (
                    <div className="text-[10px] leading-relaxed">
                      Phone: {receipt.customerPhone}
                    </div>
                  )}

                  <div className="border-t border-dashed border-[#555] my-2" />
                  <div className="flex gap-1 text-[9px] font-bold">
                    <span className="w-[6%]">#</span>
                    <span className="w-[44%]">ITEM</span>
                    <span className="w-[10%] text-center">QTY</span>
                    <span className="w-[20%] text-right">RATE</span>
                    <span className="w-[20%] text-right">AMT</span>
                  </div>
                  <div className="border-t border-dashed border-[#555] my-1.5" />

                  {receipt.lines.map((item) => (
                    <div key={item.idx} className="flex gap-1 text-[9px] mb-1.5">
                      <span className="w-[6%]">{item.idx}</span>
                      <span className="w-[44%] break-words">
                        {item.name}
                        {item.color && (
                          <span className="block text-[#333]">
                            ({item.color})
                          </span>
                        )}
                      </span>
                      <span className="w-[10%] text-center">{item.qty}</span>
                      <span className="w-[20%] text-right">
                        {formatLabelMoneyText(item.displayRate)}
                      </span>
                      <span className="w-[20%] text-right">
                        {formatLabelMoneyText(item.displayAmount)}
                      </span>
                    </div>
                  ))}

                  <div className="border-t border-dashed border-[#555] my-2" />
                  <div className="space-y-1 text-[10px]">
                    <div className="flex justify-between">
                      <span>Subtotal:</span>
                      <span>{formatMoneyText(receipt.subtotalValue)}</span>
                    </div>
                    {receipt.discountValue > 0 && (
                      <div className="flex justify-between">
                        <span>Discount:</span>
                        <span>-{formatMoneyText(receipt.discountValue)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Delivery Charge:</span>
                      <span>{formatMoneyText(receipt.deliveryFee)}</span>
                    </div>
                    <div className="flex justify-between font-extrabold text-xs">
                      <span>GRAND TOTAL:</span>
                      <span>{formatMoneyText(receipt.grandTotalValue)}</span>
                    </div>
                  </div>

                  <div className="border-t border-dashed border-[#555] my-2" />
                  <div className="flex justify-end mt-6 mb-2">
                    <div className="w-[45%] text-right text-[10px] border-b border-[#333] pb-3">
                      Signature:
                    </div>
                  </div>
                  <div className="border-t border-dashed border-[#555] my-2" />
                  <div className="text-center text-[10px] my-2">
                    {receipt.invoiceNote}
                  </div>
                  {receipt.cleanOrderId && (
                    <>
                      <div
                        className="w-[62%] h-[11mm] mx-auto my-2"
                        dangerouslySetInnerHTML={{
                          __html: buildThermalBarcodeMarkup(receipt.cleanOrderId),
                        }}
                      />
                      <div className="text-center text-[10px] mt-1">
                        {receipt.cleanOrderId}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-line flex flex-wrap items-center gap-2">
          {mode === "thermal" && (
            <>
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={exporting !== null}
                className="flex-1 min-w-[100px] flex items-center justify-center gap-1.5 py-2.5 px-3 text-sm font-medium rounded-md border border-line bg-paper text-ink hover:border-moss hover:text-moss-dark disabled:opacity-50 transition-colors"
              >
                <Download size={15} />
                {exporting === "png" ? "Saving…" : "PNG"}
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exporting !== null}
                className="flex-1 min-w-[100px] flex items-center justify-center gap-1.5 py-2.5 px-3 text-sm font-medium rounded-md border border-line bg-paper text-ink hover:border-moss hover:text-moss-dark disabled:opacity-50 transition-colors"
              >
                <Download size={15} />
                {exporting === "pdf" ? "Saving…" : "PDF"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handlePrint}
            disabled={exporting !== null}
            className="flex-[1.4] min-w-[140px] flex items-center justify-center gap-2 bg-moss text-white text-sm font-medium py-2.5 px-3 rounded-md hover:bg-moss-dark disabled:opacity-50 transition-colors"
          >
            <Printer size={15} />
            Print
          </button>
        </div>
      </div>
    </div>
  );
}
export default function Sales({
  initialSearch,
  initialStatus,
  navState,
  openFormOnLoad,
  selectedSearchResult,
}) {
  const [sales, setSales] = useState([]);
  const [fySales, setFySales] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [defaultLocation, setDefaultLocation] = useState(null);
  const [returnDeliveryMultiplier, setReturnDeliveryMultiplier] = useState(0.5);

  const [search, setSearch] = useState(initialSearch || "");
  const [status, setStatus] = useState(navState?.status ?? initialStatus ?? "");

  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  const [showForm, setShowForm] = useState(!!openFormOnLoad);
  const [editingGroup, setEditingGroup] = useState(null);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [orderForm, setOrderForm] = useState(makeEmptyOrderForm);

  const [lines, setLines] = useState([makeEmptyLine()]);

  const [orderDiscount, setOrderDiscount] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [showInvoiceRemarks, setShowInvoiceRemarks] = useState(false);

  const [deliveryPartners, setDeliveryPartners] = useState(
    DELIVERY_PARTNER_DEFAULTS,
  );

  const [deliveryMenuOpen, setDeliveryMenuOpen] = useState(false);

  // ---------------------------------------------------------
  // PRINT MODAL STATE
  // ---------------------------------------------------------
  const [printGroup, setPrintGroup] = useState(null);

  // ---------------------------------------------------------
  // AUDIT LOGS MODAL STATE
  // ---------------------------------------------------------
  const [activeLogs, setActiveLogs] = useState([]);
  const [logsModalOpen, setLogsModalOpen] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // ---------------------------------------------------------
  // BULK SELECTION
  // ---------------------------------------------------------

  const [selectedOrders, setSelectedOrders] = useState(new Set());

  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkUpdating, setBulkUpdating] = useState(false);

  const innerScrollRef = useRef(null);
  const desktopTableRef = useRef(null);
  const didMountPageRef = useRef(false);

  useEffect(() => {
    setSearch(initialSearch || "");
    setPage(1);
  }, [initialSearch]);

  useEffect(() => {
    const nextStatus = navState?.status ?? initialStatus;
    if (nextStatus !== undefined) {
      setStatus(nextStatus || "");
      setPage(1);
    }
  }, [initialStatus, navState]);

  useEffect(() => {
    if (!didMountPageRef.current) {
      didMountPageRef.current = true;
      return;
    }

    window.scrollTo({ top: 0, behavior: "smooth" });

    if (desktopTableRef.current) {
      desktopTableRef.current.scrollTop = 0;
      const innerTableScroll = desktopTableRef.current.querySelector(
        ".overflow-y-auto, .overflow-auto",
      );
      if (innerTableScroll) {
        innerTableScroll.scrollTop = 0;
      }
    }
  }, [page]);

  // ---------------------------------------------------------
  // LOAD SALES, PRODUCTS & LOCATIONS
  // ---------------------------------------------------------

  const loadProducts = useCallback(() => {
    fetchProducts().then(setProducts).catch(() => {});
  }, []);

  const load = useCallback(() => {
    fetchSales({
      search,
      status,
      page,
      limit: 25,
      from: fromDate,
      to: toDate,
    }).then((res) => {
      const sorted = [...(res.data || [])].sort((a, b) => {
        const dateA = new Date(a.orderDate || 0).getTime();
        const dateB = new Date(b.orderDate || 0).getTime();
        if (dateB !== dateA) return dateB - dateA;

        const createdA = new Date(a.createdAt || 0).getTime();
        const createdB = new Date(b.createdAt || 0).getTime();
        return createdB - createdA;
      });

      setSales(sorted);
      setPages(res.pages || 1);
    });
  }, [search, status, page, fromDate, toDate]);

  const loadFiscalYearBills = useCallback((orderDateValue) => {
    const { fyStartDate } = getFiscalYearMeta(orderDateValue);
    fetchSales({
      from: fyStartDate,
      page: 1,
      limit: 5000,
    })
      .then((res) => {
        setFySales(res.data || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadProducts();
    fetchLocations().then((locs) => {
      setLocations(locs);
      const def = locs.find((l) => l.isDefault) || locs[0];
      setDefaultLocation(def);
      if (def) {
        setOrderForm((prev) => ({ ...prev, location: prev.location || def._id }));
      }
    });
    fetchBusinessProfile()
      .then((profileData) => {
        const mult = Number(profileData?.returnDeliveryMultiplier);
        if (!Number.isNaN(mult) && mult >= 0) {
          setReturnDeliveryMultiplier(mult);
        }
      })
      .catch(() => {});
  }, [loadProducts]);

  useEffect(() => {
    const stored = localStorage.getItem("zeno-delivery-partners");
    const parsed = stored ? JSON.parse(stored) : [];
    const merged = [
      ...new Set([
        ...DELIVERY_PARTNER_DEFAULTS,
        ...parsed,
        ...sales.map((s) => s.deliveryPartner).filter(Boolean),
      ]),
    ];
    setDeliveryPartners(merged);
  }, [sales]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (showForm && orderForm.billIssued) {
      loadFiscalYearBills(orderForm.orderDate);
    }
  }, [showForm, orderForm.billIssued, orderForm.orderDate, loadFiscalYearBills]);

  useEffect(() => {
    if (openFormOnLoad) {
      loadProducts();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [openFormOnLoad, loadProducts]);

  // ---------------------------------------------------------
  // EXPORT SALES SHEET (Authenticated Blob Download)
  // ---------------------------------------------------------

  const handleExportSales = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const url = salesExportUrl({
        status,
        from: fromDate,
        to: toDate,
        search,
      });
      const response = await api.get(url, { responseType: "blob" });

      const disposition = response.headers?.["content-disposition"] || "";
      const filenameMatch = disposition.match(/filename="?([^";\n]+)"?/i);
      const filename = filenameMatch?.[1] || `sales-export-${todayStr()}.xlsx`;

      const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = blobUrl;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      alert(
        err.response?.data?.message ||
          err.message ||
          "Failed to export sales sheet.",
      );
    } finally {
      setExporting(false);
    }
  };

  // ---------------------------------------------------------
  // FISCAL YEAR BILL SUGGESTION & DUPLICATE CHECK
  // ---------------------------------------------------------

  const suggestedBillNo = useMemo(() => {
    const { fyLabel } = getFiscalYearMeta(orderForm.orderDate);
    const prefix = `FY${fyLabel}-`;
    let maxSeq = 0;

    const allKnown = [...fySales, ...sales];
    const seenIds = new Set();

    for (const s of allKnown) {
      const id = s._id || `${s.orderId}-${s.billNo}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      if (!s.billNo) continue;
      if (getFiscalYearMeta(s.orderDate || s.createdAt).fyLabel !== fyLabel) continue;

      const match = String(s.billNo).toUpperCase().match(/(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!Number.isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }

    return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
  }, [fySales, sales, orderForm.orderDate]);

  const duplicateBillExists = useMemo(() => {
    const entered = (orderForm.billNo || "").trim().toUpperCase();
    if (!entered) return false;

    const editingOrderBase = editingGroup
      ? baseOrderId(editingGroup.primary.orderId)
      : null;

    const allKnown = [...fySales, ...sales];

    return allKnown.some((s) => {
      if (!s.billNo) return false;
      if (String(s.billNo).trim().toUpperCase() !== entered) return false;
      if (editingOrderBase && baseOrderId(s.orderId) === editingOrderBase) {
        return false;
      }
      return true;
    });
  }, [fySales, sales, orderForm.billNo, editingGroup]);

  // ---------------------------------------------------------
  // PRODUCT MAP & LOCATION STOCK HELPER
  // ---------------------------------------------------------

  const productById = useMemo(() => {
    const map = new Map();
    products.forEach((p) => {
      map.set(p._id, p);
    });
    return map;
  }, [products]);

  const stockFor = (product, colorName, locationId) => {
    if (!product) return null;
    const locId = locationId || orderForm.location || defaultLocation?._id;
    if (!locId) return product.currentStock;

    const locStocks = product.locationStocks || [];
    const match = locStocks.find(
      (ls) =>
        ls.location.toString() === locId.toString() &&
        (ls.color || "") === (colorName || "")
    );

    return match ? match.stock : 0;
  };

  // ---------------------------------------------------------
  // GROUP SALES
  // ---------------------------------------------------------

  const groupedSales = useMemo(() => {
    const map = new Map();

    for (const sale of sales) {
      const key = baseOrderId(sale.orderId) || sale._id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(sale);
    }

    return Array.from(map.entries())
      .map(([key, groupLines]) => {
        const primary =
          groupLines.find((l) => l.billNo) ||
          groupLines.find((l) => l.pointOfContact) ||
          groupLines[0];

        const deliveryLine =
          groupLines.find(
            (l) =>
              l.deliveryFeeCharged !== null &&
              l.deliveryFeeCharged !== undefined,
          ) ||
          groupLines.find((l) => l.deliveryCost) ||
          groupLines[0];

        return {
          key,
          primary,
          deliveryLine,
          lines: groupLines,
          lineTotal: groupLines.reduce((sum, l) => sum + (l.lineTotal || 0), 0),
          quantity: groupLines.reduce((sum, l) => sum + (l.quantity || 0), 0),
        };
      })
      .sort((a, b) => {
        const selectedId = selectedSearchResult?._id;
        const selectedOrderBase = selectedSearchResult?.orderId
          ? baseOrderId(selectedSearchResult.orderId)
          : "";

        const aIsSelected =
          Boolean(selectedId && a.lines.some((l) => l._id === selectedId)) ||
          Boolean(selectedOrderBase && a.key === selectedOrderBase);
        const bIsSelected =
          Boolean(selectedId && b.lines.some((l) => l._id === selectedId)) ||
          Boolean(selectedOrderBase && b.key === selectedOrderBase);

        if (aIsSelected && !bIsSelected) return -1;
        if (!aIsSelected && bIsSelected) return 1;

        const dateA = new Date(a.primary.orderDate || 0).getTime();
        const dateB = new Date(b.primary.orderDate || 0).getTime();
        if (dateB !== dateA) return dateB - dateA;

        const createdA = new Date(a.primary.createdAt || 0).getTime();
        const createdB = new Date(b.primary.createdAt || 0).getTime();
        return createdB - createdA;
      });
  }, [sales, selectedSearchResult]);

  // ---------------------------------------------------------
  // VIEW AUDIT LOGS HANDLER
  // ---------------------------------------------------------

  const handleViewLogs = async (group) => {
    const saleId = group.primary._id;
    if (!saleId) return;

    setLoadingLogs(true);
    setLogsModalOpen(true);
    try {
      const data = await fetchSaleLogs(saleId);
      setActiveLogs(data);
    } catch (err) {
      alert("Failed to load audit logs");
      setActiveLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  // ---------------------------------------------------------
  // KEEP SELECTION CLEAN
  // ---------------------------------------------------------

  useEffect(() => {
    setSelectedOrders((prev) => {
      const visibleKeys = new Set(groupedSales.map((group) => group.key));
      return new Set([...prev].filter((key) => visibleKeys.has(key)));
    });
  }, [groupedSales]);

  // ---------------------------------------------------------
  // SELECT / DESELECT ORDERS
  // ---------------------------------------------------------

  const toggleOrderSelection = (orderKey) => {
    setSelectedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderKey)) next.delete(orderKey);
      else next.add(orderKey);
      return next;
    });
  };

  const allVisibleSelected =
    groupedSales.length > 0 &&
    groupedSales.every((group) => selectedOrders.has(group.key));

  const someVisibleSelected = groupedSales.some((group) =>
    selectedOrders.has(group.key),
  );

  const toggleSelectAll = () => {
    setSelectedOrders((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        groupedSales.forEach((group) => next.delete(group.key));
      } else {
        groupedSales.forEach((group) => next.add(group.key));
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedOrders(new Set());
    setBulkStatus("");
  };

  // ---------------------------------------------------------
  // BULK STATUS CHANGE (Optimistic)
  // ---------------------------------------------------------

  const handleBulkStatusChange = async (newStatus) => {
    if (!newStatus || selectedOrders.size === 0) return;

    const selectedGroups = groupedSales.filter((group) =>
      selectedOrders.has(group.key),
    );
    if (!selectedGroups.length) return;

    const selectedCount = selectedGroups.length;
    const confirmed = window.confirm(
      `Change the status of ${selectedCount} selected ${
        selectedCount === 1 ? "order" : "orders"
      } to "${newStatus}"?`,
    );

    if (!confirmed) {
      setBulkStatus("");
      return;
    }

    setSales((prevSales) =>
      prevSales.map((s) => {
        const groupKey = baseOrderId(s.orderId) || s._id;
        if (selectedOrders.has(groupKey)) {
          return { ...s, status: newStatus };
        }
        return s;
      })
    );

    setBulkUpdating(true);
    try {
      const updates = selectedGroups.flatMap((group) =>
        group.lines.map((line) =>
          updateSale(line._id, { status: newStatus }),
        ),
      );

      await Promise.all(updates);
      setSelectedOrders(new Set());
      setBulkStatus("");
      load();
    } catch (err) {
      alert(
        err.response?.data?.message ||
          err.message ||
          "Failed to update orders.",
      );
      load();
    } finally {
      setBulkUpdating(false);
    }
  };

  // ---------------------------------------------------------
  // FORM CALCULATIONS
  // ---------------------------------------------------------

  const isDeliveryFeeGreyedOut =
    orderForm.status === "Returning" || orderForm.status === "Returned";

  const subtotal = useMemo(
    () => lines.reduce((sum, l) => sum + (Number(l.lineTotal) || 0), 0),
    [lines],
  );

  const finalProductTotal = Math.max(
    0,
    round2(subtotal - (Number(orderDiscount) || 0)),
  );

  const deliveryFeeNum =
    orderForm.deliveryFeeCharged === ""
      ? 0
      : Number(orderForm.deliveryFeeCharged);

  const grandTotal = round2(finalProductTotal + deliveryFeeNum);

  // ---------------------------------------------------------
  // LINE MANAGEMENT
  // ---------------------------------------------------------

  const updateLine = (i, patch) =>
    setLines((prev) =>
      prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)),
    );

  const handleLineProductChange = (i, productId) => {
    const product = productById.get(productId);

    updateLine(i, {
      product: productId,
      color: product?.colors?.length ? product.colors[0].name : "",
      unitPrice: product ? product.retailPrice : "",
      lineTotal: product
        ? product.retailPrice * (Number(lines[i].quantity) || 1)
        : "",
      priceTouched: false,
    });
  };

  const handleLineQuantityChange = (i, value) => {
    const line = lines[i];

    updateLine(i, {
      quantity: value,
      lineTotal: !line.priceTouched
        ? round2((Number(line.unitPrice) || 0) * (Number(value) || 0))
        : line.lineTotal,
    });
  };

  const addLine = () => setLines((prev) => [...prev, makeEmptyLine()]);

  const removeLine = (i) =>
    setLines((prev) => prev.filter((_, idx) => idx !== i));

  // ---------------------------------------------------------
  // INDIVIDUAL STATUS CHANGE (Optimistic & Instant)
  // ---------------------------------------------------------

  const handleStatusChange = async (group, newStatus) => {
    const isReturnStatus = newStatus === "Returning" || newStatus === "Returned";
    const baseDeliveryCost = Number(group.deliveryLine?.deliveryCost) || 0;
    const computedReturnDeliveryCost = isReturnStatus
      ? round2(baseDeliveryCost * (Number(returnDeliveryMultiplier) || 0))
      : undefined;

    setSales((prevSales) =>
      prevSales.map((s) => {
        const groupKey = baseOrderId(s.orderId) || s._id;
        if (groupKey === group.key) {
          return {
            ...s,
            status: newStatus,
            ...(isReturnStatus && s._id === group.deliveryLine?._id
              ? {
                  deliveryFeeCharged: 0,
                  deliveryCost: computedReturnDeliveryCost,
                }
              : {}),
          };
        }
        return s;
      })
    );

    try {
      await Promise.all(
        group.lines.map((l) =>
          updateSale(l._id, {
            status: newStatus,
            ...(isReturnStatus && l._id === group.deliveryLine?._id
              ? {
                  deliveryFeeCharged: 0,
                  deliveryCost: computedReturnDeliveryCost,
                }
              : {}),
          }),
        ),
      );
    } catch (err) {
      alert("Failed to update status on server.");
      load();
    }
  };

  const handlePaidStatusChange = async (group, newPaidStatus) => {
    setSales((prevSales) =>
      prevSales.map((s) => {
        const groupKey = baseOrderId(s.orderId) || s._id;
        if (groupKey === group.key) {
          return { ...s, paidStatus: newPaidStatus };
        }
        return s;
      })
    );

    try {
      await Promise.all(
        group.lines.map((l) =>
          updateSale(l._id, { paidStatus: newPaidStatus }),
        ),
      );
    } catch (err) {
      alert("Failed to update payment status on server.");
      load();
    }
  };

  // ---------------------------------------------------------
  // DELETE
  // ---------------------------------------------------------

  const handleDelete = async (group) => {
    const label =
      group.lines.length > 1
        ? `all ${group.lines.length} lines of this order`
        : "this order";

    if (
      !confirm(
        `Delete ${label}? This will restock inventory for anything not Returned/Returning.`,
      )
    ) {
      return;
    }

    await Promise.all(group.lines.map((l) => deleteSale(l._id)));

    setSelectedOrders((prev) => {
      const next = new Set(prev);
      next.delete(group.key);
      return next;
    });

    load();
    loadProducts();
  };

  // ---------------------------------------------------------
  // EDIT
  // ---------------------------------------------------------

  const startEdit = (group) => {
    loadProducts();
    setEditingGroup(group);
    setOrderDiscount("");

    const billSource = group.lines.find((line) => line.billNo) || group.primary;

    const rawDate = group.primary.orderDate || todayStr();
    const formattedDate = rawDate.includes("T")
      ? rawDate.split("T")[0]
      : rawDate;

    const orderLocationId = group.primary.location?._id || group.primary.location || defaultLocation?._id || "";

    setOrderForm({
      orderId: baseOrderId(group.primary.orderId),
      billNo: billSource.billNo || "",
      billIssued: Boolean(billSource.billNo || billSource.billIssued),
      status: group.primary.status,
      paidStatus: group.primary.paidStatus,
      pointOfContact: group.primary.pointOfContact || "",
      customerPhone: group.primary.customerPhone || "",
      orderDate: formattedDate,
      location: orderLocationId,
      notes: group.primary.notes || "",
      invoiceRemarks: group.primary.invoiceRemarks || "",
      deliveryPartner: group.deliveryLine?.deliveryPartner || "",
      deliveryFeeCharged:
        group.deliveryLine?.deliveryFeeCharged === null ||
        group.deliveryLine?.deliveryFeeCharged === undefined
          ? ""
          : group.deliveryLine.deliveryFeeCharged,
      deliveryCost: group.deliveryLine?.deliveryCost || "",
    });

    setShowInvoiceRemarks(Boolean(group.primary.invoiceRemarks));

    setLines(
      group.lines.map((l) => ({
        _id: l._id,
        product: l.product?._id || l.product || "",
        color: l.color || "",
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        lineTotal: l.lineTotal,
        priceTouched: true,
      })),
    );

    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ---------------------------------------------------------
  // EXCHANGE WORKFLOW (1-Click Shortcut)
  // ---------------------------------------------------------

  const handleExchange = async (group) => {
    const customerName = group.primary.pointOfContact || "";
    const customerPhone = group.primary.customerPhone || "";
    const deliveryPartner = group.deliveryLine?.deliveryPartner || "";
    const prevDeliveryFee = Number(group.deliveryLine?.deliveryFeeCharged) || 0;
    const prevDeliveryCost =
      group.deliveryLine?.deliveryCost === null ||
      group.deliveryLine?.deliveryCost === undefined
        ? ""
        : group.deliveryLine.deliveryCost;
    const locationId = group.primary.location?._id || group.primary.location || defaultLocation?._id || "";
    const originalOrderId = baseOrderId(group.primary.orderId);
    const existingBillNo = group.lines.find((l) => l.billNo)?.billNo || "";

    const exchangeTargetName = window.prompt("What product/item are they exchanging this for?");
    if (!exchangeTargetName) return;

    try {
      await Promise.all(
        group.lines.map((l) => {
          const currentNotes = l.notes || "";
          const exchangeNoteText = currentNotes
            ? `${currentNotes} | exchange with ${exchangeTargetName}`
            : `exchange with ${exchangeTargetName}`;
          return updateSale(l._id, {
            status: "Returning",
            notes: exchangeNoteText,
          });
        })
      );
    } catch (err) {
      alert("Failed to update original order status to Returning.");
      return;
    }

    setEditingGroup(null);
    setOrderForm({
      orderId: "",
      billNo: existingBillNo,
      billIssued: Boolean(existingBillNo),
      status: "In progress",
      paidStatus: group.primary.paidStatus || "COD",
      pointOfContact: customerName,
      customerPhone: customerPhone,
      orderDate: todayStr(),
      location: locationId,
      notes: `exchanged item (from ${originalOrderId})`,
      invoiceRemarks: "",
      deliveryPartner: deliveryPartner,
      deliveryFeeCharged: prevDeliveryFee > 0 ? prevDeliveryFee : "",
      deliveryCost: prevDeliveryCost,
    });

    setShowInvoiceRemarks(false);
    setLines([makeEmptyLine()]);
    setOrderDiscount("");
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    load();
    loadProducts();
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingGroup(null);
    setOrderForm({
      ...makeEmptyOrderForm(),
      location: defaultLocation?._id || "",
    });
    setLines([makeEmptyLine()]);
    setOrderDiscount("");
    setShowInvoiceRemarks(false);
  };

  const resolveOrderId = () => {
    const typed = orderForm.orderId.trim();
    if (typed) return typed;
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `A-${rand}`;
  };

  // ---------------------------------------------------------
  // DELIVERY PARTNERS
  // ---------------------------------------------------------

  const selectPartner = (value) => {
    setOrderForm((prev) => ({ ...prev, deliveryPartner: value }));
    setDeliveryMenuOpen(false);
  };

  const addPartner = () => {
    const partner = window.prompt("Add courier partner name");
    const cleaned = partner?.trim();
    if (!cleaned) return;

    const merged = [...new Set([...deliveryPartners, cleaned])];
    setDeliveryPartners(merged);
    localStorage.setItem("zeno-delivery-partners", JSON.stringify(merged));

    setOrderForm((prev) => ({ ...prev, deliveryPartner: cleaned }));
    setDeliveryMenuOpen(false);
  };

  const deletePartner = (partnerName) => {
    if (!partnerName) return;

    const next = deliveryPartners.filter((p) => p !== partnerName);
    setDeliveryPartners(next);
    localStorage.setItem("zeno-delivery-partners", JSON.stringify(next));

    if (orderForm.deliveryPartner === partnerName) {
      setOrderForm((prev) => ({ ...prev, deliveryPartner: "" }));
    }
  };

  // ---------------------------------------------------------
  // SAVE ORDER
  // ---------------------------------------------------------

  const handleSubmit = async (e) => {
    e.preventDefault();

    const alreadyAllocatedMap = new Map();
    if (editingGroup) {
      editingGroup.lines.forEach((l) => {
        const prodId = l.product?._id || l.product || "";
        const col = l.color || "";
        const loc = l.location?._id || l.location || orderForm.location || defaultLocation?._id || "";
        const key = `${prodId}_${col}_${loc}`;
        alreadyAllocatedMap.set(key, (alreadyAllocatedMap.get(key) || 0) + (Number(l.quantity) || 0));
      });
    }

    for (const line of lines) {
      const product = productById.get(line.product);
      if (product) {
        const rawStock = stockFor(product, line.color, orderForm.location);
        const locId = orderForm.location || defaultLocation?._id || "";
        const key = `${line.product}_${line.color || ""}_${locId}`;
        const alreadyAllocated = editingGroup ? (alreadyAllocatedMap.get(key) || 0) : 0;
        const effectiveStock = rawStock + alreadyAllocated;

        const qty = Number(line.quantity) || 0;

        if (effectiveStock <= 0) {
          alert(`Item out of stock / No stock in this location for ${product.name}${line.color ? ` (${line.color})` : ""}.`);
          return;
        }

        if (qty > effectiveStock) {
          alert(`Insufficient stock for ${product.name}${line.color ? ` (${line.color})` : ""}. Only ${effectiveStock} available in this location.`);
          return;
        }
      }
    }

    setSaving(true);

    try {
      const shared = {
        status: orderForm.status,
        paidStatus: orderForm.paidStatus,
        pointOfContact: orderForm.pointOfContact,
        customerPhone: orderForm.customerPhone,
        orderDate: orderForm.orderDate || todayStr(),
        location: orderForm.location || defaultLocation?._id,
        notes: orderForm.notes,
        invoiceRemarks: orderForm.invoiceRemarks || "",
        deliveryPartner: orderForm.deliveryPartner || undefined,
      };

      const discount = Math.max(0, Number(orderDiscount) || 0);

      const currentLineTotals = lines.map((l) =>
        Math.max(0, Number(l.lineTotal) || 0),
      );

      const currentSubtotal = round2(
        currentLineTotals.reduce((sum, value) => sum + value, 0),
      );

      const target = Math.max(0, round2(currentSubtotal - discount));

      let allocated = 0;

      const finalLineTotals = currentLineTotals.map((lineValue, idx) => {
        if (idx === currentLineTotals.length - 1) {
          return round2(Math.max(0, target - allocated));
        }

        const share =
          currentSubtotal > 0
            ? (lineValue / currentSubtotal) * target
            : 0;

        const rounded = round2(Math.max(0, share));
        allocated += rounded;
        return rounded;
      });

      const baseId = resolveOrderId();
      const cleanedBillNo = orderForm.billIssued
        ? (orderForm.billNo || "").trim() || null
        : null;

      if (editingGroup) {
        const currentIds = new Set(lines.map((l) => l._id).filter(Boolean));
        const removedLines = editingGroup.lines.filter(
          (l) => !currentIds.has(l._id),
        );

        await Promise.all(removedLines.map((l) => deleteSale(l._id)));

        const existingLines = lines.filter((line) => line._id);

        if (existingLines.length) {
          const editToken = `${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 8)}`;

          await Promise.all(
            existingLines.map((line, index) =>
              updateSale(line._id, {
                orderId: `__editing__${editToken}-${index}`,
              }),
            ),
          );
        }

        const billLineIndex = editingGroup.lines.findIndex((l) => Boolean(l.billNo));
        const targetBillIndex = billLineIndex >= 0 && billLineIndex < lines.length ? billLineIndex : 0;

        const linePromises = lines.map((line, i) => {
          const lineOrderId = i === 0 ? baseId : `${baseId}-line-${i + 1}`;
          const isBillLine = Boolean(cleanedBillNo) && i === targetBillIndex;

          const linePayload = {
            ...shared,
            billIssued: isBillLine,
            billNo: isBillLine ? cleanedBillNo : null,
            orderId: lineOrderId,
            product: line.product,
            color: line.color || undefined,
            quantity: Number(line.quantity),
            unitPrice: Number(line.unitPrice),
            lineTotal: finalLineTotals[i],
            deliveryPartner:
              i === 0 ? orderForm.deliveryPartner || undefined : undefined,
            deliveryFeeCharged:
              i === 0
                ? orderForm.deliveryFeeCharged === ""
                  ? 0
                  : Number(orderForm.deliveryFeeCharged)
                : null,
            deliveryCost:
              i === 0
                ? orderForm.deliveryCost === ""
                  ? 0
                  : Number(orderForm.deliveryCost)
                : 0,
          };

          return line._id
            ? updateSale(line._id, linePayload)
            : createSale(linePayload);
        });

        await Promise.all(linePromises);
      } else {
        const batchLines = lines.map((line, i) => ({
          billIssued: Boolean(cleanedBillNo) && i === 0,
          billNo: Boolean(cleanedBillNo) && i === 0 ? cleanedBillNo : null,
          orderId: i === 0 ? baseId : `${baseId}-line-${i + 1}`,
          product: line.product,
          color: line.color || undefined,
          quantity: Number(line.quantity),
          unitPrice: Number(line.unitPrice),
          lineTotal: finalLineTotals[i],
          deliveryPartner:
            i === 0 ? orderForm.deliveryPartner || undefined : undefined,
          deliveryFeeCharged:
            i === 0
              ? orderForm.deliveryFeeCharged === ""
                ? 0
                : Number(orderForm.deliveryFeeCharged)
              : null,
          deliveryCost:
            i === 0
              ? orderForm.deliveryCost === ""
                ? 0
                : Number(orderForm.deliveryCost)
              : 0,
        }));

        await createBatchSales({ shared, lines: batchLines });
      }

      cancelForm();
      setPage(1);
      load();
      loadProducts();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------
  // TABLE COLUMNS
  // ---------------------------------------------------------

  const columns = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          checked={allVisibleSelected}
          ref={(el) => {
            if (el) {
              el.indeterminate = someVisibleSelected && !allVisibleSelected;
            }
          }}
          onChange={toggleSelectAll}
          onClick={(e) => e.stopPropagation()}
          aria-label="Select all orders"
          className="h-4 w-4 cursor-pointer accent-current"
        />
      ),
      render: (r) => (
        <input
          type="checkbox"
          checked={selectedOrders.has(r.key)}
          onChange={() => toggleOrderSelection(r.key)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Select order ${baseOrderId(r.primary.orderId) || ""}`}
          className="h-4 w-4 cursor-pointer accent-current"
        />
      ),
    },

    {
      key: "date",
      header: "Date",
      render: (r) => {
        const rawDate = r.primary.orderDate || r.primary.createdAt;
        const formattedDate = rawDate
          ? new Date(rawDate).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : "—";

        return (
          <div className="font-semibold min-w-[10px] max-w-[150px] text-sm text-gray-700">
            {formattedDate}
          </div>
        );
      },
    },

    {
      key: "orderCustomer",
      header: "Order / Customer",
      render: (r) => {
        const isExchange = /exchange/i.test(
          `${r.primary.notes || ""} ${r.primary.invoiceRemarks || ""} ${r.primary.orderId || ""}`
        );

        return (
          <div className="min-w-[180px] max-w-[230px]">
            <div className="flex items-center gap-2 mb-0.5">
              <span className="font-normal text-sm text-gray-600">
                {baseOrderId(r.primary.orderId) || "—"}
              </span>

              {isExchange && (
                <Repeat
                  size={13}
                  className="text-moss shrink-0"
                  title="Exchanged order"
                  aria-label="Exchanged order"
                />
              )}

              {r.primary.billNo && (
                <span className="text-[10px] text-gray-500 border-gray-700 border rounded-full px-2 py-0.6 font-medium">
                  {r.primary.billNo}
                </span>
              )}
            </div>

            <div className="font-semibold text-gray-900 truncate">
              {r.primary.pointOfContact || "Walk-in customer"}
            </div>

            {r.primary.customerPhone && (
              <div className="text-xs text-gray-500 truncate">
                {r.primary.customerPhone}
              </div>
            )}
          </div>
        );
      },
    },

    {
      key: "product",
      header: "Products",
      render: (r) => (
        <div className="min-w-[180px] max-w-[240px] space-y-0.5">
          {r.lines.map((l, idx) => (
            <div
              key={l._id || `${l.product?._id || l.product}-${idx}`}
              className="text-sm truncate"
              title={`${l.product?.name || "Product"}${
                l.color ? ` (${l.color})` : ""
              } ×${l.quantity}`}
            >
              <span className="font-medium">
                {l.product?.name || "Product"}
              </span>

              {l.color && <span className="text-muted"> ({l.color})</span>}

              <span className="text-muted font-medium"> ×{l.quantity}</span>
            </div>
          ))}

          {r.lines.length > 1 && (
            <div className="text-[10px] text-muted">
              {r.lines.length} products
            </div>
          )}
        </div>
      ),
    },

    {
      key: "total",
      header: "Total",
      render: (r) => {
        const delivery = r.deliveryLine?.deliveryFeeCharged || 0;

        return (
          <div className="whitespace-nowrap">
            <div className="font-semibold">
              {formatMoney(r.lineTotal + delivery)}
            </div>

            {delivery > 0 && (
              <div className="inline-flex items-center gap-1 text-[10px] text-muted">
                <Truck className="w-3 h-3 text-muted shrink-0" />
                <span>{delivery}</span>
              </div>
            )}
          </div>
        );
      },
    },

    {
      key: "status",
      header: "Status",
      render: (r) => (
        <select
          value={r.primary.status}
          onChange={(e) => handleStatusChange(r, e.target.value)}
          onClick={(e) => e.stopPropagation()}
          className={`text-xs rounded-full px-2.5 py-1.5 border-0 font-medium cursor-pointer whitespace-nowrap ${
            STATUS_TONE[r.primary.status] || "bg-paper text-muted"
          }`}
        >
          {STATUSES.map((s) => (
            <option key={s} className="bg-paper text-ink">
              {s}
            </option>
          ))}
        </select>
      ),
    },

    {
      key: "payment",
      header: "Payment",
      render: (r) => (
        <select
          value={r.primary.paidStatus}
          onChange={(e) => handlePaidStatusChange(r, e.target.value)}
          onClick={(e) => e.stopPropagation()}
          className={`text-xs rounded-full px-2.5 py-1.5 border-0 font-medium cursor-pointer whitespace-nowrap ${
            PAYMENT_TONE[r.primary.paidStatus] || "bg-paper text-muted"
          }`}
        >
          {PAID_STATUSES.map((s) => (
            <option key={s} className="bg-paper text-ink">
              {s}
            </option>
          ))}
        </select>
      ),
    },

    {
      key: "delivery",
      header: "Delivery",
      render: (r) => {
        const partner = r.deliveryLine?.deliveryPartner;
        const cost = r.deliveryLine?.deliveryCost;

        return (
          <div className="min-w-[90px]">
            <div className="font-medium">{partner || "-"}</div>

            {cost ? (
              <div className="text-[10px] text-muted">
                <Truck className="w-3 h-3 text-muted shrink-0 inline-block mr-1" />
                {cost}
              </div>
            ) : null}
          </div>
        );
      },
    },

    {
      key: "notes",
      header: "Notes",
      render: (r) => (
        <span className="block max-w-[160px] text-[12px] leading-3.5 text-muted whitespace-normal break-words">
          {r.primary.notes || "—"}
        </span>
      ),
    },

    {
      key: "actions",
      header: "",
      render: (r) => (
        <div className="flex gap-2 whitespace-nowrap items-center">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleViewLogs(r);
            }}
            className="text-muted hover:text-ink"
            title="View audit logs"
          >
            <History size={15} />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              handleExchange(r);
            }}
            className="text-muted hover:text-moss"
            title="Process Exchange"
          >
            <Repeat size={15} />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setPrintGroup(r);
            }}
            className="text-muted hover:text-ink"
            title="Print invoice"
          >
            <Printer size={15} />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              startEdit(r);
            }}
            className="text-muted hover:text-green-700"
            title="Edit order"
          >
            <Pencil size={15} />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(r);
            }}
            className="text-muted hover:text-red-700"
            title="Delete order"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-[calc(100dvh-5rem)] md:min-h-[calc(100dvh-6rem)] flex flex-col gap-3 px-2 sm:px-4 lg:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-display text-xl sm:text-2xl text-ink">
            Sales orders
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportSales}
            disabled={exporting}
            className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-md border border-line text-muted hover:text-ink hover:border-moss disabled:opacity-50 transition-colors"
          >
            <FileDown size={15} />
            <span className="hidden sm:inline">
              {exporting ? "Exporting…" : "Export"}
            </span>
          </button>

          <button
            onClick={() => {
              if (showForm) {
                cancelForm();
              } else {
                loadProducts();
                setShowForm(true);
                window.scrollTo({
                  top: 0,
                  behavior: "smooth",
                });
              }
            }}
            className="flex items-center gap-1.5 bg-ink text-paper text-sm px-4 py-2 rounded-md hover:bg-moss-dark transition-colors"
          >
            {showForm ? <X size={15} /> : <Plus size={15} />}
            {showForm ? "Cancel" : "New order"}
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          onKeyDown={focusNextOnEnter}
          className="bg-card border border-line rounded-lg p-5 space-y-4 w-full shrink-0  overflow-y-auto"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <input
              placeholder="Order ID (optional)"
              value={orderForm.orderId}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  orderId: e.target.value,
                })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />

            <select
              value={orderForm.status}
              onChange={(e) => {
                const nextStatus = e.target.value;
                const isReturnStatus =
                  nextStatus === "Returning" || nextStatus === "Returned";
                setOrderForm((prev) => ({
                  ...prev,
                  status: nextStatus,
                  deliveryFeeCharged: isReturnStatus
                    ? 0
                    : prev.deliveryFeeCharged,
                  deliveryCost:
                    isReturnStatus && prev.deliveryCost !== ""
                      ? round2(
                          (Number(prev.deliveryCost) || 0) *
                            (Number(returnDeliveryMultiplier) || 0),
                        )
                      : prev.deliveryCost,
                }));
              }}
              className={`px-3 py-2 text-sm rounded-md font-medium border-0 ${
                STATUS_TONE[orderForm.status] ||
                "bg-paper text-ink border border-line"
              }`}
            >
              {STATUSES.map((s) => (
                <option key={s} className="bg-paper text-ink">
                  {s}
                </option>
              ))}
            </select>

            <select
              value={orderForm.paidStatus}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  paidStatus: e.target.value,
                })
              }
              className={`px-3 py-2 text-sm rounded-md font-medium border-0 ${
                PAYMENT_TONE[orderForm.paidStatus] ||
                "bg-paper text-ink border border-line"
              }`}
            >
              {PAID_STATUSES.map((s) => (
                <option key={s} className="bg-paper text-ink">
                  {s}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={orderForm.orderDate}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  orderDate: e.target.value,
                })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />

            <select
              value={orderForm.location || defaultLocation?._id || ""}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  location: e.target.value,
                })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            >
              {locations.map((loc) => (
                <option key={loc._id} value={loc._id}>
                  {loc.name} {loc.isDefault ? "(Default)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div
            className={
              orderForm.billIssued
                ? "flex flex-col gap-1.5"
                : "flex items-center"
            }
          >
            <div className="flex items-center gap-2.5">
              <label className="text-xs font-medium text-muted select-none">
                Bill
              </label>

              <button
                type="button"
                onClick={() => {
                  const nextIssued = !orderForm.billIssued;
                  setOrderForm((prev) => ({
                    ...prev,
                    billIssued: nextIssued,
                    billNo: prev.billIssued ? "" : prev.billNo,
                  }));
                  if (nextIssued) {
                    loadFiscalYearBills(orderForm.orderDate);
                  }
                }}
                aria-label={orderForm.billIssued ? "Bill enabled" : "Bill disabled"}
                aria-pressed={orderForm.billIssued}
                className={`relative h-5 w-9 shrink-0 rounded-full border transition-all duration-200 ease-in-out
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-moss/30
                  ${
                    orderForm.billIssued
                      ? "border-success bg-success shadow-sm"
                      : "border-gray-300 bg-gray-200 hover:bg-gray-300"
                  }
                `}
              >
                <span
                  className={`absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full
                    bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)]
                    transition-transform duration-200 ease-in-out
                    ${
                      orderForm.billIssued
                        ? "translate-x-4"
                        : "translate-x-0"
                    }`}
                />
              </button>
            </div>

            {orderForm.billIssued && (
              <div className="space-y-1">
                <input
                  type="text"
                  placeholder={suggestedBillNo}
                  value={orderForm.billNo || ""}
                  onChange={(e) =>
                    setOrderForm((prev) => ({
                      ...prev,
                      billNo: e.target.value.toUpperCase(),
                    }))
                  }
                  className="w-36 sm:w-1/5 px-3 py-2 text-sm bg-paper rounded-md border border-line focus:outline-none focus:border-moss"
                  autoComplete="off"
                />
                {duplicateBillExists && (
                  <p className="text-xs text-clay">
                    Bill number already exists.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs uppercase tracking-wide text-muted">
              Products
            </p>

            {lines.map((line, i) => {
              const product = productById.get(line.product);
              const hasColors = product?.colors?.length > 0;

              const availableStock = stockFor(
                product,
                line.color,
                orderForm.location,
              );

              const regularTotal = round2(
                (Number(line.unitPrice) || 0) * (Number(line.quantity) || 0),
              );

              const lineDiscount = Math.max(
                0,
                round2(regularTotal - (Number(line.lineTotal) || 0)),
              );

              return (
                <div
                  key={i}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-start bg-paper/60 rounded-md p-2"
                >
                  <SearchableProductSelect
                    products={products}
                    value={line.product}
                    onChange={(productId) => handleLineProductChange(i, productId)}
                  />

                  {hasColors ? (
                    <select
                      value={line.color}
                      onChange={(e) =>
                        updateLine(i, { color: e.target.value })
                      }
                      className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
                    >
                      {product.colors.map((c) => {
                        const locQty = stockFor(
                          product,
                          c.name,
                          orderForm.location,
                        );
                        return (
                          <option key={c.name} value={c.name}>
                            {c.name} — {locQty ?? 0} in location
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <div className="px-3 py-2 text-xs text-muted flex items-center">
                      {product
                        ? `${stockFor(product, "", orderForm.location) ?? 0} in location`
                        : "No colour"}
                    </div>
                  )}

                  <input
                    required
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={line.quantity}
                    onChange={(e) =>
                      handleLineQuantityChange(i, e.target.value)
                    }
                    className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
                  />

                  <div className="flex items-center gap-1">
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Line total"
                      value={line.lineTotal}
                      onChange={(e) =>
                        updateLine(i, {
                          lineTotal: e.target.value,
                          priceTouched: true,
                        })
                      }
                      className="px-3 py-2 text-sm bg-paper rounded-md border border-line flex-1"
                    />

                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(i)}
                        className="text-muted hover:text-clay shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>

                  <div className="col-span-2 sm:col-span-4 -mt-1 flex flex-wrap gap-x-4 text-[11px] text-muted">
                    {lineDiscount > 0 && (
                      <span className="text-clay">
                        Discount: {formatMoney(lineDiscount)}
                      </span>
                    )}

                    {product && Number(line.quantity) > (availableStock ?? 0) && (
                      <span className="text-clay">
                        {availableStock ?? 0} stock available at location
                        {line.color ? ` for ${line.color}` : ""}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={addLine}
              className="text-xs text-moss-dark hover:underline"
            >
              + Add another product to this order
            </button>
          </div>

          {lines.length > 1 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-paper/60 rounded-md p-3">
              <div className="text-sm">
                <p className="text-xs text-muted">Subtotal</p>
                <p className="font-mono tabular">{formatMoney(subtotal)}</p>
              </div>

              <label className="text-xs text-muted flex flex-col gap-1">
                Order discount
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  value={orderDiscount}
                  onChange={(e) => setOrderDiscount(e.target.value)}
                  className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
                />
              </label>

              <div className="text-sm">
                <p className="text-xs text-muted">Final product total</p>
                <p className="font-mono tabular">
                  {formatMoney(finalProductTotal)}
                </p>
              </div>

              <div className="text-sm">
                <p className="text-xs text-muted">Split across lines</p>
                <p className="text-xs text-muted">proportionally, on save</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <label className="text-xs text-muted flex flex-col gap-1">
              Delivery partner
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDeliveryMenuOpen((prev) => !prev)}
                  className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line text-left flex items-center justify-between"
                >
                  <span>{orderForm.deliveryPartner || "Select partner…"}</span>
                  <span className="text-xs text-muted">▾</span>
                </button>

                {deliveryMenuOpen && (
                  <div className="absolute z-20 mt-1 w-full rounded-md border border-line bg-paper shadow-sm max-h-64 overflow-auto">
                    <button
                      type="button"
                      onClick={addPartner}
                      className="w-full px-3 py-2 text-left text-sm hover:bg-paper/80 border-b border-line"
                    >
                      + Add courier...
                    </button>

                    {deliveryPartners.map((partner) => (
                      <div
                        key={partner}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-line last:border-b-0"
                      >
                        <button
                          type="button"
                          onClick={() => selectPartner(partner)}
                          className="flex-1 text-left text-sm hover:text-moss-dark"
                        >
                          {partner}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deletePartner(partner);
                          }}
                          className="h-5 w-5 rounded-sm text-[11px] text-muted hover:bg-clay-light hover:text-clay"
                          aria-label={`Delete ${partner}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </label>

            <label
              className={`text-xs flex flex-col gap-1 min-w-0 ${
                isDeliveryFeeGreyedOut ? "text-muted/60" : "text-muted"
              }`}
              title={
                isDeliveryFeeGreyedOut
                  ? "Delivery fee charged to customer (not added)"
                  : "Delivery fee charged to customer"
              }
            >
              <span className="truncate">
                Delivery fee charged to customer
                {isDeliveryFeeGreyedOut ? " (not added)" : ""}
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Amount customer pays"
                value={orderForm.deliveryFeeCharged}
                onChange={(e) =>
                  setOrderForm({
                    ...orderForm,
                    deliveryFeeCharged: e.target.value,
                  })
                }
                className={`px-3 py-2 text-sm rounded-md border ${
                  isDeliveryFeeGreyedOut
                    ? "bg-gray-200 text-gray-400 border-gray-300 opacity-70"
                    : "bg-paper border-line"
                }`}
              />
            </label>

            <label className="text-xs text-muted flex flex-col gap-1">
              Actual delivery cost
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Amount paid to courier"
                value={orderForm.deliveryCost}
                onChange={(e) =>
                  setOrderForm({
                    ...orderForm,
                    deliveryCost: e.target.value,
                  })
                }
                className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
              />
            </label>

            <div className="text-sm flex flex-col justify-end">
              <p className="text-xs text-muted">Grand total</p>
              <p className="font-mono tabular font-medium">
                {formatMoney(grandTotal)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <input
              placeholder="Customer name"
              value={orderForm.pointOfContact}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  pointOfContact: e.target.value,
                })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />

            <input
              placeholder="Customer phone"
              value={orderForm.customerPhone}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  customerPhone: e.target.value,
                })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />

            <input
              placeholder="Internal notes"
              value={orderForm.notes}
              onChange={(e) =>
                setOrderForm({
                  ...orderForm,
                  notes: e.target.value,
                })
              }
              className="px-3 py-2 text-sm bg-paper rounded-md border border-line"
            />
          </div>

          <div>
            {!showInvoiceRemarks ? (
              <button
                type="button"
                onClick={() => setShowInvoiceRemarks(true)}
                className="text-xs text-moss-dark hover:underline"
              >
                + Add invoice remarks
              </button>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted">Invoice remarks (prints on bill)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowInvoiceRemarks(false);
                      setOrderForm((prev) => ({ ...prev, invoiceRemarks: "" }));
                    }}
                    className="text-xs text-clay hover:underline"
                  >
                    Remove
                  </button>
                </div>
                <input
                  placeholder="Enter remarks to print on invoice..."
                  value={orderForm.invoiceRemarks}
                  onChange={(e) =>
                    setOrderForm({
                      ...orderForm,
                      invoiceRemarks: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line"
                />
              </div>
            )}
          </div>

          <button
            disabled={saving}
            className="bg-moss text-white text-sm rounded-md py-2 px-6 hover:bg-moss-dark disabled:opacity-50"
          >
            {saving ? "Saving…" : editingGroup ? "Update order" : "Save order"}
          </button>
        </form>
      )}

      {/* MOBILE CARD VIEW */}
      <div className="md:hidden space-y-2">
        <div className="space-y-2">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search order, customer, phone, product..."
            className="w-full px-3 py-2 text-sm bg-paper rounded-md border border-line"
          />

          <div className="grid grid-cols-3 gap-1.5">
            <label className="min-w-0 flex flex-col gap-0.5 text-[10px] font-medium text-muted">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                aria-label="From date"
                className="min-w-0 w-full px-1.5 py-1.5 text-[11px] bg-paper rounded-md border border-line text-ink"
              />
            </label>

            <label className="min-w-0 flex flex-col gap-0.5 text-[10px] font-medium text-muted">
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                aria-label="To date"
                className="min-w-0 w-full px-1.5 py-1.5 text-[11px] bg-paper rounded-md border border-line text-ink"
              />
            </label>

            <label className="min-w-0 flex flex-col gap-0.5 text-[10px] font-medium text-muted">
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className="min-w-0 w-full px-1.5 py-1.5 text-[11px] bg-paper rounded-md border border-line text-ink"
              >
                <option value="">All Status</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 py-1">
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              ref={(el) => {
                if (el) {
                  el.indeterminate = someVisibleSelected && !allVisibleSelected;
                }
              }}
              onChange={toggleSelectAll}
              className="h-4 w-4 cursor-pointer accent-current"
            />
            Select all
          </label>

          <div className="flex items-center gap-1.5">
            {selectedOrders.size > 0 && (
              <>
                <span className="text-[10px] text-muted">
                  {selectedOrders.size} selected
                </span>

                <select
                  value={bulkStatus}
                  onChange={(e) => {
                    const value = e.target.value;
                    setBulkStatus(value);
                    if (value) handleBulkStatusChange(value);
                  }}
                  disabled={bulkUpdating}
                  className="text-[11px] bg-paper rounded-md border border-line px-2 py-1 disabled:opacity-50"
                >
                  <option value="">
                    {bulkUpdating ? "Updating..." : "Change status"}
                  </option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={clearSelection}
                  disabled={bulkUpdating}
                  className="text-[10px] text-muted hover:text-ink"
                >
                  Clear
                </button>
              </>
            )}

            <span className="text-[10px] text-muted">
              {groupedSales.length} orders
            </span>
          </div>
        </div>

        <div
          ref={innerScrollRef}
          className="space-y-1.5 pb-4"
        >
          {groupedSales.map((r) => {
            const delivery = Number(r.deliveryLine?.deliveryFeeCharged) || 0;
            const total = Number(r.lineTotal || 0) + delivery;
            const billNo = r.lines.find((l) => l.billNo)?.billNo || "";
            const rawDate = r.primary.orderDate || r.primary.createdAt;
            const isExchange = /exchange/i.test(
              `${r.primary.notes || ""} ${r.primary.invoiceRemarks || ""} ${r.primary.orderId || ""}`
            );

            const formattedDate = rawDate
              ? new Date(rawDate).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "—";

            const customer = r.primary.pointOfContact || "Walk-in customer";
            const phone = r.primary.customerPhone;
            const partner = r.deliveryLine?.deliveryPartner;
            const deliveryCost = Number(r.deliveryLine?.deliveryCost) || 0;
            const isSelected = selectedOrders.has(r.key);

            return (
              <div
                key={r.key}
                className={`bg-card border rounded-md px-2.5 py-2 shadow-sm overflow-hidden ${
                  isSelected ? "border-moss" : "border-line"
                }`}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleOrderSelection(r.key)}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Select order ${
                      baseOrderId(r.primary.orderId) || ""
                    }`}
                    className="h-4 w-4 mt-0.5 shrink-0 cursor-pointer accent-current"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-xs text-ink truncate">
                            {baseOrderId(r.primary.orderId) || "—"}
                          </span>
                          {isExchange && (
                            <Repeat
                              size={12}
                              className="text-moss shrink-0"
                              title="Exchanged order"
                              aria-label="Exchanged order"
                            />
                          )}
                          <span className="text-[9px] text-muted shrink-0">
                            {formattedDate}
                          </span>
                        </div>

                        {billNo && (
                          <div className="text-[10px] text-muted truncate">
                            <LucideReceiptText className="w-3 h-3 shrink-0 inline-block mr-1" />
                            <span className="text-[10px] text-muted truncate">
                              {billNo}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[9px] text-muted">Total</div>
                        <div className="font-semibold text-xs">
                          {formatMoney(total)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ml-6 mt-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-sm text-ink truncate">
                      {customer}
                    </span>
                    {phone && (
                      <>
                        <span className="text-[9px] text-muted">•</span>
                        <span className="text-[10px] text-muted truncate">
                          {phone}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="ml-6 mt-1 space-y-0.5">
                  {r.lines.map((l, idx) => (
                    <div
                      key={l._id || `${l.product?._id || l.product}-${idx}`}
                      className="text-[10px] leading-4 truncate"
                      title={`${l.product?.name || "Product"}${
                        l.color ? ` (${l.color})` : ""
                      } ×${l.quantity}`}
                    >
                      <span className="font-medium">
                        {l.product?.name || "Product"}
                      </span>
                      {l.color && (
                        <span className="text-muted"> ({l.color})</span>
                      )}
                      <span className="text-muted font-medium">
                        {" "}
                        ×{l.quantity}
                      </span>
                    </div>
                  ))}

                  {r.lines.length > 1 && (
                    <div className="text-[9px] text-muted">
                      {r.lines.length} products
                    </div>
                  )}
                </div>

                {r.primary.notes && (
                  <div className="ml-6 mt-1.5 rounded-md bg-amber-light/40 border border-amber/20 px-2 py-1.5">
                    <div className="text-[8px] font-semibold uppercase tracking-wide text-amber leading-3">
                      Notes
                    </div>
                    <div className="text-[10px] leading-4 text-ink whitespace-pre-wrap break-words">
                      {r.primary.notes}
                    </div>
                  </div>
                )}

                <div className="ml-6 mt-1.5 flex items-center gap-2">
                  <select
                    value={r.primary.status}
                    onChange={(e) => handleStatusChange(r, e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    className={`text-[10px] rounded-full px-2 py-1 border-0 font-medium ${
                      STATUS_TONE[r.primary.status] || "bg-paper text-muted"
                    }`}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s} className="bg-paper text-ink">
                        {s}
                      </option>
                    ))}
                  </select>

                  <span
                    className={`text-[10px] rounded-full px-2 py-1 font-medium ${
                      PAYMENT_TONE[r.primary.paidStatus] ||
                      "bg-paper text-muted"
                    }`}
                  >
                    {r.primary.paidStatus || "COD"}
                  </span>
                </div>

                <div className="ml-6 mt-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    {partner ? (
                      <div className="flex items-center gap-1 text-[9px] text-muted truncate">
                        <Truck className="w-3 h-3 shrink-0" />
                        <span className="truncate">{partner}</span>
                        {deliveryCost > 0 && (
                          <span
                            className="shrink-0"
                            style={{ marginTop: "0.2rem" }}
                          >
                            {formatMoney(deliveryCost)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="text-[9px] text-muted">No courier</div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleViewLogs(r);
                      }}
                      className="text-muted hover:text-ink"
                      title="View audit logs"
                    >
                      <History size={14} />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleExchange(r);
                      }}
                      className="text-muted hover:text-moss"
                      title="Process Exchange"
                    >
                      <Repeat size={14} />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPrintGroup(r);
                      }}
                      className="text-muted hover:text-ink"
                      title="Print invoice"
                    >
                      <Printer size={14} />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        startEdit(r);
                      }}
                      className="text-muted hover:text-green-700"
                      title="Edit order"
                    >
                      <Pencil size={14} />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(r);
                      }}
                      className="text-muted hover:text-red-700"
                      title="Delete order"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {groupedSales.length === 0 && (
            <div className="py-10 text-center text-sm text-muted">
              No sales orders match your filters.
            </div>
          )}

          {groupedSales.length > 0 && (
            <div className="flex items-center justify-between pt-2 pb-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 text-xs rounded-md border border-line bg-paper disabled:opacity-40"
              >
                Previous
              </button>

              <span className="text-[10px] text-muted">
                Page {page} of {pages || 1}
              </span>

              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                className="px-3 py-1.5 text-xs rounded-md border border-line bg-paper disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        ref={desktopTableRef}
        className="hidden md:block w-full min-w-full overscroll-contain"
      >
        <DataTable
          columns={columns}
          rows={groupedSales}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          onRowDoubleClick={startEdit}
          searchPlaceholder="Search order ID, customer, phone, or product…"
          filters={
            <div className="flex flex-wrap gap-2 items-center">
              {selectedOrders.size > 0 && (
                <div className="flex items-center gap-2 mr-1">
                  <span className="text-xs text-muted whitespace-nowrap">
                    {selectedOrders.size} selected
                  </span>

                  <select
                    value={bulkStatus}
                    onChange={(e) => {
                      const value = e.target.value;
                      setBulkStatus(value);
                      if (value) handleBulkStatusChange(value);
                    }}
                    disabled={bulkUpdating}
                    className="text-sm bg-paper rounded-md border border-line px-3 py-1.5 font-medium disabled:opacity-50"
                  >
                    <option value="">
                      {bulkUpdating ? "Updating…" : "Change status…"}
                    </option>

                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={clearSelection}
                    disabled={bulkUpdating}
                    className="text-xs text-muted hover:text-ink disabled:opacity-50"
                  >
                    Clear
                  </button>
                </div>
              )}

              <label className="flex items-center gap-1.5 text-xs text-muted">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  aria-label="From date"
                  className="text-sm bg-paper rounded-md border border-line px-3 py-1.5 text-ink"
                />
              </label>

              <label className="flex items-center gap-1.5 text-xs text-muted">
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  aria-label="To date"
                  className="text-sm bg-paper rounded-md border border-line px-3 py-1.5 text-ink"
                />
              </label>

              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className="text-sm bg-paper rounded-md border border-line px-3 py-1.5"
              >
                <option value="">All Status</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          }
          page={page}
          pages={pages}
          onPageChange={setPage}
          emptyLabel="No sales orders match your filters."
        />
      </div>

      {/* PRINT BILL MODAL */}
      {printGroup && (
        <PrintBillModal
          group={printGroup}
          onClose={() => setPrintGroup(null)}
        />
      )}

      {/* AUDIT LOGS MODAL */}
      {logsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-card border border-line rounded-lg max-w-lg w-full p-5 space-y-4 shadow-lg">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="font-display text-lg text-ink">Order Audit Logs</h3>
              <button
                onClick={() => setLogsModalOpen(false)}
                className="text-muted hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {loadingLogs ? (
                <p className="text-center text-sm text-muted py-6">Loading logs…</p>
              ) : activeLogs.length > 0 ? (
                activeLogs.map((log) => (
                  <div
                    key={log._id}
                    className="bg-paper border border-line rounded-md p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-medium">
                      <span className="text-moss-dark uppercase tracking-wide">
                        {log.action}
                      </span>
                      <span className="text-muted">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-ink">{log.changes}</p>
                    <p className="text-[10px] text-muted">
                      Performed by: <span className="font-medium">{log.performedBy}</span>
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-center text-sm text-muted py-6">
                  No change history found for this order.
                </p>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setLogsModalOpen(false)}
                className="bg-ink text-paper text-sm px-4 py-2 rounded-md hover:bg-moss-dark transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}