/** How a paper looks when nobody says anything else: plain HTML is enough for an invoice. */
export const LOOK = `
body { font-size: 10pt; line-height: 1.5; color: #1c1917; margin: 0; }
h1, h2, h3 { line-height: 1.2; letter-spacing: -0.015em; break-after: avoid; }
h1 { font-size: 22pt; margin: 0 0 14pt; }
h2 { font-size: 14pt; margin: 18pt 0 6pt; }
h3 { font-size: 11pt; margin: 12pt 0 4pt; }
p { margin: 0 0 8pt; }
a { color: inherit; }
small { font-size: 8pt; color: #78716c; }
hr { border: 0; border-top: 0.5pt solid #d6d3d1; margin: 14pt 0; }
ul, ol { margin: 0 0 8pt; padding-left: 16pt; }
blockquote { margin: 0 0 8pt; padding-left: 10pt; border-left: 2pt solid #d6d3d1; }
address { font-style: normal; white-space: pre-line; }
header, footer { display: flex; justify-content: space-between; gap: 24pt; }
img { max-width: 100%; }
table { width: 100%; border-collapse: collapse; margin: 14pt 0; }
th { font-size: 8pt; font-weight: 500; color: #78716c; text-align: left; vertical-align: bottom; }
td { vertical-align: top; }
th, td { padding: 5pt 12pt 5pt 0; border-bottom: 0.5pt solid #d6d3d1; }
tr { break-inside: avoid; }
.number { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
th:last-child, td:last-child { padding-right: 0; }
.total { font-weight: 700; }
.band { display: flex; justify-content: space-between; align-items: center; width: 100%; height: 100%; font-size: 8pt; color: #78716c; }
`;
