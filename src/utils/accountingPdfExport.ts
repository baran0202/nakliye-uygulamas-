import { jsPDF } from 'jspdf';
import {
  ActiveBooking,
  DriverExpenseRecord,
  EXPENSE_CATEGORY_LABELS,
  SERVICE_TYPE_LABELS,
} from '../types';
import { formatTL } from './geoAndValidation';

export interface PdfPhotoAttachment {
  label: string;
  dataUrl: string;
}

export interface PdfLedgerEntry {
  kind: 'income' | 'expense';
  dateKey: string;
  sortTimestamp: string;
  categoryLabel: string;
  title: string;
  subtitle?: string;
  descriptionLines: string[];
  amountTL: number; // positive number; kind determines +/-
  photos: PdfPhotoAttachment[];
}

export interface AccountingPdfReportInput {
  reportTitle: string;
  ownerName: string;
  ownerMeta: string;
  periodLabel: string;
  fileName: string;
  totalIncomeTL: number;
  totalExpenseTL: number;
  netProfitTL: number;
  extraSummaryNote?: string;
  entries: PdfLedgerEntry[];
}

const PAGE_W = 794; // A4 @ 96dpi logical coordinates
const PAGE_H = 1123;
const SCALE = 2; // Crisp 1588x2246 rendering
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_Y = PAGE_H - 28;
const MAX_CONTENT_Y = PAGE_H - 54;

const FONT_DISPLAY = '"Plus Jakarta Sans", "DM Sans", system-ui, -apple-system, sans-serif';
const FONT_SANS = '"DM Sans", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src || !src.startsWith('data:image/')) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 6
): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          return lines;
        }
      }
      // Handle single very long token
      if (ctx.measureText(word).width > maxWidth) {
        let sliced = word;
        while (sliced.length > 3 && ctx.measureText(`${sliced}…`).width > maxWidth) {
          sliced = sliced.slice(0, -1);
        }
        current = `${sliced}…`;
      } else {
        current = word;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * SCALE;
  canvas.height = PAGE_H * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawContinuationHeader(
  ctx: CanvasRenderingContext2D,
  input: AccountingPdfReportInput
): number {
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, PAGE_W, 44);
  ctx.fillStyle = '#D4AF37';
  ctx.fillRect(0, 44, PAGE_W, 3);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 13px ${FONT_DISPLAY}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`KARGA · ${input.reportTitle}`, MARGIN_X, 22);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${input.ownerName} · ${input.periodLabel}`, PAGE_W - MARGIN_X, 22);
  ctx.textAlign = 'left';
  return 64;
}

function drawCoverHeaderAndSummary(
  ctx: CanvasRenderingContext2D,
  input: AccountingPdfReportInput,
  totalPhotoCount: number,
  expenseCategoryTotals: { label: string; amountTL: number }[]
): number {
  // Top Obsidian Black VIP Brand Banner
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, PAGE_W, 114);
  ctx.fillStyle = '#D4AF37';
  ctx.fillRect(0, 114, PAGE_W, 4);

  // KARGA VIP Crest Mark
  drawRoundedRect(ctx, MARGIN_X, 22, 42, 42, 10);
  ctx.fillStyle = '#18181D';
  ctx.fill();
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#F3DC86';
  ctx.font = `800 17px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KG', MARGIN_X + 21, 44);

  // Report Title & Subtitle
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 20px ${FONT_DISPLAY}`;
  ctx.fillText(input.reportTitle, MARGIN_X + 54, 34);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `600 12px ${FONT_SANS}`;
  ctx.fillText(input.ownerName, MARGIN_X + 54, 56);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 10.5px ${FONT_SANS}`;
  const metaLines = wrapText(ctx, input.ownerMeta, 420, 2);
  metaLines.forEach((line, idx) => {
    ctx.fillText(line, MARGIN_X + 54, 76 + idx * 14);
  });

  // Right-side Report Period & Print Timestamp
  const nowStr = new Date().toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.textAlign = 'right';
  ctx.fillStyle = '#00E676';
  ctx.font = `700 11px ${FONT_SANS}`;
  ctx.fillText(`DÖNEM: ${input.periodLabel.toUpperCase()}`, PAGE_W - MARGIN_X, 34);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText(`Rapor Tarihi: ${nowStr}`, PAGE_W - MARGIN_X, 54);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 10.5px ${FONT_SANS}`;
  ctx.fillText(
    `${input.entries.length} Sıralı Kayıt · ${totalPhotoCount} Fotoğraf/Belge`,
    PAGE_W - MARGIN_X,
    74
  );
  ctx.textAlign = 'left';

  let y = 136;

  // 4 Executive KPI Cards
  const gap = 10;
  const cardW = (CONTENT_W - gap * 3) / 4;
  const cardH = 74;

  const incomeCount = input.entries.filter((e) => e.kind === 'income').length;
  const expenseCount = input.entries.filter((e) => e.kind === 'expense').length;

  const kpis = [
    {
      label: 'TOPLAM GELİR',
      value: `+${formatTL(input.totalIncomeTL)}`,
      sub: `${incomeCount} tamamlanan iş`,
      bg: '#ECFDF5',
      border: '#A7F3D0',
      labelColor: '#065F46',
      valueColor: '#00913B',
      subColor: '#047857',
    },
    {
      label: 'TOPLAM GİDER',
      value: `-${formatTL(input.totalExpenseTL)}`,
      sub: `${expenseCount} gider/fatura`,
      bg: '#FEF2F2',
      border: '#FECACA',
      labelColor: '#991B1B',
      valueColor: '#DC2626',
      subColor: '#B91C1C',
    },
    {
      label: 'NET KÂR DENGESİ',
      value: formatTL(input.netProfitTL),
      sub: 'Gelir − Gider',
      bg: '#0F172A',
      border: '#1E293B',
      labelColor: '#94A3B8',
      valueColor: input.netProfitTL >= 0 ? '#00E676' : '#F87171',
      subColor: '#CBD5E1',
    },
    {
      label: 'KANIT & BELGELER',
      value: `${totalPhotoCount} Adet`,
      sub: 'Fiş, teslimat & irsaliye',
      bg: '#F8FAFC',
      border: '#CBD5E1',
      labelColor: '#475569',
      valueColor: '#0F172A',
      subColor: '#64748B',
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cx = MARGIN_X + idx * (cardW + gap);
    drawRoundedRect(ctx, cx, y, cardW, cardH, 10);
    ctx.fillStyle = kpi.bg;
    ctx.fill();
    ctx.strokeStyle = kpi.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = kpi.labelColor;
    ctx.font = `700 9.5px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillText(kpi.label, cx + 12, y + 11);

    ctx.fillStyle = kpi.valueColor;
    ctx.font = `800 16px ${FONT_MONO}`;
    ctx.fillText(kpi.value, cx + 12, y + 29);

    ctx.fillStyle = kpi.subColor;
    ctx.font = `500 9.5px ${FONT_SANS}`;
    ctx.fillText(kpi.sub, cx + 12, y + 53);
  });

  y += cardH + 14;

  // Optional Expense Category Breakdown Bar
  if (expenseCategoryTotals.length > 0) {
    const catText = expenseCategoryTotals
      .map((c) => `${c.label}: ${formatTL(c.amountTL)}`)
      .join('   ·   ');
    ctx.font = `600 10.5px ${FONT_SANS}`;
    const wrappedCat = wrapText(ctx, catText, CONTENT_W - 24, 2);
    const boxH = 26 + wrappedCat.length * 14;

    drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, boxH, 8);
    ctx.fillStyle = '#FFFBEB';
    ctx.fill();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#92400E';
    ctx.font = `800 9.5px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillText('GİDER KATEGORİ DAĞILIMI (MALİ MÜŞAVİR ÖZETİ)', MARGIN_X + 12, y + 8);

    ctx.fillStyle = '#78350F';
    ctx.font = `600 10.5px ${FONT_SANS}`;
    wrappedCat.forEach((line, idx) => {
      ctx.fillText(line, MARGIN_X + 12, y + 23 + idx * 14);
    });

    y += boxH + 12;
  }

  if (input.extraSummaryNote) {
    ctx.fillStyle = '#475569';
    ctx.font = `600 10.5px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillText(input.extraSummaryNote, MARGIN_X, y);
    y += 18;
  }

  // Section Header for Sequential Entries
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 12.5px ${FONT_DISPLAY}`;
  ctx.textBaseline = 'top';
  ctx.fillText('SIRALI GELİR / GİDER VE BELGE DÖKÜMÜ', MARGIN_X, y + 2);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, y + 22);
  ctx.lineTo(PAGE_W - MARGIN_X, y + 22);
  ctx.stroke();

  return y + 32;
}

function drawSignatureFooterCard(
  ctx: CanvasRenderingContext2D,
  y: number,
  input: AccountingPdfReportInput
): number {
  const boxH = 98;
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, boxH, 10);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Totals line
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 11px ${FONT_DISPLAY}`;
  ctx.fillText('GENEL MUTABAKAT ÖZETİ', MARGIN_X + 14, y + 12);

  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = '#00913B';
  ctx.fillText(`Gelir: +${formatTL(input.totalIncomeTL)}`, MARGIN_X + 190, y + 12);
  ctx.fillStyle = '#DC2626';
  ctx.fillText(`Gider: -${formatTL(input.totalExpenseTL)}`, MARGIN_X + 355, y + 12);
  ctx.fillStyle = '#0F172A';
  ctx.fillText(`Net: ${formatTL(input.netProfitTL)}`, MARGIN_X + 520, y + 12);

  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(MARGIN_X + 14, y + 33);
  ctx.lineTo(PAGE_W - MARGIN_X - 14, y + 33);
  ctx.stroke();

  // Signature lines
  const colW = (CONTENT_W - 56) / 2;
  ctx.fillStyle = '#64748B';
  ctx.font = `600 9.5px ${FONT_SANS}`;
  ctx.fillText('Teslim Eden / İşletme Yetkilisi', MARGIN_X + 14, y + 43);
  ctx.fillText('Mali Müşavir / Muhasebe Onayı', MARGIN_X + 42 + colW, y + 43);

  ctx.strokeStyle = '#94A3B8';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(MARGIN_X + 14, y + 78);
  ctx.lineTo(MARGIN_X + 14 + colW, y + 78);
  ctx.moveTo(MARGIN_X + 42 + colW, y + 78);
  ctx.lineTo(MARGIN_X + 42 + colW * 2, y + 78);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 8.5px ${FONT_SANS}`;
  ctx.fillText('Ad Soyad · Tarih · İmza', MARGIN_X + 14, y + 83);
  ctx.fillText('Kaşe · Tarih · İmza', MARGIN_X + 42 + colW, y + 83);

  return y + boxH + 12;
}

function stampPageFooters(pages: HTMLCanvasElement[], ownerName: string) {
  const total = pages.length;
  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, FOOTER_Y - 10);
    ctx.lineTo(PAGE_W - MARGIN_X, FOOTER_Y - 10);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `500 9.5px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(`KARGA Dijital Ön Muhasebe & Belge Raporu · ${ownerName}`, MARGIN_X, FOOTER_Y + 2);

    ctx.textAlign = 'right';
    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.fillText(`Sayfa ${idx + 1} / ${total}`, PAGE_W - MARGIN_X, FOOTER_Y + 2);
    ctx.restore();
  });
}

export async function generateAccountingPdfReport(
  input: AccountingPdfReportInput
): Promise<void> {
  // Wait for loaded web fonts if supported
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  // Preload all attached photos (receipts, pickup/delivery/waybill proofs)
  const loadedEntries = await Promise.all(
    input.entries.map(async (entry) => {
      const loadedPhotos = (
        await Promise.all(
          entry.photos.slice(0, 4).map(async (p) => {
            const img = await loadImageSafe(p.dataUrl);
            return img ? { label: p.label, img } : null;
          })
        )
      ).filter((x): x is { label: string; img: HTMLImageElement } => Boolean(x));
      return { entry, loadedPhotos };
    })
  );

  const totalPhotoCount = loadedEntries.reduce((s, item) => s + item.loadedPhotos.length, 0);

  // Aggregate expense categories for accountant summary
  const catMap = new Map<string, number>();
  input.entries.forEach((e) => {
    if (e.kind === 'expense') {
      catMap.set(e.categoryLabel, (catMap.get(e.categoryLabel) || 0) + e.amountTL);
    }
  });
  const expenseCategoryTotals = Array.from(catMap.entries())
    .map(([label, amountTL]) => ({ label, amountTL }))
    .sort((a, b) => b.amountTL - a.amountTL);

  const pages: HTMLCanvasElement[] = [];
  let current = createPageCanvas();
  pages.push(current.canvas);

  let y = drawCoverHeaderAndSummary(current.ctx, input, totalPhotoCount, expenseCategoryTotals);

  const startNewPage = () => {
    current = createPageCanvas();
    pages.push(current.canvas);
    y = drawContinuationHeader(current.ctx, input);
  };

  if (loadedEntries.length === 0) {
    drawRoundedRect(current.ctx, MARGIN_X, y, CONTENT_W, 70, 10);
    current.ctx.fillStyle = '#F8FAFC';
    current.ctx.fill();
    current.ctx.strokeStyle = '#E2E8F0';
    current.ctx.stroke();
    current.ctx.fillStyle = '#64748B';
    current.ctx.font = `600 12px ${FONT_SANS}`;
    current.ctx.textAlign = 'center';
    current.ctx.textBaseline = 'middle';
    current.ctx.fillText(
      'Seçili dönem için gelir veya gider kaydı bulunmamaktadır.',
      PAGE_W / 2,
      y + 35
    );
    current.ctx.textAlign = 'left';
    y += 84;
  } else {
    for (let idx = 0; idx < loadedEntries.length; idx++) {
      const { entry, loadedPhotos } = loadedEntries[idx];
      const seqLabel = `#${String(idx + 1).padStart(2, '0')}`;
      const isIncome = entry.kind === 'income';
      const ctx = current.ctx;

      // Measure wrapped description lines accurately
      ctx.font = `500 10.5px ${FONT_SANS}`;
      const wrappedDesc: string[] = [];
      entry.descriptionLines.forEach((rawLine) => {
        const lines = wrapText(ctx, rawLine, CONTENT_W - 34, 4);
        wrappedDesc.push(...lines);
      });

      const hasSubtitle = Boolean(entry.subtitle);
      const headerBandH = 34;
      const titleBlockH = 20 + (hasSubtitle ? 15 : 0);
      const descBlockH = wrappedDesc.length > 0 ? wrappedDesc.length * 15 + 6 : 0;

      // Photo gallery sizing: single receipt photo gets taller view so receipt numbers are legible;
      // multi-photo trips render cleanly in a balanced 2-4 column row
      let photoSectionH = 0;
      const photoCount = loadedPhotos.length;
      const photoBoxH = photoCount === 1 ? 185 : photoCount === 2 ? 155 : 132;
      if (photoCount > 0) {
        photoSectionH = 14 + photoBoxH + 18;
      }

      const cardH = headerBandH + titleBlockH + descBlockH + photoSectionH + 14;

      if (y + cardH > MAX_CONTENT_Y) {
        startNewPage();
      }

      const drawCtx = current.ctx;

      // Card outer frame
      drawRoundedRect(drawCtx, MARGIN_X, y, CONTENT_W, cardH, 10);
      drawCtx.fillStyle = '#FFFFFF';
      drawCtx.fill();
      drawCtx.strokeStyle = isIncome ? '#D1FAE5' : '#FECACA';
      drawCtx.lineWidth = 1.2;
      drawCtx.stroke();

      // Left color stripe
      drawCtx.save();
      drawRoundedRect(drawCtx, MARGIN_X, y, CONTENT_W, cardH, 10);
      drawCtx.clip();
      drawCtx.fillStyle = isIncome ? '#00B248' : '#DC2626';
      drawCtx.fillRect(MARGIN_X, y, 5, cardH);

      // Soft top header strip inside card
      drawCtx.fillStyle = isIncome ? '#F0FDF4' : '#FEF2F2';
      drawCtx.fillRect(MARGIN_X + 5, y, CONTENT_W - 5, headerBandH);
      drawCtx.restore();

      // Sequential badge (#01)
      drawRoundedRect(drawCtx, MARGIN_X + 14, y + 7, 36, 20, 6);
      drawCtx.fillStyle = '#0F172A';
      drawCtx.fill();
      drawCtx.fillStyle = '#FFFFFF';
      drawCtx.font = `800 10px ${FONT_MONO}`;
      drawCtx.textAlign = 'center';
      drawCtx.textBaseline = 'middle';
      drawCtx.fillText(seqLabel, MARGIN_X + 32, y + 17);

      // Kind Pill (GELİR / GİDER)
      drawRoundedRect(drawCtx, MARGIN_X + 56, y + 7, 52, 20, 6);
      drawCtx.fillStyle = isIncome ? '#00B248' : '#DC2626';
      drawCtx.fill();
      drawCtx.fillStyle = '#FFFFFF';
      drawCtx.font = `800 9.5px ${FONT_SANS}`;
      drawCtx.fillText(isIncome ? 'GELİR' : 'GİDER', MARGIN_X + 82, y + 17);

      // Category & Date
      drawCtx.textAlign = 'left';
      drawCtx.fillStyle = '#0F172A';
      drawCtx.font = `700 11px ${FONT_SANS}`;
      drawCtx.fillText(entry.categoryLabel, MARGIN_X + 116, y + 17);

      // Right-aligned Date + Amount
      drawCtx.textAlign = 'right';
      drawCtx.fillStyle = isIncome ? '#00913B' : '#DC2626';
      drawCtx.font = `800 13.5px ${FONT_MONO}`;
      const formattedAmt = `${isIncome ? '+' : '-'}${formatTL(entry.amountTL)}`;
      drawCtx.fillText(formattedAmt, PAGE_W - MARGIN_X - 14, y + 17);

      const amtWidth = drawCtx.measureText(formattedAmt).width;
      drawCtx.fillStyle = '#64748B';
      drawCtx.font = `600 10px ${FONT_MONO}`;
      drawCtx.fillText(entry.dateKey, PAGE_W - MARGIN_X - 24 - amtWidth, y + 17);

      // Card Body: Title + Subtitle + Description Lines
      let bodyY = y + headerBandH + 10;
      drawCtx.textAlign = 'left';
      drawCtx.textBaseline = 'top';

      drawCtx.fillStyle = '#0B1315';
      drawCtx.font = `700 11.5px ${FONT_DISPLAY}`;
      const titleLines = wrapText(drawCtx, entry.title, CONTENT_W - 34, 1);
      drawCtx.fillText(titleLines[0] || entry.title, MARGIN_X + 16, bodyY);
      bodyY += 18;

      if (entry.subtitle) {
        drawCtx.fillStyle = '#475569';
        drawCtx.font = `600 10px ${FONT_SANS}`;
        const subLines = wrapText(drawCtx, entry.subtitle, CONTENT_W - 34, 1);
        drawCtx.fillText(subLines[0] || entry.subtitle, MARGIN_X + 16, bodyY);
        bodyY += 15;
      }

      if (wrappedDesc.length > 0) {
        drawCtx.fillStyle = '#334155';
        drawCtx.font = `500 10.5px ${FONT_SANS}`;
        wrappedDesc.forEach((line) => {
          drawCtx.fillText(line, MARGIN_X + 16, bodyY);
          bodyY += 15;
        });
        bodyY += 4;
      }

      // Embedded Photo Proofs / Receipt Strip
      if (photoCount > 0) {
        bodyY += 4;
        const innerW = CONTENT_W - 32;
        const photoGap = 10;
        const cols = photoCount === 1 ? 1 : photoCount;
        const slotW =
          photoCount === 1
            ? Math.min(340, innerW)
            : (innerW - photoGap * (cols - 1)) / cols;

        loadedPhotos.forEach((ph, pIdx) => {
          const px = MARGIN_X + 16 + pIdx * (slotW + photoGap);
          const py = bodyY;

          // Framed image container
          drawRoundedRect(drawCtx, px, py, slotW, photoBoxH, 8);
          drawCtx.fillStyle = '#F8FAFC';
          drawCtx.fill();
          drawCtx.strokeStyle = '#CBD5E1';
          drawCtx.lineWidth = 1;
          drawCtx.stroke();

          // Fit image cleanly inside frame (contain — never crops receipt amounts!)
          const pad = 4;
          const availW = slotW - pad * 2;
          const availH = photoBoxH - pad * 2;
          const ratio = Math.min(availW / ph.img.width, availH / ph.img.height);
          const drawW = ph.img.width * ratio;
          const drawH = ph.img.height * ratio;
          const dx = px + (slotW - drawW) / 2;
          const dy = py + (photoBoxH - drawH) / 2;

          drawCtx.save();
          drawRoundedRect(drawCtx, px + 2, py + 2, slotW - 4, photoBoxH - 4, 6);
          drawCtx.clip();
          drawCtx.drawImage(ph.img, dx, dy, drawW, drawH);
          drawCtx.restore();

          // Caption label below photo
          drawCtx.fillStyle = '#475569';
          drawCtx.font = `600 9px ${FONT_SANS}`;
          drawCtx.textAlign = 'center';
          drawCtx.textBaseline = 'top';
          drawCtx.fillText(ph.label, px + slotW / 2, py + photoBoxH + 4);
        });
        drawCtx.textAlign = 'left';
      }

      y += cardH + 10;
    }
  }

  // Final Reconciliation & Accountant Signature Box
  if (y + 106 > MAX_CONTENT_Y) {
    startNewPage();
  }
  drawSignatureFooterCard(current.ctx, y + 4, input);

  // Stamp page numbers across all rendered pages
  stampPageFooters(pages, input.ownerName);

  // Compile all A4 canvas pages into a genuine multi-page PDF file
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage('a4', 'portrait');
    const imgData = canvas.toDataURL('image/jpeg', 0.9);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = input.fileName.endsWith('.pdf') ? input.fileName : `${input.fileName}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Helper: Builds sequential PdfLedgerEntry list from Bookings + Expenses with all attached photos.
 */
export function buildAccountingPdfEntries(params: {
  bookings: ActiveBooking[];
  expenses: DriverExpenseRecord[];
  driverLookup?: (driverId: string) => { fullName: string; plate: string } | undefined;
  includeDriverInTitle?: boolean;
}): PdfLedgerEntry[] {
  const { bookings, expenses, driverLookup, includeDriverInTitle = false } = params;

  const incomeEntries: PdfLedgerEntry[] = bookings.map((b) => {
    const photos: PdfPhotoAttachment[] = [];
    if (b.waybillPhotos && b.waybillPhotos.length > 0) {
      photos.push({
        label: `İrsaliye / Evrak (${b.waybillPhotos[0].capturedAt || ''})`.trim(),
        dataUrl: b.waybillPhotos[0].dataUrl,
      });
    }
    if (b.pickupPhotos && b.pickupPhotos.length > 0) {
      photos.push({
        label: `Alış Kanıtı #1`,
        dataUrl: b.pickupPhotos[0].dataUrl,
      });
    }
    if (b.deliveryPhotos && b.deliveryPhotos.length > 0) {
      photos.push({
        label: `Teslimat Kanıtı #1`,
        dataUrl: b.deliveryPhotos[0].dataUrl,
      });
    }
    if (photos.length < 4 && b.cargoPhotoDataUrl) {
      photos.push({
        label: 'Yük Fotoğrafı',
        dataUrl: b.cargoPhotoDataUrl,
      });
    }
    if (photos.length < 4 && b.deliveryPhotos && b.deliveryPhotos.length > 1) {
      photos.push({
        label: 'Teslimat Kanıtı #2',
        dataUrl: b.deliveryPhotos[1].dataUrl,
      });
    }

    const descriptionLines: string[] = [
      `Güzergah: ${b.origin.label} → ${b.destination.label} (${b.distanceKm.toFixed(1)} km)`,
    ];
    if (b.requestDetailsSummary) {
      descriptionLines.push(`Açıklama: ${b.requestDetailsSummary}`);
    }
    if (b.cargoWeightLabel) {
      descriptionLines.push(`Yük / Ağırlık: ${b.cargoWeightLabel}`);
    }
    if (b.driverInstructionNote) {
      descriptionLines.push(`Talimat Notu: ${b.driverInstructionNote}`);
    }

    const dateKey = b.completedDateKey || b.createdAt || '';
    return {
      kind: 'income',
      dateKey,
      sortTimestamp: b.completedAt || b.createdAt || dateKey,
      categoryLabel: SERVICE_TYPE_LABELS[b.serviceType] || 'Taşıma',
      title: includeDriverInTitle
        ? `${b.driverName} (${b.driverPlate}) · Müşteri: ${b.customerName}`
        : `Müşteri: ${b.customerName}`,
      subtitle: `Ödeme: ${b.paymentMethods.join(', ')}${b.pinVerified ? ' · 4 Haneli PIN Onaylı' : ''}${
        b.waybillPhotos?.length ? ` · ${b.waybillPhotos.length} İrsaliye` : ''
      }`,
      descriptionLines,
      amountTL: Math.round(b.totalPrice),
      photos,
    };
  });

  const expenseEntries: PdfLedgerEntry[] = expenses.map((e) => {
    const drv = driverLookup?.(e.driverId);
    const catLabel = EXPENSE_CATEGORY_LABELS[e.category] || 'Gider';
    const photos: PdfPhotoAttachment[] = e.receiptPhotoDataUrl
      ? [
          {
            label: `Fiş / Fatura Fotoğrafı (${e.dateKey})`,
            dataUrl: e.receiptPhotoDataUrl,
          },
        ]
      : [];

    const descriptionLines: string[] = [
      `Açıklama: ${e.description?.trim() || `${catLabel} gider kaydı`}`,
    ];
    if (e.createdAt) {
      descriptionLines.push(`Kayıt Zamanı: ${e.createdAt}${e.receiptPhotoDataUrl ? ' · Fatura/Fiş Fotoğrafı Ekli' : ' · Belge Fotoğrafı Yok'}`);
    }

    return {
      kind: 'expense',
      dateKey: e.dateKey,
      sortTimestamp: e.createdAt || e.dateKey,
      categoryLabel: catLabel,
      title:
        includeDriverInTitle && drv
          ? `${drv.fullName} (${drv.plate}) · ${catLabel} Gideri`
          : `${catLabel} Gideri`,
      subtitle: e.receiptPhotoDataUrl
        ? 'Belgeli / Fiş Fotoğraflı Gider Kaydı'
        : 'Beyana Dayalı Gider Kaydı',
      descriptionLines,
      amountTL: Math.round(e.amountTL),
      photos,
    };
  });

  // Sort chronologically descending (newest first), keeping clear date grouping
  return [...incomeEntries, ...expenseEntries].sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey) || b.sortTimestamp.localeCompare(a.sortTimestamp)
  );
}
