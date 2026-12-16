# Builds src/test/fixtures/mpesa-sample.pdf, a small made-up M-Pesa statement for the pdf.ts tests.
# Usage: node -e "import(\"./src/lib/sample.ts\").then(m => console.log(JSON.stringify(m.SAMPLE_STATEMENT.map(l => l.split(\"\\t\")))))" > rows.json
#        python3 src/test/fixtures/make-fixture.py rows.json src/test/fixtures/mpesa-sample.pdf   (needs reportlab)
import json, sys
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4, landscape

rows = json.load(open(sys.argv[1]))
c = canvas.Canvas(sys.argv[2], pagesize=landscape(A4))
c.setTitle('Sample M-PESA statement (fictional)')
cols = [20, 110, 210, 520, 590, 680]

def header(y):
    c.setFont('Helvetica-Bold', 8)
    for x, h in zip(cols, ['Receipt No.', 'Completion Time', 'Details', 'Status', 'Amount', 'Balance']):
        c.drawString(x, y, h)
    c.setFont('Helvetica', 8)

c.setFont('Helvetica-Bold', 11)
c.drawString(20, 570, 'M-PESA STATEMENT (SAMPLE, FICTIONAL DATA)')
y = 545
header(y)
y -= 14
for r in rows:
    for x, v in zip(cols, r):
        c.drawString(x, y, v)
    y -= 12
    if y < 30:
        c.showPage()
        y = 570
        header(y)
        y -= 14
c.save()
