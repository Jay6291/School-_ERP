// Print a hidden DOM node by id. Used by profile / list print.
export function printElement(elementId: string, title = 'Print') {
  const node = document.getElementById(elementId)
  if (!node) return
  const clone = node.cloneNode(true) as HTMLElement
  const win = window.open('', 'PRINT', 'width=900,height=700')
  if (!win) return
  win.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>
          body { font-family: 'Inter', system-ui, -apple-system, Segoe UI, sans-serif; color: #0f172a; padding: 24px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 12px; text-align: left; }
          th { background: #f1f5f9; font-weight: 600; }
          h1, h2, h3 { margin: 0 0 8px; }
          .no-print { display: none !important; }
          img { max-width: 120px; }
          @page { size: A4; margin: 14mm; }
        </style>
      </head>
      <body>
        ${clone.outerHTML}
      </body>
    </html>
  `)
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
    win.close()
  }, 300)
}
