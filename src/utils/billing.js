import { formatDate, todayStr } from "./dateFmt";
import { formatMoneyText } from "./currency";

export const DEFAULT_BUSINESS_PROFILE = {
  companyName: "Zeno",
  logoUrl:
    "https://wsrv.nl/?url=https%3A%2F%2Fcdn.zalient.shop%2Fshops%2Fshop_1769109112_0a83031d20aaa650.png&w=1920&q=80&output=webp&we&default=1",
  panNo: "",
  phone: "",
  address: "",
  email: "",
  website: "",
  invoiceNote: "",
};

const BUSINESS_PROFILE_STORAGE_KEY = "zeno-business-profile";
let syncedProfileCache = null;

const resolveApiBaseUrl = () => {
  const envBase =
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) ||
    "";
  const trimmed = String(envBase).trim().replace(/\/+$/, "");
  if (!trimmed) return "/api";
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
};

export function getBusinessProfile() {
  if (typeof window === "undefined") return { ...DEFAULT_BUSINESS_PROFILE };

  if (syncedProfileCache) {
    return { ...DEFAULT_BUSINESS_PROFILE, ...syncedProfileCache };
  }

  try {
    const raw = localStorage.getItem(BUSINESS_PROFILE_STORAGE_KEY);
    const parsed = {
      ...DEFAULT_BUSINESS_PROFILE,
      ...(raw ? JSON.parse(raw) : {}),
    };
    syncedProfileCache = parsed;
    return { ...parsed };
  } catch {
    return { ...DEFAULT_BUSINESS_PROFILE };
  }
}

export function saveBusinessProfile(profile) {
  const merged = { ...DEFAULT_BUSINESS_PROFILE, ...(profile || {}) };
  syncedProfileCache = merged;
  if (typeof window === "undefined") return;
  localStorage.setItem(BUSINESS_PROFILE_STORAGE_KEY, JSON.stringify(merged));
}

export async function fetchAndSyncBusinessProfile() {
  if (typeof fetch === "undefined") return getBusinessProfile();

  try {
    const headers = {};
    if (typeof window !== "undefined") {
      const token =
        localStorage.getItem("token") || localStorage.getItem("zeno-token");
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${resolveApiBaseUrl()}/business-profile`, {
      credentials: "include",
      headers,
    });
    if (!res.ok) return getBusinessProfile();

    const data = await res.json();
    if (data && typeof data === "object") {
      const merged = { ...DEFAULT_BUSINESS_PROFILE, ...data };
      saveBusinessProfile(merged);
      return merged;
    }
  } catch {
    // Fall back to cached/default profile if offline or unreachable
  }

  return getBusinessProfile();
}

// Strips sub-line suffixes
export function baseOrderId(id) {
  return (id || "").replace(/(-line-\d+|-L\d+|-line\d+)$/i, "");
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const stripCurrencyPrefix = (value) =>
  String(value ?? "")
    .replace(/^\s*(?:NPR|Rs\.?)\s*/i, "")
    .trim();

export function formatLabelMoneyText(amount) {
  return stripCurrencyPrefix(formatMoneyText(amount));
}

// Invoice calculation & generation logic
export function generateInvoiceHtml(group, profileOverride = null) {
  const profile = {
    ...DEFAULT_BUSINESS_PROFILE,
    ...getBusinessProfile(),
    ...(profileOverride || {}),
  };
  const billSource = group.lines.find((line) => line.billNo) || group.primary;
  const invoiceDate = formatDate(group.primary.orderDate || todayStr());
  const cleanOrderId = baseOrderId(group.primary.orderId) || "";

  const normalizedLines = group.lines.map((line) => {
    const qty = Number(line.quantity) || 0;
    const baseUnitPrice = Number(line.unitPrice) || 0;
    const regularAmount = round2(qty * baseUnitPrice);
    const hasLineTotal =
      line.lineTotal !== null &&
      line.lineTotal !== undefined &&
      line.lineTotal !== "";
    const actualAmount = hasLineTotal
      ? round2(Number(line.lineTotal) || 0)
      : regularAmount;

    const soldAboveRetail = actualAmount > regularAmount;
    const displayRate = soldAboveRetail && qty > 0
      ? round2(actualAmount / qty)
      : baseUnitPrice;
    const displayAmount = soldAboveRetail ? actualAmount : regularAmount;

    return {
      ...line,
      qty,
      regularAmount,
      actualAmount,
      displayRate,
      displayAmount,
      soldAboveRetail,
    };
  });

  const subtotalValue = round2(
    normalizedLines.reduce((sum, line) => sum + line.displayAmount, 0),
  );

  const discountedSubtotal = round2(
    normalizedLines.reduce((sum, line) => sum + line.actualAmount, 0),
  );

  const discountValue = Math.max(0, round2(subtotalValue - discountedSubtotal));

  // Delivery Fee Charged to customer
  const deliveryFee = Number(group.deliveryLine?.deliveryFeeCharged) || 0;

  const grandTotalValue = Math.max(0, round2(discountedSubtotal + deliveryFee));
  const billNo = String(billSource.billNo || "").trim();

  // Dynamic QR Code URL containing Order ID
  const qrCodeUrl = cleanOrderId
    ? `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(
        cleanOrderId,
      )}`
    : "";

  const rows = normalizedLines
    .map((line, idx) => {
      return `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(line.product?.name || "Product")}${
          line.color ? ` (${escapeHtml(line.color)})` : ""
        }</td>
        <td>${line.qty}</td>
        <td>${formatMoneyText(line.displayRate)}</td>
        <td>${formatMoneyText(line.displayAmount)}</td>
      </tr>`;
    })
    .join("");

  const addressLines = (profile.address || "")
    .split(/\n/)
    .map((line) => escapeHtml(line.trim()))
    .filter(Boolean)
    .join("<br />");

  return `<!DOCTYPE html>
<html>
<head>
  <title>Bill - ${escapeHtml(cleanOrderId || "Order")}</title>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000;
      margin: 0;
      padding: 0;
      background: #fff;
      font-size: 13px;
    }

    .invoice {
      width: 100%;
      max-width: 850px;
      margin: 0 auto;
      padding: 20px;
    }

    /* HEADER */
    .header {
      text-align: center;
      border-bottom: 1px solid #000;
      padding-bottom: 10px;
    }

    .logo {
      width: 55px;
      height: 55px;
      object-fit: contain;
      margin-bottom: 5px;
    }

    .company-name {
      font-size: 22px;
      font-weight: bold;
      margin: 0;
    }

    .company-details {
      font-size: 12px;
      line-height: 1.5;
      margin-top: 3px;
    }

    .pan {
      font-size: 13px;
      font-weight: bold;
      margin-top: 4px;
    }

    .invoice-title {
      text-align: center;
      font-size: 17px;
      font-weight: bold;
      margin: 9px 0;
    }

    /* BILL INFORMATION */
    .bill-info {
      width: 100%;
      border: 1px solid #000;
      border-collapse: collapse;
      margin-bottom: 10px;
    }

    .bill-info td {
      border: 1px solid #000;
      padding: 7px 9px;
    }

    .label {
      font-weight: bold;
    }

    /* CUSTOMER */
    .customer {
      border: 1px solid #000;
      padding: 8px 10px;
      margin-bottom: 10px;
    }

    .customer-title {
      font-weight: bold;
      margin-bottom: 5px;
    }

    .customer-details {
      display: flex;
      gap: 35px;
      flex-wrap: wrap;
    }

    /* ITEMS */
    table.items {
      width: 100%;
      border-collapse: collapse;
      margin-top: 5px;
    }

    table.items th,
    table.items td {
      border: 1px solid #000;
      padding: 7px 6px;
    }

    table.items th {
      text-align: center;
      font-weight: bold;
      background: #f2f2f2;
    }

    table.items td:nth-child(1) {
      width: 45px;
      text-align: center;
    }

    table.items td:nth-child(3) {
      width: 60px;
      text-align: center;
    }

    table.items td:nth-child(4),
    table.items td:nth-child(5) {
      width: 110px;
      text-align: right;
    }

    /* TOTALS */
    .summary {
      width: 100%;
      display: flex;
      justify-content: flex-end;
      margin-top: 10px;
    }

    .totals {
      width: 320px;
      border: 1px solid #000;
      border-collapse: collapse;
    }

    .totals-row {
      display: flex;
      border-bottom: 1px solid #000;
    }

    .totals-row:last-child {
      border-bottom: none;
    }

    .totals-row span {
      padding: 7px 8px;
    }

    .totals-row span:first-child {
      flex: 1;
    }

    .totals-row span:last-child {
      width: 125px;
      text-align: right;
      border-left: 1px solid #000;
    }

    .grand-total {
      font-weight: bold;
      font-size: 15px;
    }

    /* NOTES */
    .notes {
      border: 1px solid #000;
      padding: 8px 10px;
      margin-top: 10px;
    }

    /* SIGNATURE */
    .signatures {
      display: flex;
      justify-content: space-between;
      margin-top: 55px;
    }

    .signature {
      width: 190px;
      text-align: center;
      border-top: 1px solid #000;
      padding-top: 5px;
    }

    .footer {
      text-align: center;
      margin-top: 20px;
      font-size: 11px;
    }

    @media print {
      @page {
        size: A4;
        margin: 12mm;
      }

      body {
        margin: 0;
      }

      .invoice {
        width: 100%;
        max-width: none;
        padding: 0;
      }
    }
  </style>
</head>

<body>

  <div class="invoice">

    <!-- BUSINESS HEADER -->

    <div class="header">

      ${
        profile.logoUrl
          ? `<img
              class="logo"
              src="${escapeHtml(profile.logoUrl)}"
              alt="Logo"
            />`
          : ""
      }

      <div class="company-name">
        ${escapeHtml(profile.companyName || "Zeno")}
      </div>

      ${
        addressLines
          ? `<div class="company-details">
              ${addressLines}
            </div>`
          : ""
      }

      ${
        profile.phone
          ? `<div class="company-details">
              ${escapeHtml(profile.phone)}
            </div>`
          : ""
      }

      ${
        profile.email
          ? `<div class="company-details">
              ${escapeHtml(profile.email)}
            </div>`
          : ""
      }

      ${
        profile.website
          ? `<div class="company-details">
              ${escapeHtml(profile.website)}
            </div>`
          : ""
      }

      ${
        profile.panNo
          ? `<div class="pan">
              PAN No.: ${escapeHtml(profile.panNo)}
            </div>`
          : ""
      }

    </div>

    <div class="invoice-title">
      SALES INVOICE
    </div>


    <!-- BILL INFORMATION -->

    <table class="bill-info">
      <tr>
        <td>
          <span class="label">Bill No.:</span>
          ${escapeHtml(billNo || "")}
        </td>

        <td>
          <span class="label">Date:</span>
          ${escapeHtml(invoiceDate)}
        </td>

        ${
          qrCodeUrl
            ? `<td rowspan="2" style="width: 75px; text-align: center; padding: 4px;">
                <img src="${escapeHtml(qrCodeUrl)}" alt="Order QR" style="width: 65px; height: 65px; display: block; margin: 0 auto;" />
               </td>`
            : ""
        }
      </tr>

      <tr>
        <td ${qrCodeUrl ? "" : 'colspan="2"'}>
          <span class="label">Order No.:</span>
          ${escapeHtml(cleanOrderId)}
        </td>
      </tr>
    </table>


    <!-- CUSTOMER -->

    <div class="customer">

      <div class="customer-title">
        Customer Details
      </div>

      <div class="customer-details">

        <div>
          <strong>Name:</strong>
          ${escapeHtml(group.primary.pointOfContact || "Walk-in Customer")}
        </div>

        ${
          group.primary.customerPhone
            ? `<div>
                <strong>Phone:</strong>
                ${escapeHtml(group.primary.customerPhone)}
              </div>`
            : ""
        }

      </div>

    </div>


    <!-- ITEMS -->

    <table class="items">

      <thead>
        <tr>
          <th>#</th>
          <th>Particulars</th>
          <th>Qty.</th>
          <th>Rate</th>
          <th>Amount</th>
        </tr>
      </thead>

      <tbody>
        ${rows}
      </tbody>

    </table>


    <!-- TOTALS -->

    <div class="summary">

      <div class="totals">

        <div class="totals-row">
          <span>Subtotal</span>
          <span>
            ${formatMoneyText(subtotalValue)}
          </span>
        </div>

        ${
          discountValue
            ? `<div class="totals-row">
                <span>Discount</span>
                <span>
                  -${formatMoneyText(discountValue)}
                </span>
              </div>`
            : ""
        }

        ${
          deliveryFee
            ? `<div class="totals-row">
                <span>Delivery Charge</span>
                <span>
                  ${formatMoneyText(deliveryFee)}
                </span>
              </div>`
            : ""
        }

        <div class="totals-row grand-total">
          <span>Grand Total</span>
          <span>
            ${formatMoneyText(grandTotalValue)}
          </span>
        </div>

      </div>

    </div>


    <!-- NOTES -->

    ${
      group.primary.notes || profile.invoiceNote
        ? `<div class="notes">

            ${
              group.primary.notes
                ? `<strong>Remarks:</strong>
                   ${escapeHtml(group.primary.notes)}`
                : ""
            }

            ${
              profile.invoiceNote
                ? `<div style="margin-top: 4px;">
                    ${escapeHtml(profile.invoiceNote)}
                   </div>`
                : ""
            }

          </div>`
        : ""
    }


    <!-- SIGNATURES -->

    <div class="signatures">

      <div class="signature">
        Customer Signature
      </div>

      <div class="signature">
        For ${escapeHtml(profile.companyName || "Zeno")}
      </div>

    </div>


    <div class="footer">
      Thank you for your purchase.
    </div>

  </div>

</body>
</html>`;
}

export function printInvoice(group) {
  const invoiceWindow = window.open(
    "",
    "_blank",
    "width=900,height=1000",
  );

  if (!invoiceWindow) {
    alert("Please allow pop-ups to print the invoice.");
    return;
  }

  const writeAndPrint = (profile) => {
    const printableHtml = generateInvoiceHtml(group, profile);

    try {
      invoiceWindow.document.open();
      invoiceWindow.document.write(printableHtml);
      invoiceWindow.document.close();

      const printWhenReady = () => {
        invoiceWindow.focus();
        invoiceWindow.print();
      };

      if (invoiceWindow.document.readyState === "complete") {
        setTimeout(printWhenReady, 100);
      } else {
        invoiceWindow.onload = () => {
          setTimeout(printWhenReady, 100);
        };
      }
    } catch {
      try {
        invoiceWindow.close();
      } catch {
        // Ignore close errors
      }
      alert("Print preview was blocked. Please retry with pop-ups enabled.");
    }
  };

  const cachedProfile = getBusinessProfile();
  writeAndPrint(cachedProfile);

  fetchAndSyncBusinessProfile().then((latestProfile) => {
    if (!latestProfile || invoiceWindow.closed) return;
    const changed =
      JSON.stringify(latestProfile) !== JSON.stringify(cachedProfile);
    if (changed) {
      writeAndPrint(latestProfile);
    }
  });
}

// ---------------------------------------------------------
// THERMAL RECEIPT HELPERS (Data, Barcode, Canvas, PDF, Print)
// ---------------------------------------------------------

export const DEFAULT_THERMAL_PAPER_WIDTH_MM = 50;
export const DEFAULT_THERMAL_PAPER_HEIGHT_MM = 120;

const resolveThermalHeightMm = (paperHeightMm) =>
  Math.max(40, Number(paperHeightMm) || DEFAULT_THERMAL_PAPER_HEIGHT_MM);

export function buildThermalBarcodeSegments(value = "") {
  const str = String(value || "ORDER");
  const segments = [];
  let cursor = 0;

  [2, 1, 1, 2].forEach((bw, i) => {
    if (i % 2 === 0) segments.push([cursor, bw]);
    cursor += bw;
  });

  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    for (let b = 0; b < 4; b++) {
      const bw = (code >> b) & 1 ? 2 : 1;
      const gap = (code >> (b + 2)) & 1 ? 2 : 1;
      segments.push([cursor, bw]);
      cursor += bw + gap;
    }
  }

  [2, 1, 1, 2].forEach((bw, i) => {
    if (i % 2 === 0) segments.push([cursor, bw]);
    cursor += bw;
  });

  return { segments, totalUnits: Math.max(cursor, 1) };
}

export function buildThermalBarcodeMarkup(value = "") {
  const { segments, totalUnits } = buildThermalBarcodeSegments(value);
  const rects = segments
    .map(
      ([sx, sw]) =>
        `<rect x="${((sx / totalUnits) * 100).toFixed(3)}" y="0" width="${Math.max(0.6, (sw / totalUnits) * 100).toFixed(3)}" height="44" fill="#000" />`,
    )
    .join("");

  return `<svg viewBox="0 0 100 44" preserveAspectRatio="none" style="width:100%;height:100%;display:block;">${rects}</svg>`;
}

const loadImage = (url) =>
  new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

const drawBarcodeToCanvas = (ctx, value, x, y, w, h) => {
  const { segments, totalUnits } = buildThermalBarcodeSegments(value);
  ctx.fillStyle = "#000000";
  for (const [sx, sw] of segments) {
    const rx = x + (sx / totalUnits) * w;
    const rw = Math.max(1, (sw / totalUnits) * w);
    ctx.fillRect(rx, y, rw, h);
  }
};

export function buildThermalReceiptData(group, profile) {
  const merged = {
    ...DEFAULT_BUSINESS_PROFILE,
    ...getBusinessProfile(),
    ...(profile || {}),
  };
  const billSource = group.lines.find((line) => line.billNo) || group.primary;
  const rawDate = group.primary.orderDate || todayStr();
  const dateObj = new Date(rawDate);
  const dateText = Number.isNaN(dateObj.getTime())
    ? formatDate(rawDate)
    : `${String(dateObj.getDate()).padStart(2, "0")}/${String(dateObj.getMonth() + 1).padStart(2, "0")}/${dateObj.getFullYear()}`;
  const cleanOrderId = baseOrderId(group.primary.orderId) || "";

  const normalizedLines = group.lines.map((line, idx) => {
    const qty = Number(line.quantity) || 0;
    const baseUnitPrice = Number(line.unitPrice) || 0;
    const regularAmount = round2(qty * baseUnitPrice);
    const hasLineTotal =
      line.lineTotal !== null &&
      line.lineTotal !== undefined &&
      line.lineTotal !== "";
    const actualAmount = hasLineTotal
      ? round2(Number(line.lineTotal) || 0)
      : regularAmount;
    const soldAboveRetail = actualAmount > regularAmount;
    const displayRate = soldAboveRetail && qty > 0
      ? round2(actualAmount / qty)
      : baseUnitPrice;
    const displayAmount = soldAboveRetail ? actualAmount : regularAmount;

    return {
      idx: idx + 1,
      name: line.product?.name || "Product",
      color: line.color || "",
      qty,
      displayRate,
      displayAmount,
      actualAmount,
    };
  });

  const subtotalValue = round2(
    normalizedLines.reduce((sum, l) => sum + l.displayAmount, 0),
  );
  const discountedSubtotal = round2(
    normalizedLines.reduce((sum, l) => sum + l.actualAmount, 0),
  );
  const discountValue = Math.max(0, round2(subtotalValue - discountedSubtotal));
  const deliveryFee = Number(group.deliveryLine?.deliveryFeeCharged) || 0;
  const grandTotalValue = Math.max(0, round2(discountedSubtotal + deliveryFee));

  const companyName = merged.companyName || "Zeno";
  const upperCompany = companyName.toUpperCase().includes("NEPAL")
    ? companyName.toUpperCase()
    : `${companyName.toUpperCase()} NEPAL`;

  return {
    logoUrl: merged.logoUrl || DEFAULT_BUSINESS_PROFILE.logoUrl,
    brandLabel: (companyName.split(" ")[0] || "ZENO").toUpperCase(),
    upperCompany,
    address: merged.address || "",
    phone: merged.phone || "",
    panNo: merged.panNo || "",
    email: merged.email || "",
    billNo: String(billSource.billNo || "").trim(),
    dateText,
    cleanOrderId,
    customerName: group.primary.pointOfContact || "Walk-in Customer",
    customerPhone: group.primary.customerPhone || "",
    lines: normalizedLines,
    subtotalValue,
    discountValue,
    deliveryFee,
    grandTotalValue,
    invoiceNote: merged.invoiceNote || "Thank you for your business!",
  };
}

export async function renderThermalReceiptCanvas(
  group,
  profile,
  paperWidthMm = DEFAULT_THERMAL_PAPER_WIDTH_MM,
  paperHeightMm = DEFAULT_THERMAL_PAPER_HEIGHT_MM,
) {
  const receipt = buildThermalReceiptData(group, profile);
  const mm = Math.max(48, Number(paperWidthMm) || DEFAULT_THERMAL_PAPER_WIDTH_MM);
  const heightMm = resolveThermalHeightMm(paperHeightMm);
  const scale = 8;
  const widthPx = Math.round(mm * scale);
  const targetHeightPx = Math.round(heightMm * scale);
  const padX = Math.round(widthPx * 0.05);
  const contentW = widthPx - padX * 2;

  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = targetHeightPx;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f7f5f0";
  ctx.fillRect(0, 0, widthPx, targetHeightPx);

  let y = Math.round(widthPx * 0.06);
  const logoImg = await loadImage(receipt.logoUrl);

  if (logoImg) {
    const logoW = Math.round(widthPx * 0.27);
    const ratio = logoW / logoImg.width;
    const drawH = logoImg.height * ratio;
    ctx.drawImage(logoImg, (widthPx - logoW) / 2, y, logoW, drawH);
    y += drawH + Math.round(widthPx * 0.045);
  }

  ctx.fillStyle = "#222222";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = `700 ${Math.round(widthPx * 0.056)}px Arial, Helvetica, sans-serif`;
  ctx.fillText(receipt.upperCompany, widthPx / 2, y, contentW);
  y += Math.round(widthPx * 0.082);

  ctx.fillStyle = "#111111";
  ctx.font = `500 ${Math.round(widthPx * 0.046)}px Arial, Helvetica, sans-serif`;
  if (receipt.address) {
    ctx.fillText(receipt.address, widthPx / 2, y, contentW);
    y += Math.round(widthPx * 0.064);
  }

  const contactParts = [
    receipt.phone ? `Tel: ${receipt.phone}` : "",
    receipt.panNo ? `PAN: ${receipt.panNo}` : "",
  ].filter(Boolean);
  if (contactParts.length) {
    ctx.fillText(contactParts.join(" | "), widthPx / 2, y, contentW);
    y += Math.round(widthPx * 0.064);
  }

  if (receipt.email) {
    ctx.fillText(receipt.email, widthPx / 2, y, contentW);
    y += Math.round(widthPx * 0.078);
  }

  const drawDashed = () => {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "#555555";
    ctx.lineWidth = Math.max(1.5, scale * 0.35);
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(widthPx - padX, y);
    ctx.stroke();
    ctx.restore();
    y += Math.round(widthPx * 0.045);
  };

  drawDashed();

  ctx.font = `800 ${Math.round(widthPx * 0.058)}px Arial, Helvetica, sans-serif`;
  ctx.fillText("SALES INVOICE", widthPx / 2, y, contentW);
  y += Math.round(widthPx * 0.08);

  ctx.textAlign = "left";
  ctx.font = `500 ${Math.round(widthPx * 0.045)}px Arial, Helvetica, sans-serif`;
  const billDateLine = [
    receipt.billNo ? `Bill No.: ${receipt.billNo}` : "",
    `Date: ${receipt.dateText}`,
  ]
    .filter(Boolean)
    .join(" | ");
  ctx.fillText(billDateLine, padX, y, contentW);
  y += Math.round(widthPx * 0.062);

  if (receipt.cleanOrderId) {
    ctx.fillText(`Order No: ${receipt.cleanOrderId}`, padX, y, contentW);
    y += Math.round(widthPx * 0.076);
  }

  drawDashed();

  ctx.font = `700 ${Math.round(widthPx * 0.045)}px Arial, Helvetica, sans-serif`;
  ctx.fillText("CUSTOMER DETAILS:", padX, y, contentW);
  y += Math.round(widthPx * 0.062);

  ctx.font = `500 ${Math.round(widthPx * 0.045)}px Arial, Helvetica, sans-serif`;
  ctx.fillText(`Name: ${receipt.customerName}`, padX, y, contentW);
  y += Math.round(widthPx * 0.062);

  if (receipt.customerPhone) {
    ctx.fillText(`Phone: ${receipt.customerPhone}`, padX, y, contentW);
    y += Math.round(widthPx * 0.076);
  }

  drawDashed();

  const colIdxX = padX;
  const colItemX = padX + contentW * 0.08;
  const colQtyX = padX + contentW * 0.56;
  const colRateX = padX + contentW * 0.78;
  const colAmtX = widthPx - padX;

  ctx.font = `700 ${Math.round(widthPx * 0.039)}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText("#", colIdxX, y, contentW * 0.06);
  ctx.fillText("ITEM", colItemX, y, contentW * 0.43);
  ctx.textAlign = "center";
  ctx.fillText("QTY", colQtyX, y, contentW * 0.1);
  ctx.textAlign = "right";
  ctx.fillText("RATE", colRateX, y, contentW * 0.18);
  ctx.fillText("AMT", colAmtX, y, contentW * 0.2);
  y += Math.round(widthPx * 0.056);

  drawDashed();

  for (const item of receipt.lines) {
    ctx.font = `500 ${Math.round(widthPx * 0.04)}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillText(String(item.idx), colIdxX, y, contentW * 0.06);
    ctx.fillText(item.name, colItemX, y, contentW * 0.43);
    ctx.textAlign = "center";
    ctx.fillText(String(item.qty), colQtyX, y, contentW * 0.1);
    ctx.textAlign = "right";
    ctx.fillText(formatLabelMoneyText(item.displayRate), colRateX, y, contentW * 0.18);
    ctx.fillText(formatLabelMoneyText(item.displayAmount), colAmtX, y, contentW * 0.2);
    y += Math.round(widthPx * 0.058);

    if (item.color) {
      ctx.textAlign = "left";
      ctx.fillText(`(${item.color})`, colItemX, y, contentW * 0.43);
      y += Math.round(widthPx * 0.062);
    }
  }

  drawDashed();

  const drawSummaryRow = (label, val, bold = false) => {
    ctx.font = `${bold ? 700 : 500} ${Math.round(widthPx * (bold ? 0.049 : 0.045))}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText(label, widthPx - padX - contentW * 0.3, y);
    ctx.fillText(val, widthPx - padX, y);
    y += Math.round(widthPx * 0.068);
  };

  drawSummaryRow("Subtotal:", formatMoneyText(receipt.subtotalValue));
  if (receipt.discountValue > 0) {
    drawSummaryRow("Discount:", `-${formatMoneyText(receipt.discountValue)}`);
  }
  drawSummaryRow("Delivery Charge:", formatMoneyText(receipt.deliveryFee));
  drawSummaryRow("GRAND TOTAL:", formatMoneyText(receipt.grandTotalValue), true);

  y += Math.round(widthPx * 0.02);
  drawDashed();

  y += Math.round(widthPx * 0.14);
  ctx.font = `500 ${Math.round(widthPx * 0.045)}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = "right";
  ctx.fillText("Signature:", widthPx - padX, y);
  y += Math.round(widthPx * 0.05);

  ctx.strokeStyle = "#333333";
  ctx.lineWidth = Math.max(1.5, scale * 0.35);
  ctx.beginPath();
  ctx.moveTo(widthPx - padX - contentW * 0.42, y);
  ctx.lineTo(widthPx - padX, y);
  ctx.stroke();
  y += Math.round(widthPx * 0.06);

  drawDashed();

  ctx.textAlign = "center";
  ctx.font = `500 ${Math.round(widthPx * 0.046)}px Arial, Helvetica, sans-serif`;
  ctx.fillText(receipt.invoiceNote, widthPx / 2, y, contentW);
  y += Math.round(widthPx * 0.075);

  if (receipt.cleanOrderId) {
    const bcW = Math.round(contentW * 0.56);
    const bcH = Math.round(widthPx * 0.15);
    const bcX = (widthPx - bcW) / 2;
    drawBarcodeToCanvas(ctx, receipt.cleanOrderId, bcX, y, bcW, bcH);
    y += bcH + Math.round(widthPx * 0.02);

    ctx.font = `500 ${Math.round(widthPx * 0.043)}px Arial, Helvetica, sans-serif`;
    ctx.fillText(receipt.cleanOrderId, widthPx / 2, y);
    y += Math.round(widthPx * 0.06);
  }

  const finalHeight = Math.max(targetHeightPx, y + Math.round(widthPx * 0.05));
  if (finalHeight === targetHeightPx) {
    return canvas;
  }

  const expanded = document.createElement("canvas");
  expanded.width = widthPx;
  expanded.height = finalHeight;
  const ectx = expanded.getContext("2d");
  ectx.fillStyle = "#f7f5f0";
  ectx.fillRect(0, 0, widthPx, finalHeight);
  ectx.drawImage(canvas, 0, 0);
  return expanded;
}

export function buildThermalPdfFromCanvas(canvas, widthPt, heightPt) {
  const encoder = new TextEncoder();
  const chunks = [];
  let offset = 0;

  const pushStr = (s) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushBytes = (bytes) => {
    chunks.push(bytes);
    offset += bytes.length;
  };

  const dataUrl = canvas.toDataURL("image/jpeg", 0.98);
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  const catalogId = 1;
  const pagesId = 2;
  const imgId = 3;
  const contentId = 4;
  const pageId = 5;

  const streamCmd = `q ${widthPt.toFixed(2)} 0 0 ${heightPt.toFixed(2)} 0 0 cm /Im3 Do Q`;

  const objects = [
    `${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`,
    `${pagesId} 0 obj\n<< /Type /Pages /Kids [${pageId} 0 R] /Count 1 >>\nendobj\n`,
    {
      header: `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
      bytes,
      footer: `\nendstream\nendobj\n`,
    },
    `${contentId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`,
    `${pageId} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${widthPt.toFixed(2)} ${heightPt.toFixed(2)}] /Resources << /XObject << /Im3 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
  ];

  pushStr("%PDF-1.4\n");
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets[i + 1] = offset;
    const obj = objects[i];
    if (typeof obj === "string") {
      pushStr(obj);
    } else {
      pushStr(obj.header);
      pushBytes(obj.bytes);
      pushStr(obj.footer);
    }
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let id = 1; id <= objects.length; id++) {
    pushStr(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const totalLen = chunks.reduce((sum, b) => sum + b.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const b of chunks) {
    out.set(b, pos);
    pos += b.length;
  }
  return new Blob([out], { type: "application/pdf" });
}

export function triggerBillingDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadThermalPng(
  group,
  profile,
  paperWidthMm = DEFAULT_THERMAL_PAPER_WIDTH_MM,
  paperHeightMm = DEFAULT_THERMAL_PAPER_HEIGHT_MM,
) {
  const mm = Math.max(48, Number(paperWidthMm) || DEFAULT_THERMAL_PAPER_WIDTH_MM);
  const heightMm = resolveThermalHeightMm(paperHeightMm);
  const canvas = await renderThermalReceiptCanvas(group, profile, mm, heightMm);
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) return;
  const safeId = String(baseOrderId(group.primary.orderId) || "order").replace(/[^a-zA-Z0-9_-]/g, "");
  triggerBillingDownload(blob, `bill-${safeId}-${mm}x${heightMm}mm.png`);
}

export async function downloadThermalPdf(
  group,
  profile,
  paperWidthMm = DEFAULT_THERMAL_PAPER_WIDTH_MM,
  paperHeightMm = DEFAULT_THERMAL_PAPER_HEIGHT_MM,
) {
  const mm = Math.max(48, Number(paperWidthMm) || DEFAULT_THERMAL_PAPER_WIDTH_MM);
  const heightMm = resolveThermalHeightMm(paperHeightMm);
  const canvas = await renderThermalReceiptCanvas(group, profile, mm, heightMm);
  const ptPerMm = 72 / 25.4;
  const widthPt = mm * ptPerMm;
  const heightPt = (canvas.height / canvas.width) * widthPt;
  const pdfBlob = buildThermalPdfFromCanvas(canvas, widthPt, heightPt);
  const safeId = String(baseOrderId(group.primary.orderId) || "order").replace(/[^a-zA-Z0-9_-]/g, "");
  triggerBillingDownload(pdfBlob, `bill-${safeId}-${mm}x${heightMm}mm.pdf`);
}

export function printThermalInvoice(
  group,
  profile,
  paperWidthMm = DEFAULT_THERMAL_PAPER_WIDTH_MM,
  paperHeightMm = DEFAULT_THERMAL_PAPER_HEIGHT_MM,
) {
  const mm = Math.max(48, Number(paperWidthMm) || DEFAULT_THERMAL_PAPER_WIDTH_MM);
  const heightMm = resolveThermalHeightMm(paperHeightMm);
  const receipt = buildThermalReceiptData(group, profile);

  const itemRowsHtml = receipt.lines
    .map(
      (item) => `
      <div class="item-row">
        <span class="c-idx">${item.idx}</span>
        <span class="c-item">${escapeHtml(item.name)}${item.color ? `<br/><span class="c-color">(${escapeHtml(item.color)})</span>` : ""}</span>
        <span class="c-qty">${item.qty}</span>
        <span class="c-rate">${escapeHtml(formatLabelMoneyText(item.displayRate))}</span>
        <span class="c-amt">${escapeHtml(formatLabelMoneyText(item.displayAmount))}</span>
      </div>
    `,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Thermal Bill - ${escapeHtml(receipt.cleanOrderId || "Order")}</title>
  <style>
    @page {
      size: ${mm}mm ${heightMm}mm;
      margin: 0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: ${mm}mm;
      min-height: ${heightMm}mm;
      font-family: Arial, Helvetica, sans-serif;
      color: #111;
      background: #fff;
      padding: 4mm 3.5mm;
      font-size: ${Math.max(9, mm * 0.135)}px;
    }
    .center { text-align: center; }
    .logo { width: 22mm; height: auto; object-fit: contain; display: block; margin: 0 auto 2mm; }
    .company { font-size: ${Math.max(10, mm * 0.15)}px; font-weight: 700; color: #222; margin-top: 1mm; }
    .meta { font-size: ${Math.max(8.5, mm * 0.125)}px; line-height: 1.4; margin-top: 1mm; }
    .dash { border-top: 1px dashed #555; margin: 2.5mm 0; }
    .title { font-size: ${Math.max(11, mm * 0.165)}px; font-weight: 800; text-align: center; margin-bottom: 1.5mm; }
    .row { font-size: ${Math.max(8.5, mm * 0.125)}px; line-height: 1.45; }
    .bold { font-weight: 700; }
    .hdr-row, .item-row { display: flex; gap: 1mm; font-size: ${Math.max(8.2, mm * 0.12)}px; }
    .hdr-row { font-weight: 700; }
    .item-row { margin-bottom: 1.5mm; }
    .c-idx { width: 6%; }
    .c-item { width: 44%; }
    .c-qty { width: 10%; text-align: center; }
    .c-rate { width: 20%; text-align: right; }
    .c-amt { width: 20%; text-align: right; }
    .c-color { color: #333; }
    .sum-row { display: flex; justify-content: space-between; font-size: ${Math.max(8.8, mm * 0.13)}px; margin-bottom: 1mm; }
    .grand { font-weight: 800; font-size: ${Math.max(10, mm * 0.145)}px; }
    .sig-wrap { display: flex; justify-content: flex-end; margin: 6mm 0 2mm; }
    .sig-box { width: 45%; text-align: right; font-size: ${Math.max(8.8, mm * 0.13)}px; border-bottom: 1px solid #333; padding-bottom: 3mm; }
    .note { text-align: center; font-size: ${Math.max(9, mm * 0.135)}px; margin: 2mm 0; }
    .barcode { width: 62%; height: 11mm; margin: 2mm auto 1mm; }
    .barcode-text { text-align: center; font-size: ${Math.max(8.5, mm * 0.125)}px; }
  </style>
</head>
<body>
  ${receipt.logoUrl ? `<img src="${escapeHtml(receipt.logoUrl)}" alt="" class="logo" />` : ""}
  <div class="center company">${escapeHtml(receipt.upperCompany)}</div>
  ${receipt.address ? `<div class="center meta">${escapeHtml(receipt.address)}</div>` : ""}
  ${receipt.phone || receipt.panNo ? `<div class="center meta">${escapeHtml([receipt.phone ? `Tel: ${receipt.phone}` : "", receipt.panNo ? `PAN: ${receipt.panNo}` : ""].filter(Boolean).join(" | "))}</div>` : ""}
  ${receipt.email ? `<div class="center meta">${escapeHtml(receipt.email)}</div>` : ""}
  <div class="dash"></div>
  <div class="title">SALES INVOICE</div>
  <div class="row">${escapeHtml([receipt.billNo ? `Bill No.: ${receipt.billNo}` : "", `Date: ${receipt.dateText}`].filter(Boolean).join(" | "))}</div>
  ${receipt.cleanOrderId ? `<div class="row">Order No: ${escapeHtml(receipt.cleanOrderId)}</div>` : ""}
  <div class="dash"></div>
  <div class="row bold">CUSTOMER DETAILS:</div>
  <div class="row">Name: ${escapeHtml(receipt.customerName)}</div>
  ${receipt.customerPhone ? `<div class="row">Phone: ${escapeHtml(receipt.customerPhone)}</div>` : ""}
  <div class="dash"></div>
  <div class="hdr-row">
    <span class="c-idx">#</span>
    <span class="c-item">ITEM</span>
    <span class="c-qty">QTY</span>
    <span class="c-rate">RATE</span>
    <span class="c-amt">AMT</span>
  </div>
  <div class="dash"></div>
  ${itemRowsHtml}
  <div class="dash"></div>
  <div class="sum-row"><span>Subtotal:</span><span>${escapeHtml(formatMoneyText(receipt.subtotalValue))}</span></div>
  ${receipt.discountValue > 0 ? `<div class="sum-row"><span>Discount:</span><span>-${escapeHtml(formatMoneyText(receipt.discountValue))}</span></div>` : ""}
  <div class="sum-row"><span>Delivery Charge:</span><span>${escapeHtml(formatMoneyText(receipt.deliveryFee))}</span></div>
  <div class="sum-row grand"><span>GRAND TOTAL:</span><span>${escapeHtml(formatMoneyText(receipt.grandTotalValue))}</span></div>
  <div class="dash"></div>
  <div class="sig-wrap"><div class="sig-box">Signature:</div></div>
  <div class="dash"></div>
  <div class="note">${escapeHtml(receipt.invoiceNote)}</div>
  ${receipt.cleanOrderId ? `<div class="barcode">${buildThermalBarcodeMarkup(receipt.cleanOrderId)}</div><div class="barcode-text">${escapeHtml(receipt.cleanOrderId)}</div>` : ""}
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
        window.close();
      }, 200);
    };
  </script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=420,height=720");
  if (!win) {
    alert("Please allow pop-ups to print the thermal bill.");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
