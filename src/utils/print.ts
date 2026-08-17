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

function printTemplate(title: string, bodyHtml: string): string {
  return `<!doctype html>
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
