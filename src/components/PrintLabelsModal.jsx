import { useEffect, useRef, useState } from "react";
import { X, Printer, Download } from "lucide-react";
import { fetchBusinessProfile } from "../api/businessProfile";

const DEFAULT_LOGO_URL =
  "https://wsrv.nl/?url=https%3A%2F%2Fcdn.zalient.shop%2Fshops%2Fshop_1769109112_0a83031d20aaa650.png&w=1920&q=80&output=webp&we&default=1";

// Generates a deterministic SVG barcode (no external dependency required)
function BarcodeSvg({ value = "" }) {
  const str = String(value || "ORDER");
  const bars = [];
  let x = 0;

  // Start guard
  [2, 1, 1, 2].forEach((w, i) => {
    if (i % 2 === 0) bars.push(<rect key={`s${i}`} x={x} y={0} width={w} height={40} fill="#000" />);
    x += w;
  });

  // Data bars derived from character codes
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    for (let b = 0; b < 4; b++) {
      const w = (code >> b) & 1 ? 2 : 1;
      const gap = (code >> (b + 2)) & 1 ? 2 : 1;
      bars.push(<rect key={`d${i}-${b}`} x={x} y={0} width={w} height={40} fill="#000" />);
      x += w + gap;
    }
  }

  // Stop guard
  [2, 1, 1, 2].forEach((w, i) => {
    if (i % 2 === 0) bars.push(<rect key={`e${i}`} x={x} y={0} width={w} height={40} fill="#000" />);
    x += w;
  });

  return (
    <svg
      viewBox={`0 0 ${Math.max(x, 1)} 40`}
      preserveAspectRatio="none"
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      {bars}
    </svg>
  );
}

const buildBarcodeMarkup = (value = "") => {
  const str = String(value || "ORDER");
  let rects = "";
  let x = 0;

  [2, 1, 1, 2].forEach((w, i) => {
    if (i % 2 === 0) rects += `<rect x="${x}" y="0" width="${w}" height="40" fill="#000" />`;
    x += w;
  });

  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    for (let b = 0; b < 4; b++) {
      const w = (code >> b) & 1 ? 2 : 1;
      const gap = (code >> (b + 2)) & 1 ? 2 : 1;
      rects += `<rect x="${x}" y="0" width="${w}" height="40" fill="#000" />`;
      x += w + gap;
    }
  }

  [2, 1, 1, 2].forEach((w, i) => {
    if (i % 2 === 0) rects += `<rect x="${x}" y="0" width="${w}" height="40" fill="#000" />`;
    x += w;
  });

  return `<svg viewBox="0 0 ${Math.max(x, 1)} 40" preserveAspectRatio="none" style="width:100%;height:100%;display:block;">${rects}</svg>`;
};

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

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

  const totalUnits = Math.max(cursor, 1);
  ctx.fillStyle = "#000000";
  for (const [sx, sw] of segments) {
    const rx = x + (sx / totalUnits) * w;
    const rw = Math.max(1, (sw / totalUnits) * w);
    ctx.fillRect(rx, y, rw, h);
  }
};

// Builds a valid multi-page PDF embedding JPEG-compressed label canvases
function buildPdfFromCanvases(canvases, widthPt, heightPt) {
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

  const objects = [];
  const addObj = (bodyFn) => {
    const id = objects.length + 1;
    objects.push({ id, bodyFn });
    return id;
  };

  const catalogId = addObj(() => "");
  const pagesId = addObj(() => "");
  const pageIds = [];

  const imgEntries = canvases.map((canvas) => {
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    const base64 = dataUrl.split(",")[1] || "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const imgId = addObj(() => "");
    const contentId = addObj(() => "");
    const pageId = addObj(() => "");
    pageIds.push(pageId);

    return {
      canvas,
      bytes,
      imgId,
      contentId,
      pageId,
      name: `Im${imgId}`,
    };
  });

  const objectBodies = new Map();
  objectBodies.set(catalogId, `${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`);
  objectBodies.set(
    pagesId,
    `${pagesId} 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>\nendobj\n`
  );

  for (const item of imgEntries) {
    objectBodies.set(
      item.imgId,
      {
        header: `${item.imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${item.canvas.width} /Height ${item.canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${item.bytes.length} >>\nstream\n`,
        bytes: item.bytes,
        footer: `\nendstream\nendobj\n`,
      }
    );

    const streamCmd = `q ${widthPt.toFixed(2)} 0 0 ${heightPt.toFixed(2)} 0 0 cm /${item.name} Do Q`;
    objectBodies.set(
      item.contentId,
      `${item.contentId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`
    );

    objectBodies.set(
      item.pageId,
      `${item.pageId} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${widthPt.toFixed(2)} ${heightPt.toFixed(2)}] /Resources << /XObject << /${item.name} ${item.imgId} 0 R >> >> /Contents ${item.contentId} 0 R >>\nendobj\n`
    );
  }

  pushStr("%PDF-1.4\n");
  const offsets = [0];
  for (let id = 1; id <= objects.length; id++) {
    offsets[id] = offset;
    const entry = objectBodies.get(id);
    if (typeof entry === "string") {
      pushStr(entry);
    } else {
      pushStr(entry.header);
      pushBytes(entry.bytes);
      pushStr(entry.footer);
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

export default function PrintLabelsModal({ groups = [], onClose }) {
  const [labelWidth, setLabelWidth] = useState(50);
  const [labelHeight, setLabelHeight] = useState(25);
  const [labelUnit, setLabelUnit] = useState("cm"); // default 50*25 cm
  const [exporting, setExporting] = useState(null); // "png" | "pdf" | null
  const [previewIndex, setPreviewIndex] = useState(0);
  const touchStartXRef = useRef(null);
  const [businessProfile, setBusinessProfile] = useState({
    companyName: "ZENO",
    logoUrl: DEFAULT_LOGO_URL,
    phone: "",
  });

  useEffect(() => {
    setPreviewIndex(0);
  }, [groups.length]);

  useEffect(() => {
    fetchBusinessProfile()
      .then((data) => {
        if (data) {
          setBusinessProfile({
            companyName: data.companyName || "ZENO",
            logoUrl: data.logoUrl || DEFAULT_LOGO_URL,
            phone: data.phone || "",
          });
        }
      })
      .catch(() => {
        // Keep defaults if profile endpoint isn't reachable
      });
  }, []);

  const renderLabelCanvases = async () => {
    const w = Math.max(1, Number(labelWidth) || 50);
    const h = Math.max(1, Number(labelHeight) || 25);
    const aspect = w / h;
    const baseHeightPx = 600;
    const canvasH = baseHeightPx;
    const canvasW = Math.max(300, Math.round(baseHeightPx * aspect));

    const logoImg = await loadImage(businessProfile.logoUrl || DEFAULT_LOGO_URL);
    const businessPhone = businessProfile.phone || "";

    return groups.map((group) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext("2d");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvasW, canvasH);

      const padX = canvasW * 0.045;
      const padY = canvasH * 0.05;

      // Top-left logo
      const leftW = canvasW * 0.56;
      if (logoImg) {
        const logoH = canvasH * 0.34;
        const scale = Math.min(leftW / logoImg.width, logoH / logoImg.height);
        const drawW = logoImg.width * scale;
        const drawH = logoImg.height * scale;
        ctx.drawImage(logoImg, padX, padY, drawW, drawH);
      }

      // Business phone below logo
      if (businessPhone) {
        ctx.fillStyle = "#000000";
        ctx.font = `500 ${Math.round(canvasH * 0.11)}px Arial, Helvetica, sans-serif`;
        ctx.textBaseline = "top";
        ctx.fillText(businessPhone, padX, padY + canvasH * 0.38);
      }

      // Top-right corner: product & colour above barcode, barcode at top-right, order ID below
      const rightW = canvasW * 0.37;
      const productText = [group.productNames.join(", "), group.colors.join(", ")]
        .filter(Boolean)
        .join("–");
      const orderIdText = group.orderIds[0] || "—";

      const productFontSize = Math.round(canvasH * 0.085);
      const barcodeGap = canvasH * 0.015;
      const barcodeW = rightW;
      const barcodeH = canvasH * 0.26;
      const barcodeX = canvasW - barcodeW;
      const barcodeY = productFontSize + barcodeGap;

      ctx.fillStyle = "#000000";
      ctx.font = `500 ${productFontSize}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(productText || "—", barcodeX + barcodeW / 2, 0, barcodeW);

      drawBarcodeToCanvas(ctx, orderIdText, barcodeX, barcodeY, barcodeW, barcodeH);

      ctx.textBaseline = "top";
      ctx.font = `500 ${Math.round(canvasH * 0.1)}px Arial, Helvetica, sans-serif`;
      ctx.fillText(orderIdText, barcodeX + barcodeW / 2, barcodeY + barcodeH + canvasH * 0.025, barcodeW);
      ctx.textAlign = "left";

      // Bottom-left customer name & phone
      const customerName = group.customer || "Customer";
      const customerPhone = group.phone && group.phone !== "—" ? group.phone : "";
      const phoneFontSize = Math.round(canvasH * 0.115);
      const nameFontSize = Math.round(canvasH * 0.22);

      const bottomY = canvasH - padY;
      if (customerPhone) {
        ctx.fillStyle = "#000000";
        ctx.font = `500 ${phoneFontSize}px Arial, Helvetica, sans-serif`;
        ctx.textBaseline = "bottom";
        ctx.fillText(customerPhone, padX, bottomY, canvasW - padX * 2);
      }

      const nameY = customerPhone ? bottomY - phoneFontSize * 1.45 : bottomY;
      ctx.fillStyle = "#000000";
      ctx.font = `900 ${nameFontSize}px Arial, Helvetica, sans-serif`;
      ctx.textBaseline = "bottom";
      ctx.fillText(customerName, padX, nameY, canvasW - padX * 2);

      return { canvas, orderIdText };
    });
  };

  const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPng = async () => {
    if (groups.length === 0 || exporting) return;
    setExporting("png");
    try {
      const items = await renderLabelCanvases();
      for (let i = 0; i < items.length; i++) {
        const { canvas, orderIdText } = items[i];
        const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
        if (blob) {
          const safeId = String(orderIdText || `label-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, "");
          triggerDownload(blob, `label-${safeId || i + 1}.png`);
        }
      }
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (groups.length === 0 || exporting) return;
    setExporting("pdf");
    try {
      const items = await renderLabelCanvases();
      const w = Math.max(1, Number(labelWidth) || 50);
      const h = Math.max(1, Number(labelHeight) || 25);
      const ptPerUnit = labelUnit === "mm" ? 72 / 25.4 : 72 / 2.54;
      const pdfBlob = buildPdfFromCanvases(
        items.map((x) => x.canvas),
        w * ptPerUnit,
        h * ptPerUnit
      );
      triggerDownload(pdfBlob, `labels-${w}x${h}${labelUnit}.pdf`);
    } finally {
      setExporting(null);
    }
  };

  const handlePrintLabels = () => {
    if (groups.length === 0) return;

    const w = Math.max(1, Number(labelWidth) || 50);
    const h = Math.max(1, Number(labelHeight) || 25);
    const unit = labelUnit === "mm" ? "mm" : "cm";

    const pagesHtml = groups
      .map((group) => {
        const productText = [
          group.productNames.join(", "),
          group.colors.join(", "),
        ]
          .filter(Boolean)
          .join("–");
        const orderIdText = group.orderIds[0] || "—";
        const customerName = group.customer || "Customer";
        const customerPhone = group.phone && group.phone !== "—" ? group.phone : "";
        const businessPhone = businessProfile.phone || "";
        const logoUrl = businessProfile.logoUrl || DEFAULT_LOGO_URL;

        return `
          <div class="label-page">
            <div class="top-row">
              <div class="left-col">
                <div class="brand-row">
                  <img src="${escapeHtml(logoUrl)}" alt="" class="brand-logo" />
                </div>
                ${businessPhone ? `<div class="biz-phone">${escapeHtml(businessPhone)}</div>` : ""}
              </div>
              <div class="right-col">
                <div class="product-line">${escapeHtml(productText || "—")}</div>
                <div class="barcode-wrap">${buildBarcodeMarkup(orderIdText)}</div>
                <div class="order-id">${escapeHtml(orderIdText)}</div>
              </div>
            </div>
            <div class="bottom-row">
              <div class="customer-name">${escapeHtml(customerName)}</div>
              ${customerPhone ? `<div class="customer-phone">${escapeHtml(customerPhone)}</div>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    const printWin = window.open("", "_blank", "width=800,height=600");
    if (!printWin) return;

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Print Labels</title>
          <style>
            @page {
              size: ${w}${unit} ${h}${unit};
              margin: 0;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
            }
            html, body {
              width: ${w}${unit};
              height: ${h}${unit};
              font-family: Arial, Helvetica, sans-serif;
              background: #fff;
              color: #000;
            }
            .label-page {
              width: ${w}${unit};
              height: ${h}${unit};
              padding: 3.5% 4.5%;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              page-break-after: always;
              break-after: page;
              overflow: hidden;
              position: relative;
            }
            .label-page:last-child {
              page-break-after: auto;
              break-after: auto;
            }
            .top-row {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              gap: 4%;
              height: 58%;
            }
            .left-col {
              width: 56%;
              display: flex;
              flex-direction: column;
              justify-content: flex-start;
              gap: 6%;
            }
            .brand-row {
              display: flex;
              align-items: center;
              gap: 4%;
            }
            .brand-logo {
              height: ${h * 0.34}${unit};
              max-width: 100%;
              object-fit: contain;
              flex-shrink: 0;
            }
            .biz-phone {
              font-size: ${h * 0.11}${unit};
              font-weight: 500;
              letter-spacing: 0.06em;
              color: #000;
              margin-top: ${h * 0.04}${unit};
            }
            .right-col {
              position: absolute;
              top: 0;
              right: 0;
              width: 37%;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: flex-start;
            }
            .product-line {
              font-size: ${h * 0.085}${unit};
              font-weight: 500;
              text-align: center;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              width: 100%;
              margin-bottom: ${h * 0.015}${unit};
            }
            .barcode-wrap {
              width: 100%;
              height: ${h * 0.26}${unit};
            }
            .order-id {
              font-size: ${h * 0.1}${unit};
              font-weight: 500;
              letter-spacing: 0.03em;
              margin-top: ${h * 0.025}${unit};
              text-align: center;
            }
            .bottom-row {
              display: flex;
              flex-direction: column;
              justify-content: flex-end;
              gap: 2%;
            }
            .customer-name {
              font-size: ${h * 0.22}${unit};
              font-weight: 900;
              line-height: 1.35;
              letter-spacing: 0.02em;
              margin-bottom: ${h * 0.03}${unit};
              color: #000;
            }
            .customer-phone {
              font-size: ${h * 0.115}${unit};
              font-weight: 500;
              letter-spacing: 0.06em;
              line-height: 1.1;
              margin-bottom: ${h * 0.02}${unit};
              color: #000;
            }
          </style>
        </head>
        <body>
          ${pagesHtml}
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
                window.close();
              }, 250);
            };
          </script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const safeIndex = Math.min(previewIndex, Math.max(groups.length - 1, 0));
  const previewGroup = groups[safeIndex];
  const previewProductText = previewGroup
    ? [previewGroup.productNames.join(", "), previewGroup.colors.join(", ")]
        .filter(Boolean)
        .join("–")
    : "";
  const previewOrderId = previewGroup?.orderIds[0] || "—";
  const previewRatio =
    Number(labelWidth) > 0 && Number(labelHeight) > 0
      ? `${labelWidth} / ${labelHeight}`
      : "2 / 1";

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null || groups.length <= 1) return;
    const endX = e.changedTouches?.[0]?.clientX ?? touchStartXRef.current;
    const diff = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(diff) < 35) return;
    if (diff < 0) {
      setPreviewIndex((i) => Math.min(groups.length - 1, i + 1));
    } else {
      setPreviewIndex((i) => Math.max(0, i - 1));
    }
  };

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
            Print Labels ({groups.length})
          </p>
          <button onClick={onClose} className="text-muted hover:text-ink">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Size Controls */}
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-wide text-muted">Label size</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min="1"
                step="1"
                value={labelWidth}
                onChange={(e) => setLabelWidth(e.target.value)}
                className="w-20 px-2.5 py-1.5 text-sm bg-paper rounded-md border border-line"
                aria-label="Label width"
              />
              <span className="text-sm text-muted">×</span>
              <input
                type="number"
                min="1"
                step="1"
                value={labelHeight}
                onChange={(e) => setLabelHeight(e.target.value)}
                className="w-20 px-2.5 py-1.5 text-sm bg-paper rounded-md border border-line"
                aria-label="Label height"
              />
              <select
                value={labelUnit}
                onChange={(e) => setLabelUnit(e.target.value)}
                className="px-2.5 py-1.5 text-sm bg-paper rounded-md border border-line"
                aria-label="Label unit"
              >
                <option value="cm">cm</option>
                <option value="mm">mm</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                { label: "50×25 cm (Default)", w: 50, h: 25, u: "cm" },
                { label: "50×25 mm", w: 50, h: 25, u: "mm" },
                { label: "40×20 mm", w: 40, h: 20, u: "mm" },
                { label: "50×30 mm", w: 50, h: 30, u: "mm" },
                { label: "100×50 mm", w: 100, h: 50, u: "mm" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setLabelWidth(preset.w);
                    setLabelHeight(preset.h);
                    setLabelUnit(preset.u);
                  }}
                  className={`text-[11px] px-2 py-1 rounded border transition-colors ${
                    Number(labelWidth) === preset.w &&
                    Number(labelHeight) === preset.h &&
                    labelUnit === preset.u
                      ? "border-moss bg-moss-light/40 text-ink font-medium"
                      : "border-line bg-paper text-muted hover:text-ink"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Preview matching the exact label layout */}
          {previewGroup && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-wide text-muted">
                  Preview ({groups.length > 1 ? `${safeIndex + 1} of ${groups.length}` : "1 label"})
                </p>
                {groups.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                      disabled={safeIndex === 0}
                      className="text-[11px] px-2 py-0.5 rounded border border-line bg-paper text-ink disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewIndex((i) => Math.min(groups.length - 1, i + 1))}
                      disabled={safeIndex === groups.length - 1}
                      className="text-[11px] px-2 py-0.5 rounded border border-line bg-paper text-ink disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
              <div
                className="bg-paper border border-line rounded-md p-3 flex items-center justify-center touch-pan-y select-none"
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
              >
                <div
                  className="relative bg-white text-black border border-gray-300 shadow-sm w-full max-w-[380px] p-[3.5%_4.5%] flex flex-col justify-between overflow-hidden"
                  style={{ aspectRatio: previewRatio }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-[56%] flex flex-col gap-1">
                      <div className="flex items-center">
                        <img
                          src={businessProfile.logoUrl || DEFAULT_LOGO_URL}
                          alt=""
                          className="h-11 max-w-full object-contain shrink-0"
                        />
                      </div>
                      {businessProfile.phone && (
                        <div className="text-sm font-medium tracking-wider text-black mt-0.5">
                          {businessProfile.phone}
                        </div>
                      )}
                    </div>
                    <div className="absolute top-0 right-0 w-[37%] flex flex-col items-center">
                      <div className="text-[11px] font-medium text-center truncate w-full mb-0.5">
                        {previewProductText || "—"}
                      </div>
                      <div className="w-full h-9">
                        <BarcodeSvg value={previewOrderId} />
                      </div>
                      <div className="text-xs font-medium tracking-wide mt-0.5">
                        {previewOrderId}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col justify-end">
                    <div className="text-2xl font-black leading-relaxed tracking-wide mb-1 text-black">
                      {previewGroup.customer || "Customer"}
                    </div>
                    {previewGroup.phone && previewGroup.phone !== "—" && (
                      <div className="text-sm font-medium tracking-wider leading-tight text-black">
                        {previewGroup.phone}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-line flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exporting !== null}
            className="flex-1 min-w-[110px] flex items-center justify-center gap-1.5 py-2.5 px-3 text-sm font-medium rounded-md border border-line bg-paper text-ink hover:border-moss hover:text-moss-dark disabled:opacity-50 transition-colors"
          >
            <Download size={15} />
            {exporting === "png" ? "Saving…" : "PNG"}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exporting !== null}
            className="flex-1 min-w-[110px] flex items-center justify-center gap-1.5 py-2.5 px-3 text-sm font-medium rounded-md border border-line bg-paper text-ink hover:border-moss hover:text-moss-dark disabled:opacity-50 transition-colors"
          >
            <Download size={15} />
            {exporting === "pdf" ? "Saving…" : "PDF"}
          </button>
          <button
            type="button"
            onClick={handlePrintLabels}
            disabled={exporting !== null}
            className="flex-[1.4] min-w-[140px] flex items-center justify-center gap-2 bg-moss text-white text-sm font-medium py-2.5 px-3 rounded-md hover:bg-moss-dark disabled:opacity-50 transition-colors"
          >
            <Printer size={15} />
            Print {groups.length}
          </button>
        </div>
      </div>
    </div>
  );
}