import { Company } from '../../types/domain';

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
  metaLines: string[] = []
): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];
  for (const meta of metaLines) {
    lines.push(escapeCell(meta));
  }
  if (metaLines.length > 0) {
    lines.push('');
  }
  lines.push(headers.map(escapeCell).join(';'));
  for (const r of rows) {
    lines.push(r.map(escapeCell).join(';'));
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJsonBackup(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.json') ? filename : `${filename}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface PdfReportPayload {
  title: string;
  subtitle: string;
  company: Company;
  filterSummary: string;
  kpis?: Array<{ label: string; value: string }>;
  headers: string[];
  rows: (string | number)[][];
  footnote?: string;
}

function escapeHtml(input: string | number): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Gera um documento formatado pronto para salvar em PDF via impressão nativa
 * utilizando iframe oculto (compatível com ambientes em iframe, sem window.open).
 */
export function exportStructuredReportToPdf(payload: PdfReportPayload): void {
  const generatedAt = new Date().toLocaleString('pt-BR');
  const kpiHtml =
    payload.kpis && payload.kpis.length > 0
      ? `<div class="kpis">${payload.kpis
          .map(
            (k) =>
              `<div class="kpi"><div class="kpi-label">${escapeHtml(k.label)}</div><div class="kpi-val">${escapeHtml(k.value)}</div></div>`
          )
          .join('')}</div>`
      : '';

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(payload.title)} — ${escapeHtml(payload.company.tradeName)}</title>
<style>
  * { box-sizing: border-box; font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  body { margin: 24px; color: #0f172a; font-size: 12px; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  h1 { margin: 0; font-size: 18px; }
  .sub { color: #475569; margin-top: 3px; font-size: 12px; }
  .meta { text-align: right; color: #475569; font-size: 11px; line-height: 1.5; }
  .filter { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 14px; font-size: 11px; color: #334155; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; margin-bottom: 16px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; }
  .kpi-label { font-size: 10px; color: #64748b; }
  .kpi-val { font-size: 14px; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; font-size: 11px; font-variant-numeric: tabular-nums; }
  th { background: #f8fafc; font-weight: 600; color: #475569; }
  .foot { margin-top: 18px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; gap: 12px; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(payload.title)}</h1>
      <div class="sub">${escapeHtml(payload.subtitle)}</div>
    </div>
    <div class="meta">
      <div><strong>${escapeHtml(payload.company.tradeName)}</strong></div>
      ${payload.company.cnpj ? `<div>CNPJ: ${escapeHtml(payload.company.cnpj)}</div>` : ''}
      <div>Emitido em ${escapeHtml(generatedAt)}</div>
    </div>
  </header>
  <div class="filter"><strong>Filtros aplicados:</strong> ${escapeHtml(payload.filterSummary)}</div>
  ${kpiHtml}
  <table>
    <thead><tr>${payload.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>
      ${
        payload.rows.length === 0
          ? `<tr><td colspan="${payload.headers.length}">Nenhum registro encontrado para os filtros selecionados.</td></tr>`
          : payload.rows
              .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
              .join('')
      }
    </tbody>
  </table>
  <div class="foot">
    <span>${escapeHtml(payload.footnote || 'NEO MEI · Desenvolvido por NeoDigital — Documento gerencial para organização financeira.')}</span>
    <span>${escapeHtml(payload.company.tradeName)}</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }
  }, 200);
}
