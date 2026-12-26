import test from "node:test";
import assert from "node:assert/strict";

const { buildPdf, buildXlsx, reportFilename } = await import("../public/report-export.js" as string) as {
  buildPdf: (report: ReturnType<typeof sample>, words: Record<string, string>) => Blob;
  buildXlsx: (report: ReturnType<typeof sample>, words: Record<string, string>) => Blob;
  reportFilename: (report: ReturnType<typeof sample>, words: Record<string, string>, extension: string) => string;
};

const words = {
  reportFile: "informe-finanzas", reportTitle: "Informe de finanzas", reportPeriod: "Período", reportCurrency: "Moneda", reportBook: "Proyecto",
  reportTotalIncome: "Ingresos totales", reportTotalExpense: "Egresos totales", reportTotalNet: "Neto del período",
  reportCategory: "Rubro", reportIncome: "Ingresos", reportExpense: "Egresos", reportNet: "Neto", reportCount: "Movimientos",
  reportKindIncome: "Ingreso", reportKindExpense: "Egreso", reportDetail: "Detalle de movimientos", reportDate: "Fecha efectiva",
  reportMovementType: "Tipo", reportAmount: "Importe", reportPayment: "Método de pago", reportNotes: "Notas y cambios",
  reportRecorded: "Registrado (UTC)", reportReversal: "Reverso de", reportUnspecified: "Sin clasificar",
  reportImported: "Importación CSV · lote",
  reportImportRow: "fila",
  income: "Ingreso", expense: "Egreso", cash: "Efectivo", card: "Tarjeta", transfer: "Transferencia", other: "Otro",
  lateRecord: "Registro tardío", reversed: "Asiento revertido",
};

function sample(categories = [{ name: "Café & útiles <niñez>", kind: "expense", incomeMinor: "0",
  expenseMinor: "23450", netMinor: "-23450", entryCount: 4 }]) {
  return { bookName: "Hogar de pruebas", from: "2026-01-01", to: "2026-01-31", currency: "USD", incomeMinor: "123456",
    expenseMinor: "23450", netMinor: "100006", categories, transactions: [{ id: "entry-1", effectiveDate: "2026-01-29",
      kind: "expense", amountMinor: "23450", signedMinor: "23450", note: "Compra de prueba", lateReason: "Recibo tardío",
      reversalOfEntryId: null as string | null, reversalReason: null as string | null,
      importBatchId: null as string | null, importRowNumber: null as number | null,
      isReversal: false as boolean, isReversed: false as boolean, categoryName: "Café & útiles <niñez>",
      createdAt: "2026-01-30T02:15:00.000Z", payments: [{ method: "card", amountMinor: "23450", signedMinor: "23450" }] }] };
}

function readStoredZip(blob: Blob) {
  return blob.arrayBuffer().then(buffer => {
    const bytes = Buffer.from(buffer);
    const files = new Map<string, string>();
    let offset = 0;
    while (bytes.readUInt32LE(offset) === 0x04034B50) {
      const size = bytes.readUInt32LE(offset + 18);
      const nameSize = bytes.readUInt16LE(offset + 26);
      const extraSize = bytes.readUInt16LE(offset + 28);
      const dataOffset = offset + 30 + nameSize + extraSize;
      const name = bytes.toString("utf8", offset + 30, offset + 30 + nameSize);
      files.set(name, bytes.toString("utf8", dataOffset, dataOffset + size));
      offset = dataOffset + size;
    }
    return files;
  });
}

test("XLSX report is a valid package with exact monetary cells and escaped text", async () => {
  const blob = buildXlsx(sample(), words);
  assert.equal(blob.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const files = await readStoredZip(blob);
  assert.deepEqual([...files.keys()], ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml", "xl/styles.xml"]);
  const sheet = files.get("xl/worksheets/sheet1.xml")!;
  assert.match(sheet, /Café &amp; útiles &lt;niñez&gt;/);
  assert.match(sheet, /<c r="B2" s="0" t="inlineStr"><is><t xml:space="preserve">Hogar de pruebas<\/t>/);
  assert.match(sheet, /<c r="B5" s="2"><v>1234\.56<\/v><\/c>/);
  assert.match(sheet, /<c r="D10" s="2"><v>234\.50<\/v><\/c>/);
  assert.match(sheet, /<c r="A9" s="1"/);
  assert.match(sheet, /<c r="A12" s="1"[^>]*t="inlineStr"/);
  assert.match(sheet, /<c r="A14" s="0" t="inlineStr"><is><t xml:space="preserve">2026-01-29<\/t>/);
  assert.match(sheet, /<c r="D14" s="2"><v>234\.50<\/v><\/c>/);
  assert.match(sheet, /Compra de prueba/);
  assert.match(sheet, /Tarjeta: 234\.50 USD/);
  assert.doesNotMatch(sheet, /<f>/);
  const reversal = buildXlsx({ ...sample(), transactions: [{ ...sample().transactions[0], isReversal: true,
    signedMinor: "-23450", reversalReason: "Duplicado",
    payments: [{ method: "card", amountMinor: "23450", signedMinor: "-23450" }] }] }, words);
  const reversedSheet = (await readStoredZip(reversal)).get("xl/worksheets/sheet1.xml")!;
  assert.match(reversedSheet, /<c r="D14" s="2"><v>-234\.50<\/v><\/c>/);
  assert.match(reversedSheet, /Reverso de Egreso/);
  assert.match(reversedSheet, /Tarjeta: -234\.50 USD/);
  const imported = { ...sample(), transactions: [{ ...sample().transactions[0], importBatchId: "batch-123", importRowNumber: 2 }] };
  const importedSheet = (await readStoredZip(buildXlsx(imported, words))).get("xl/worksheets/sheet1.xml")!;
  assert.match(importedSheet, /Importación CSV · lote batch-123 · fila 2/);
});

test("download filenames include a safe project slug", () => {
  assert.equal(reportFilename(sample(), words, "xlsx"), "informe-finanzas-hogar-de-pruebas-2026-01-01-2026-01-31.xlsx");
  assert.equal(reportFilename({ ...sample(), bookName: "../ Frío & Té /" }, words, "pdf"),
    "informe-finanzas-frio-te-2026-01-01-2026-01-31.pdf");
});

test("XLSX monetary cells preserve ISO exponents for zero and four decimal currencies", async () => {
  const clf = { ...sample(), currency: "CLF", incomeMinor: "12345678", expenseMinor: "23450", netMinor: "12322228" };
  const clfFiles = await readStoredZip(buildXlsx(clf, words));
  const clfSheet = clfFiles.get("xl/worksheets/sheet1.xml")!;
  assert.match(clfSheet, /<c r="B5" s="2"><v>1234\.5678<\/v><\/c>/);
  assert.match(clfSheet, /<c r="D10" s="2"><v>2\.3450<\/v><\/c>/);
  assert.match(clfFiles.get("xl/styles.xml")!, /formatCode="#,##0\.0000"/);

  const jpy = { ...sample(), currency: "JPY", incomeMinor: "1234", expenseMinor: "23", netMinor: "1211" };
  const jpyFiles = await readStoredZip(buildXlsx(jpy, words));
  assert.match(jpyFiles.get("xl/worksheets/sheet1.xml")!, /<c r="B5" s="2"><v>1234<\/v><\/c>/);
  assert.match(jpyFiles.get("xl/styles.xml")!, /formatCode="#,##0"/);
});

test("PDF report contains valid offsets, Spanish text and paginates long reports", async () => {
  const categories = [sample().categories[0], ...Array.from({ length: 59 }, (_, index) => ({ name: "Categoría " + index,
    kind: "expense", incomeMinor: "0", expenseMinor: "100", netMinor: "-100", entryCount: 1 }))];
  const bytes = Buffer.from(await buildPdf(sample(categories), words).arrayBuffer());
  const pdf = bytes.toString("ascii");
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.match(pdf, /\/Encoding \/WinAnsiEncoding/);
  assert.match(pdf, /<436166e9202620fa74696c6573203c6e69f1657a3e>/i);
  assert.ok(pdf.includes(Buffer.from("2026-01-29").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Compra de prueba").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Tarjeta: 234.50 USD").toString("hex")));
  const importedPdf = Buffer.from(await buildPdf({ ...sample(), transactions: [{ ...sample().transactions[0],
    importBatchId: "batch-123", importRowNumber: 2 }] }, words).arrayBuffer()).toString("ascii");
  assert.ok(importedPdf.includes(Buffer.from("batch-123").toString("hex")));
  assert.ok(importedPdf.includes(Buffer.from("fila 2").toString("hex")));
  assert.ok(Number(/\/Count (\d+)/.exec(pdf)?.[1]) > 1);
  const xref = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)?.[1]);
  assert.equal(bytes.toString("ascii", xref, xref + 4), "xref");
  const table = pdf.slice(xref).split("\n");
  const count = Number(table[1].split(" ")[1]);
  for (let id = 1; id < count; id++) {
    const position = Number(table[id + 2].slice(0, 10));
    assert.ok(bytes.toString("ascii", position, position + String(id).length + 6).startsWith(id + " 0 obj"));
  }
});

test("supplier totals use immutable IDs, preserve names and generate a filterable Excel tab", async()=>{
  const {supplierTotals}=await import("../public/expense-analysis.js" as string);
  const base=sample();
  const expense={...base.transactions[0],supplierId:"one",supplierName:"Tienda & Co"};
  const transactions=[expense,{...expense,supplierName:"Renamed",signedMinor:"550"},
    {...expense,isReversal:true,signedMinor:"-23450"}, {...expense,supplierId:"two"},
    {...expense,kind:"income"},base.transactions[0]];
  const grouped=supplierTotals(transactions,"Sin proveedor");
  assert.deepEqual(grouped,[
    {name:"Tienda & Co / Renamed",purchases:2,reversals:1,netMinor:"550"},
    {name:"Tienda & Co",purchases:1,reversals:0,netMinor:"23450"},
    {name:"Sin proveedor",purchases:1,reversals:0,netMinor:"23450"},
  ]);
  const labels={...words,supplierLabel:"Proveedor",supplierTitle:"Gastos por proveedor",missingSupplier:"Sin proveedor",
    purchases:"Compras",refunds:"Reversos"};
  const files=await readStoredZip(buildXlsx({...base,transactions},labels));
  assert.match(files.get("xl/workbook.xml")!,/Gastos por proveedor/);
  const sheet=files.get("xl/worksheets/sheet2.xml")!;
  assert.match(sheet,/Tienda &amp; Co \/ Renamed/);
  assert.match(sheet,/<autoFilter ref="A1:E4"/);
  assert.match(sheet,/<c r="D2" s="2"><v>5.50<\/v>/);
  assert.ok((await buildPdf({...base,transactions},labels).text()).includes(Buffer.from(labels.supplierTitle).toString("hex")));
});
