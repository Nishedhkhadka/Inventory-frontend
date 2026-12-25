import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Printer, Download } from "lucide-react";
import { fetchBusinessProfile } from "../api/businessProfile";

const DEFAULT_LOGO_URL =
  "https://wsrv.nl/?url=https%3A%2F%2Fcdn.zalient.shop%2Fshops%2Fshop_1769109112_0a83031d20aaa650.png&w=1920&q=80&output=webp&we&default=1";

let cachedBusinessProfile = null;

const sanitizeCompanyName = (name) => {
  const cleaned = String(name || "ZENO")
    .replace(/\bzeno\s*nepal\b/gi, "ZENO")
    .trim();
  return cleaned || "ZENO";
};

const getCustomerNameScale = (name) => {
  const len = String(name || "").trim().length;
  if (len <= 12) return 1;
  if (len <= 18) return 0.84;
  if (len <= 24) return 0.7;
  if (len <= 32) return 0.58;
  return 0.48;
};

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
  const [logoBroken, setLogoBroken] = useState(false);
  const touchStartXRef = useRef(null);
  const [businessProfile, setBusinessProfile] = useState(() => ({
    companyName: cachedBusinessProfile?.companyName || "ZENO",
    logoUrl: cachedBusinessProfile?.logoUrl || DEFAULT_LOGO_URL,
    phone: cachedBusinessProfile?.phone || "",
  }));

  useEffect(() => {
    setPreviewIndex(0);
  }, [groups.length]);

  useEffect(() => {
    let active = true;
    const targetLogo = businessProfile.logoUrl || DEFAULT_LOGO_URL;
    const preloader = new Image();
    preloader.src = targetLogo;

    fetchBusinessProfile()
      .then((data) => {
        if (!active || !data) return;
        const nextProfile = {
          companyName: sanitizeCompanyName(data.companyName),
          logoUrl: data.logoUrl || DEFAULT_LOGO_URL,
          phone: data.phone || "",
        };
        cachedBusinessProfile = nextProfile;
        setLogoBroken(false);
        setBusinessProfile(nextProfile);
        if (nextProfile.logoUrl && nextProfile.logoUrl !== targetLogo) {
          const nextImg = new Image();
          nextImg.src = nextProfile.logoUrl;
        }
      })
      .catch(() => {
        // Keep defaults if profile endpoint isn't reachable
      });

    return () => {
      active = false;
    };
  }, []);

  const renderLabelCanvases = async () => {
    const w = Math.max(1, Number(labelWidth) || 50);
    const h = Math.max(1, Number(labelHeight) || 25);
    const aspect = w / h;
    const baseHeightPx = 600;
    const canvasH = baseHeightPx;
    const canvasW = Math.max(300, Math.round(baseHeightPx * aspect));

    const logoImg = await loadImage(businessProfile.logoUrl || DEFAULT_LOGO_URL);
    const companyName = sanitizeCompanyName(businessProfile.companyName);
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
      const topSectionBottom = canvasH * 0.44;
      const ruleY = topSectionBottom;

      // Top-left logo (logo image already includes brand text; fallback to text if missing)
      const logoBoxHeight = canvasH * 0.30;
      let brandTextX = padX;
      if (logoImg) {
        const scale = Math.min(
          (canvasW * 0.46) / logoImg.width,
          logoBoxHeight / logoImg.height
        );
        const drawW = logoImg.width * scale;
        const drawH = logoImg.height * scale;
        ctx.drawImage(logoImg, padX, padY, drawW, drawH);
        brandTextX = padX + drawW * 0.35;
      } else {
        const brandFontSize = Math.round(canvasH * 0.22);
        ctx.fillStyle = "#0b1f3a";
        ctx.font = `800 ${brandFontSize}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(companyName, padX, padY - canvasH * 0.01, canvasW * 0.36);
        brandTextX = padX;
      }

      // Business phone aligned cleanly below logo/brand
      const bizPhoneFontSize = Math.round(canvasH * 0.105);
      const bizPhoneText = businessPhone || "";
      const bizPhoneX = brandTextX + canvasW * 0.01;
      const bizPhoneY = ruleY - bizPhoneFontSize * 1.18;
      let bizPhoneWidth = 0;
      if (bizPhoneText) {
        ctx.fillStyle = "#000000";
        ctx.font = `700 ${bizPhoneFontSize}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(bizPhoneText, bizPhoneX, bizPhoneY, canvasW * 0.36);
        bizPhoneWidth = Math.min(ctx.measureText(bizPhoneText).width, canvasW * 0.36);
      }

      // Top-right: product–color above bold order ID
      const productText = [group.productNames.join(", "), group.colors.join(", ")]
        .filter(Boolean)
        .join("–");
      const orderIdText = group.orderIds[0] || "—";

      ctx.fillStyle = "#000000";
      ctx.font = `700 ${Math.round(canvasH * 0.085)}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText(productText || "—", canvasW - padX, padY, canvasW * 0.36);

      ctx.font = `800 ${Math.round(canvasH * 0.125)}px Arial, Helvetica, sans-serif`;
      ctx.fillText(orderIdText, canvasW - padX, padY + canvasH * 0.125, canvasW * 0.36);

      // Horizontal divider split around business phone (matching reference image)
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = Math.max(2, canvasH * 0.006);
      ctx.beginPath();
      if (bizPhoneText) {
        const gapPad = canvasW * 0.018;
        const leftEnd = Math.max(padX, bizPhoneX - gapPad);
        const rightStart = Math.min(canvasW - padX, bizPhoneX + bizPhoneWidth + gapPad);
        ctx.moveTo(padX, ruleY);
        ctx.lineTo(leftEnd, ruleY);
        ctx.moveTo(rightStart, ruleY);
        ctx.lineTo(canvasW - padX, ruleY);
      } else {
        ctx.moveTo(padX, ruleY);
        ctx.lineTo(canvasW - padX, ruleY);
      }
      ctx.stroke();

      // Middle: bold customer name (scaled by length)
      const customerName = group.customer || "Customer";
      const customerPhone = group.phone && group.phone !== "—" ? group.phone : "";
      const phoneRuleY = canvasH * 0.77;

      const nameScale = getCustomerNameScale(customerName);
      const nameFontSize = Math.round(canvasH * 0.24 * nameScale);
      ctx.fillStyle = "#000000";
      ctx.font = `800 ${nameFontSize}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(customerName, padX, (ruleY + phoneRuleY) / 2, canvasW - padX * 2);

      // Lower divider + Phone: <number>
      ctx.beginPath();
      ctx.moveTo(padX, phoneRuleY);
      ctx.lineTo(canvasW - padX, phoneRuleY);
      ctx.stroke();

      const customerPhoneFontSize = Math.round(canvasH * 0.115);
      ctx.font = `700 ${customerPhoneFontSize}px Arial, Helvetica, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText(
        customerPhone ? `Phone: ${customerPhone}` : "Phone: —",
        padX,
        phoneRuleY + (canvasH - phoneRuleY) * 0.52,
        canvasW - padX * 2
      );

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
        const companyName = sanitizeCompanyName(businessProfile.companyName);
        const logoUrl = businessProfile.logoUrl || DEFAULT_LOGO_URL;
        const nameScale = getCustomerNameScale(customerName);

        return `
          <div class="label-page">
            <div class="top-section">
              <div class="top-row">
                <div class="brand-block">
                  <img src="${escapeHtml(logoUrl)}" alt="" class="brand-logo" onerror="this.style.display='none';this.nextElementSibling.style.display='inline';" />
                  <span class="brand-name" style="display:none;">${escapeHtml(companyName)}</span>
                  ${businessPhone ? `<span class="biz-phone">${escapeHtml(businessPhone)}</span>` : ""}
                </div>
                <div class="meta-block">
                  <div class="product-line">${escapeHtml(productText || "—")}</div>
                  <div class="order-id">${escapeHtml(orderIdText)}</div>
                </div>
              </div>
              <div class="top-divider-row">
                <span class="rule-line rule-left"></span>
                <span class="rule-line rule-right"></span>
              </div>
            </div>
            <div class="customer-row">
              <div class="customer-name" style="font-size:${(h * 0.24 * nameScale).toFixed(3)}${unit};">${escapeHtml(customerName)}</div>
            </div>
            <div class="bottom-row">
              <div class="bottom-divider"></div>
              <div class="customer-phone">Phone: ${escapeHtml(customerPhone || "—")}</div>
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
            }
            .label-page:last-child {
              page-break-after: auto;
              break-after: auto;
            }
            .top-section {
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              height: 44%;
            }
            .top-row {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              gap: 4%;
            }
            .brand-block {
              position: relative;
              display: flex;
              align-items: center;
              max-width: 60%;
              padding-bottom: ${h * 0.14}${unit};
            }
            .brand-logo {
              height: ${h * 0.28}${unit};
              max-width: ${w * 0.42}${unit};
              object-fit: contain;
              flex-shrink: 0;
            }
            .brand-name {
              font-size: ${h * 0.22}${unit};
              font-weight: 800;
              letter-spacing: 0.02em;
              line-height: 1;
              color: #0b1f3a;
              white-space: nowrap;
            }
            .meta-block {
              display: flex;
              flex-direction: column;
              align-items: flex-end;
              text-align: right;
              max-width: 38%;
            }
            .product-line {
              font-size: ${h * 0.085}${unit};
              font-weight: 700;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              max-width: 100%;
            }
            .order-id {
              font-size: ${h * 0.125}${unit};
              font-weight: 800;
              line-height: 1.15;
              margin-top: ${h * 0.02}${unit};
            }
            .top-divider-row {
              display: flex;
              align-items: center;
              width: 100%;
            }
            .rule-line {
              height: 1.5px;
              background: #000;
            }
            .rule-left {
              width: 18%;
            }
            .rule-right {
              flex: 1;
              margin-left: 24%;
            }
            .biz-phone {
              position: absolute;
              left: 20%;
              bottom: 0;
              font-size: ${h * 0.105}${unit};
              font-weight: 700;
              letter-spacing: 0.03em;
              white-space: nowrap;
            }
            .customer-row {
              flex: 1;
              display: flex;
              align-items: center;
            }
            .customer-name {
              font-size: ${h * 0.24}${unit};
              font-weight: 800;
              line-height: 1.05;
              letter-spacing: -0.01em;
              color: #000;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              width: 100%;
            }
            .bottom-row {
              display: flex;
              flex-direction: column;
              gap: ${h * 0.04}${unit};
            }
            .bottom-divider {
              width: 100%;
              height: 1.5px;
              background: #000;
            }
            .customer-phone {
              font-size: ${h * 0.115}${unit};
              font-weight: 700;
              letter-spacing: 0.01em;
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
  const previewNameScale = getCustomerNameScale(previewGroup?.customer || "Customer");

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

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-ink/40 backdrop-blur-md px-0 sm:px-4"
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
                  className="bg-white text-black border border-gray-300 shadow-sm w-full max-w-[380px] px-[4.5%] py-[3.5%] flex flex-col justify-between overflow-hidden"
                  style={{ aspectRatio: previewRatio }}
                >
                  <div className="flex flex-col justify-between h-[44%]">
                    <div className="flex items-start justify-between gap-2 min-h-0 flex-1">
                      <div className="flex flex-col justify-between h-full min-w-0">
                        <div className="flex items-center min-w-0">
                          {!logoBroken ? (
                            <img
                              src={businessProfile.logoUrl || DEFAULT_LOGO_URL}
                              alt=""
                              loading="eager"
                              decoding="sync"
                              onError={() => setLogoBroken(true)}
                              className="h-10 max-w-[160px] object-contain shrink-0"
                            />
                          ) : (
                            <span className="text-xl font-extrabold tracking-tight text-[#0b1f3a] leading-none truncate">
                              {sanitizeCompanyName(businessProfile.companyName)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center w-full mt-auto">
                          <span className="w-[18%] h-[1.5px] bg-black shrink-0" />
                          {businessProfile.phone ? (
                            <>
                              <span className="w-[4%] shrink-0" />
                              <span className="text-[11px] font-bold tracking-wide text-black whitespace-nowrap leading-none">
                                {businessProfile.phone}
                              </span>
                              <span className="w-[4%] shrink-0" />
                            </>
                          ) : (
                            <span className="w-[24%] shrink-0" />
                          )}
                          <span className="flex-1 h-[1.5px] bg-black" />
                        </div>
                      </div>
                      <div className="flex flex-col items-end text-right shrink-0 max-w-[42%]">
                        <div className="text-[10px] font-bold truncate w-full">
                          {previewProductText || "—"}
                        </div>
                        <div className="text-sm font-extrabold leading-tight mt-0.5">
                          {previewOrderId}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 flex items-center">
                    <div
                      className="font-extrabold leading-none tracking-tight text-black truncate w-full"
                      style={{ fontSize: `${(1.5 * previewNameScale).toFixed(2)}rem` }}
                    >
                      {previewGroup.customer || "Customer"}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="w-full h-[1.5px] bg-black" />
                    <div className="text-xs font-bold tracking-wide text-black">
                      Phone: {previewGroup.phone && previewGroup.phone !== "—" ? previewGroup.phone : "—"}
                    </div>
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
    </div>,
    document.body
  );
}
