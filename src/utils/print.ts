// Print a hidden DOM node by id. Used by profile / list print.
export function printElement(elementId: string, title = 'Print') {
  const node = document.getElementById(elementId)
  if (!node) return
  const clone = node.cloneNode(true) as HTMLElement
  const win = window.open('', 'PRINT', 'width=900,height=700')
  if (!win) return
  win.document.write(printTemplate(title, clone.outerHTML))
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
    win.close()
  }, 300)
}

/**
 * "Save as PDF" — opens the print dialog in a new window so the user can pick
 * "Save as PDF" as the destination. Cross-platform, no extra libs required.
 * The window is left open after printing so the user can re-save with different
 * settings if needed.
 */
export function downloadElementAsPdf(elementId: string, _filename: string, title = 'Document') {
  const node = document.getElementById(elementId)
  if (!node) return
  const clone = node.cloneNode(true) as HTMLElement
  const win = window.open('', 'PRINT_PDF', 'width=900,height=700')
  if (!win) return
  win.document.write(printTemplate(title, clone.outerHTML, /* forPdf */ true))
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
    // Don't auto-close — user needs the dialog to choose "Save as PDF"
  }, 400)
}

/**
 * Download a hidden DOM node as a fully styled, print-ready HTML file
 * (single .html). The user can open it in any browser, print to PDF via
 * Ctrl/Cmd-P, or share it as a self-contained document.
 */
export function downloadElementAsHtml(elementId: string, filename: string, title = 'Document') {
  const node = document.getElementById(elementId)
  if (!node) return
  const clone = node.cloneNode(true) as HTMLElement
  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      body { font-family: 'Inter', system-ui, -apple-system, Segoe UI, sans-serif; color: #0f172a; padding: 24px; margin: 0; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 12px; text-align: left; vertical-align: top; }
      th { background: #f1f5f9; font-weight: 600; }
      h1, h2, h3 { margin: 0 0 8px; }
      .no-print { display: none !important; }
      img { max-width: 120px; }
      .rc-card { background: #fff; }
      .rc-signatures { display: flex; justify-content: space-between; margin-top: 36px; gap: 16px; }
      .rc-signatures > div { flex: 1; text-align: center; }
      .rc-sig-line { border-top: 1px solid #0f172a; margin-top: 32px; padding-top: 4px; font-size: 11px; }
      .rc-photo { width: 80px; height: 96px; border: 1px solid #cbd5e1; object-fit: cover; }
      @page { size: A4; margin: 14mm; }
      @media print {
        body { padding: 0; }
        .rc-card { page-break-inside: avoid; }
      }
    </style>
  </head>
  <body>
    ${clone.outerHTML}
  </body>
</html>`
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  triggerDownload(blob, filename)
}

/**
 * Print a built-up document directly (without needing it in the DOM).
 * Used by Receipt and Report Card which are rendered as props rather than
 * hidden DOM nodes.
 */
export function printRawHtml(title: string, bodyHtml: string) {
  const win = window.open('', 'PRINT', 'width=900,height=700')
  if (!win) return
  win.document.write(printTemplate(title, bodyHtml))
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
    win.close()
  }, 300)
}

/**
 * Download a built-up document as a styled, self-contained .html file.
 */
export function downloadRawHtml(title: string, bodyHtml: string, filename: string) {
  const html = printTemplate(title, bodyHtml)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  triggerDownload(blob, filename)
}

function printTemplate(title: string, bodyHtml: string, forPdf = false): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      body { font-family: 'Inter', system-ui, -apple-system, Segoe UI, sans-serif; color: #0f172a; padding: 24px; margin: 0; background: #f8fafc; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 12px; text-align: left; vertical-align: top; }
      th { background: #f1f5f9; font-weight: 600; }
      h1, h2, h3 { margin: 0 0 8px; }
      .no-print { display: none !important; }
      img { max-width: 120px; }
      .rc-card { background: #fff; max-width: 820px; margin: 0 auto; padding: 18px 22px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); border: 1px solid #e2e8f0; border-radius: 6px; }
      .rc-signatures { display: flex; justify-content: space-between; margin-top: 36px; gap: 16px; }
      .rc-signatures > div { flex: 1; text-align: center; }
      .rc-sig-line { border-top: 1px solid #0f172a; margin-top: 32px; padding-top: 4px; font-size: 11px; }
      .rc-photo { width: 80px; height: 96px; border: 1px solid #cbd5e1; object-fit: cover; }
      /* Premium report-card styles inlined for print fidelity */
      .rc-topband { display: flex; height: 6px; margin-bottom: 12px; border-radius: 3px; overflow: hidden; }
      .rc-topband-strip { flex: 1; }
      .rc-topband-strip:nth-child(1) { background: #1d4ed8; }
      .rc-topband-strip:nth-child(2) { background: #f59e0b; }
      .rc-topband-strip:nth-child(3) { background: #10b981; }
      .rc-header { display: flex; align-items: center; gap: 14px; padding-bottom: 12px; border-bottom: 2px solid #1d4ed8; }
      .rc-logo, .rc-logo-fallback { width: 60px; height: 60px; border-radius: 8px; object-fit: contain; }
      .rc-logo-fallback { background: #1d4ed8; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 800; }
      .rc-school { flex: 1; text-align: center; }
      .rc-school-name { font-size: 22px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
      .rc-school-addr { font-size: 11px; color: #475569; margin-top: 2px; }
      .rc-school-meta { font-size: 10px; color: #64748b; margin-top: 1px; }
      .rc-photo, .rc-photo-fallback { width: 78px; height: 92px; border-radius: 6px; object-fit: cover; border: 2px solid #cbd5e1; }
      .rc-photo-fallback { background: #e2e8f0; color: #64748b; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 700; }
      .rc-titlebar { margin: 12px 0; text-align: center; padding: 6px; background: #1d4ed8; color: #fff; border-radius: 4px; }
      .rc-title { font-size: 16px; font-weight: 800; letter-spacing: 2px; }
      .rc-subtitle { font-size: 11px; opacity: 0.9; margin-top: 2px; }
      .rc-info { display: flex; gap: 12px; margin: 10px 0; }
      .rc-info-grid { flex: 2; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 12px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; }
      .rc-kv-k { font-size: 9px; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; }
      .rc-kv-v { font-size: 12px; color: #0f172a; font-weight: 500; }
      .rc-kv-v-lg { font-size: 14px; font-weight: 700; }
      .rc-kv-mono { font-family: 'JetBrains Mono', Consolas, monospace; }
      .rc-quickstats { flex: 1; display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; }
      .rc-qs { padding: 6px 8px; background: #f1f5f9; border-radius: 4px; text-align: center; }
      .rc-qs-label { font-size: 9px; text-transform: uppercase; color: #64748b; }
      .rc-qs-value { font-size: 16px; font-weight: 800; }
      .rc-section-title { font-size: 12px; font-weight: 700; color: #1d4ed8; margin: 12px 0 4px; padding: 3px 8px; background: #eff6ff; border-left: 3px solid #1d4ed8; }
      .rc-marks { width: 100%; border-collapse: collapse; font-size: 11px; }
      .rc-marks th { background: #1d4ed8; color: #fff; font-weight: 600; padding: 6px; text-align: center; }
      .rc-marks th.text-left { text-align: left; }
      .rc-marks td { padding: 5px 6px; border: 1px solid #cbd5e1; }
      .rc-marks .rc-num { text-align: center; font-family: 'JetBrains Mono', Consolas, monospace; }
      .rc-marks .rc-strong { font-weight: 700; }
      .rc-marks .rc-subj { font-weight: 600; }
      .rc-marks .rc-subj-code { font-size: 9px; color: #64748b; font-family: monospace; }
      .rc-totalrow { background: #fef3c7; font-weight: 700; }
      .rc-pill { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; }
      .rc-pill-green { background: #d1fae5; color: #065f46; }
      .rc-pill-blue  { background: #dbeafe; color: #1e40af; }
      .rc-pill-amber { background: #fef3c7; color: #92400e; }
      .rc-pill-red   { background: #fee2e2; color: #991b1b; }
      .rc-pill-slate { background: #e2e8f0; color: #334155; }
      .rc-compgrid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 10px 0; }
      .rc-mini { background: #f1f5f9; padding: 6px 8px; border-radius: 4px; text-align: center; border: 1px solid #e2e8f0; }
      .rc-mini-label { font-size: 9px; text-transform: uppercase; color: #64748b; }
      .rc-mini-value { font-size: 13px; font-weight: 700; color: #0f172a; }
      .rc-lowergrid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 10px 0; }
      .rc-cardbox { border: 1px solid #e2e8f0; border-radius: 4px; padding: 8px 10px; background: #f8fafc; }
      .rc-cardbox-title { font-size: 10px; text-transform: uppercase; color: #475569; font-weight: 700; margin-bottom: 4px; }
      .rc-attgrid { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 11px; }
      .rc-attpct { color: #0f172a; font-size: 12px; }
      .rc-remarks { font-size: 11px; color: #334155; }
      .rc-resultbar { margin: 10px 0; padding: 8px; background: #ecfdf5; border: 2px solid #10b981; border-radius: 4px; text-align: center; font-size: 13px; }
      .rc-resultbar-label { font-size: 10px; text-transform: uppercase; color: #475569; margin-right: 6px; }
      .rc-resultbar-pct { font-size: 11px; color: #334155; margin-left: 6px; }
      .rc-signatures { display: flex; justify-content: space-between; margin-top: 40px; gap: 16px; page-break-inside: avoid; }
      .rc-sig-line { border-top: 1.5px solid #0f172a; margin-top: 28px; padding-top: 4px; font-size: 10px; font-weight: 600; text-transform: uppercase; }
      .rc-footer { text-align: center; font-size: 9px; color: #94a3b8; margin-top: 14px; padding-top: 6px; border-top: 1px solid #e2e8f0; }
      @page { size: A4; margin: ${forPdf ? '10mm' : '14mm'}; }
      @media print {
        body { padding: 0; background: #fff; }
        .rc-card { box-shadow: none; border: none; padding: 0; max-width: 100%; }
        .rc-card { page-break-inside: avoid; }
      }
    </style>
  </head>
  <body>
    ${bodyHtml}
  </body>
</html>`
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
