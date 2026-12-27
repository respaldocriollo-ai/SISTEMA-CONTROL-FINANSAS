import { supplierTotals } from "./expense-analysis.js";
import { currencyDigits } from "./currency-catalog.js";
const encoder = new TextEncoder();

export function decimalAmount(minor, currency) {
  if (!/^-?\d+$/.test(String(minor))) throw new Error("Invalid report amount");
  const digits = currencyDigits(currency);
  const value = BigInt(minor);
  const absolute = value < 0n ? -value : value;
  const scale = 10n ** BigInt(digits);
  const fraction = digits ? "." + (absolute % scale).toString().padStart(digits, "0") : "";
  return (value < 0n ? "-" : "") + (absolute / scale).toString() + fraction;
}

function xml(value) {
  let safe = "";
  for (const character of String(value ?? "")) {
    const point = character.codePointAt(0);
    safe += point >= 0x20 && point <= 0xD7FF || point >= 0xE000 && point <= 0xFFFD || point >= 0x10000 && point <= 0x10FFFF
      ? character : "\uFFFD";
  }
  return safe.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function columnName(number) {
  let name = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1;
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function littleEndian(size, values) {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  for (const [method, offset, value] of values) view[method](offset, value, true);
  return bytes;
}

function zip(files) {
  const localParts = [];
  const directoryParts = [];
  let offset = 0;
  for (const [name, contents] of files) {
    const fileName = encoder.encode(name);
    const data = encoder.encode(contents);
    const checksum = crc32(data);
    const localHeader = littleEndian(30, [
      ["setUint32", 0, 0x04034B50], ["setUint16", 4, 20], ["setUint16", 6, 0x0800],
      ["setUint16", 8, 0], ["setUint16", 10, 0], ["setUint16", 12, 0x0021],
      ["setUint32", 14, checksum], ["setUint32", 18, data.length], ["setUint32", 22, data.length],
      ["setUint16", 26, fileName.length], ["setUint16", 28, 0],
    ]);
    localParts.push(localHeader, fileName, data);
    const directoryHeader = littleEndian(46, [
      ["setUint32", 0, 0x02014B50], ["setUint16", 4, 20], ["setUint16", 6, 20],
      ["setUint16", 8, 0x0800], ["setUint16", 10, 0], ["setUint16", 12, 0],
      ["setUint16", 14, 0x0021], ["setUint32", 16, checksum], ["setUint32", 20, data.length],
      ["setUint32", 24, data.length], ["setUint16", 28, fileName.length], ["setUint16", 30, 0],
      ["setUint16", 32, 0], ["setUint16", 34, 0], ["setUint32", 36, 0], ["setUint32", 42, offset],
    ]);
    directoryParts.push(directoryHeader, fileName);
    offset += localHeader.length + fileName.length + data.length;
  }
  const directorySize = directoryParts.reduce((total, part) => total + part.length, 0);
  const end = littleEndian(22, [
    ["setUint32", 0, 0x06054B50], ["setUint16", 4, 0], ["setUint16", 6, 0],
    ["setUint16", 8, files.length], ["setUint16", 10, files.length],
    ["setUint32", 12, directorySize], ["setUint32", 16, offset], ["setUint16", 20, 0],
  ]);
  return new Blob([...localParts, ...directoryParts, end], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function transactionType(transaction, words) {
  if(transaction.financeOperation==="refund") return (transaction.isReversal ? words.reportReversal+" " : "")+words.reportRefund;
  const type = transaction.isReversal ? words.reportReversal + " " + (words[transaction.kind] ?? transaction.kind) :
    words[transaction.kind] ?? transaction.kind;
  return transaction.attendanceRecord ? type + " · " + words.reportAttendance : type;
}

function transactionPayments(transaction, report, words) {
  return (transaction.payments ?? []).map(payment =>
    (words[payment.method] ?? words.reportUnspecified ?? payment.method) + ": " +
    decimalAmount(payment.signedMinor ?? payment.amountMinor, report.currency) + " " + report.currency).join("; ");
}

function transactionNotes(transaction, words) {
  return [transaction.supplierName && words.supplierLabel + ": " + transaction.supplierName, transaction.note, transaction.lateReason && words.lateRecord + ": " + transaction.lateReason,
    transaction.reversalReason && words.reportReversal + ": " + transaction.reversalReason,
    transaction.importBatchId && words.reportImported + " " + transaction.importBatchId + " · " + words.reportImportRow + " " + transaction.importRowNumber,
    transaction.isReversed && words.reversed].filter(Boolean).join(" · ");
}

function transactionPdfLines(transaction, report, words) {
  return [
    ...wrap(transaction.effectiveDate + " · " + transactionType(transaction, words) + " · " + transaction.categoryName)
      .map(text => ({ text, size: 10 })),
    ...wrap(words.reportAmount + ": " + report.currency + " " + decimalAmount(transaction.signedMinor, report.currency))
      .map(text => ({ text, size: 9 })),
    ...wrap(words.reportPayment + ": " + (transactionPayments(transaction, report, words) || words.reportUnspecified))
      .map(text => ({ text, size: 9 })),
    ...wrap(words.reportNotes + ": " + (transactionNotes(transaction, words) || "—"))
      .map(text => ({ text, size: 9 })),
    ...wrap(words.reportRecorded + ": " + transaction.createdAt).map(text => ({ text, size: 9 })),
    { text: "", size: 6 },
  ];
}

function spreadsheet(report, words) {
  const textCell = (row, column, value, style = 0) => `<c r="${columnName(column)}${row}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  const amountCell = (row, column, value) => `<c r="${columnName(column)}${row}" s="2"><v>${decimalAmount(value, report.currency)}</v></c>`;
  const integerCell = (row, column, value) => {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 0) throw new Error("Invalid report count");
    return `<c r="${columnName(column)}${row}"><v>${number}</v></c>`;
  };
  const detailTitleRow = 11 + report.categories.length;
  const detailHeaderRow = detailTitleRow + 1;
  const detailRows = report.transactions ?? [];
  const rows = [
    [textCell(1, 1, words.reportTitle, 1)],
    [textCell(2, 1, words.reportBook, 3), textCell(2, 2, report.bookName ?? "")],
    [textCell(3, 1, words.reportPeriod, 3), textCell(3, 2, report.from + " — " + report.to)],
    [textCell(4, 1, words.reportCurrency, 3), textCell(4, 2, report.currency)],
    [textCell(5, 1, words.reportTotalIncome, 3), amountCell(5, 2, report.incomeMinor)],
    [textCell(6, 1, words.reportTotalExpense, 3), amountCell(6, 2, report.expenseMinor)],
    [textCell(7, 1, words.reportTotalNet, 3), amountCell(7, 2, report.netMinor)],
    [],
    [words.reportCategory, words.reportType, words.reportIncome, words.reportExpense, words.reportNet, words.reportCount, words.reportCurrency]
      .map((value, index) => textCell(9, index + 1, value, 1)),
    ...report.categories.map((category, index) => {
      const row = index + 10;
      return [
        textCell(row, 1, category.name), textCell(row, 2, category.kind === "income" ? words.reportKindIncome : words.reportKindExpense),
        amountCell(row, 3, category.incomeMinor), amountCell(row, 4, category.expenseMinor),
        amountCell(row, 5, category.netMinor), integerCell(row, 6, category.entryCount), textCell(row, 7, report.currency),
      ];
    }),
    [],
    [textCell(detailTitleRow, 1, words.reportDetail, 1)],
    [words.reportDate, words.reportMovementType, words.reportCategory, words.reportAmount, words.reportPayment,
      words.reportNotes, words.reportRecorded].map((value, index) => textCell(detailHeaderRow, index + 1, value, 1)),
    ...detailRows.map((transaction, index) => {
      const row = detailHeaderRow + index + 1;
      return [textCell(row, 1, transaction.effectiveDate), textCell(row, 2, transactionType(transaction, words)),
        textCell(row, 3, transaction.categoryName), amountCell(row, 4, transaction.signedMinor),
        textCell(row, 5, transactionPayments(transaction, report, words)), textCell(row, 6, transactionNotes(transaction, words)),
        textCell(row, 7, transaction.createdAt)];
    }),
  ].map((cells, index) => `<row r="${index + 1}">${cells.join("")}</row>`).join("");
  const columns = `<col min="1" max="1" width="20" customWidth="1"/><col min="2" max="2" width="22" customWidth="1"/><col min="3" max="3" width="34" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/><col min="5" max="5" width="38" customWidth="1"/><col min="6" max="6" width="55" customWidth="1"/><col min="7" max="7" width="26" customWidth="1"/>`;
  const suppliers = supplierTotals(detailRows,words.missingSupplier);
  const extra = [];
  if (suppliers.length) {
    const data = [
      [words.supplierLabel,words.purchases,words.refunds,words.reportNet,words.reportCurrency]
        .map((label,i)=>textCell(1,i+1,label,1)),
      ...suppliers.map((item,i)=>[textCell(i+2,1,item.name),integerCell(i+2,2,item.purchases),
        integerCell(i+2,3,item.reversals),amountCell(i+2,4,item.netMinor),textCell(i+2,5,report.currency)]),
    ];
    extra.push({name:words.supplierTitle,columns,freeze:true,filter:"A1:E"+data.length,
      rows:data.map((cells,i)=>'<row r="'+(i+1)+'">'+cells.join("")+'</row>').join("")});
  }
  return spreadsheetFile(rows, columns, report.currency, extra);
}

function spreadsheetFile(rows, columns, currency, extraSheets = [], firstSheet = {}) {
  const sheets = [{ name: "Finanzas", rows, columns, ...firstSheet }, ...extraSheets];
  const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const spreadsheetNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const packageNs = "http://schemas.openxmlformats.org/package/2006/relationships";
  const relationsNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const views = '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>';
  const paths = sheets.map((_, index) => `worksheets/sheet${index + 1}.xml`);
  const files = sheets.map((sheet, index) => [`xl/${paths[index]}`, `${xmlHeader}<worksheet xmlns="${spreadsheetNs}">${sheet.freeze ? views : ""}<cols>${sheet.columns}</cols><sheetData>${sheet.rows}</sheetData>${sheet.filter ? `<autoFilter ref="${sheet.filter}"/>` : ""}</worksheet>`]);
  const sheetList = sheets.map((sheet, index) =>
    `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("");
  const workbook = `${xmlHeader}<workbook xmlns="${spreadsheetNs}" xmlns:r="${relationsNs}"><sheets>${sheetList}</sheets></workbook>`;
  const sheetTypes = paths.map(path =>
    `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  const contentTypes = `${xmlHeader}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetTypes}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const rootRels = `${xmlHeader}<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relationsNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const sheetRels = paths.map((path, index) =>
    `<Relationship Id="rId${index + 1}" Type="${relationsNs}/worksheet" Target="${path}"/>`).join("");
  const workbookRels = `${xmlHeader}<Relationships xmlns="${packageNs}">${sheetRels}<Relationship Id="rId${paths.length + 1}" Type="${relationsNs}/styles" Target="styles.xml"/></Relationships>`;
  const digits = currency ? currencyDigits(currency) : firstSheet.decimalPlaces ?? 2;
  const decimalFormat = "#,##0" + (digits ? "." + "0".repeat(digits) : "");
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="${decimalFormat}"/></numFmts><fonts count="3"><font><sz val="11"/><color rgb="FF18332D"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF18332D"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF236B57"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zip([
    ["[Content_Types].xml", contentTypes], ["_rels/.rels", rootRels], ["xl/workbook.xml", workbook],
    ["xl/_rels/workbook.xml.rels", workbookRels], ...files, ["xl/styles.xml", styles],
  ]);
}

export function save(blob, filename) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function filenamePart(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "proyecto";
}

export function reportFilename(report, words, extension) {
  return words.reportFile + "-" + filenamePart(report.bookName) + "-" + report.from + "-" + report.to + "." + extension;
}

export function buildXlsx(report, words) {
  return spreadsheet(report, words);
}

export function downloadXlsx(report, words) {
  save(buildXlsx(report, words), reportFilename(report, words, "xlsx"));
}

const winAnsiExtras = new Map([
  [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85], [0x2020, 0x86],
  [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C],
  [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95],
  [0x2013, 0x96], [0x2014, 0x97], [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B],
  [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F],
]);

// Preserve the identity of characters outside the built-in PDF font.
export function printablePdfText(value) {
  return Array.from(String(value).normalize("NFC"), character => {
    const point = character.codePointAt(0);
    return point >= 0x20 && point <= 0x7E || point >= 0xA0 && point <= 0xFF || winAnsiExtras.has(point)
      ? character : "[U+" + point.toString(16).toUpperCase().padStart(4, "0") + "]";
  }).join("");
}

function pdfString(text) {
  let hex = "";
  for (const character of String(text)) {
    const point = character.codePointAt(0);
    const byte = point <= 0x7F || point >= 0xA0 && point <= 0xFF ? point : winAnsiExtras.get(point) ?? 0x3F;
    hex += byte.toString(16).padStart(2, "0");
  }
  return "<" + hex + ">";
}

function wrap(text, width = 82) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (let word of words) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = "";
    }
    while (word.length > width) {
      if (line) { lines.push(line); line = ""; }
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    line = line ? line + " " + word : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function reportPdf(report, words) {
  const heading = [
    { text: words.reportTitle, size: 16 },
    { text: words.reportBook + ": " + (report.bookName ?? ""), size: 11 },
    { text: words.reportPeriod + ": " + report.from + " — " + report.to, size: 11 },
    { text: words.reportCurrency + ": " + report.currency, size: 11 },
    { text: words.reportTotalIncome + ": " + report.currency + " " + decimalAmount(report.incomeMinor, report.currency), size: 11 },
    { text: words.reportTotalExpense + ": " + report.currency + " " + decimalAmount(report.expenseMinor, report.currency), size: 11 },
    { text: words.reportTotalNet + ": " + report.currency + " " + decimalAmount(report.netMinor, report.currency), size: 11 },
    { text: "", size: 9 },
    { text: words.reportCategory + " · " + words.reportIncome + " / " + words.reportExpense + " / " + words.reportNet, size: 11 },
  ];
  const repeatedHeader = heading.slice(0, 4).concat([{ text: words.reportCategory, size: 11 }]);
  const pages = [heading.slice()];
  for (const category of report.categories) {
    const categoryLines = wrap(category.name).map(text => ({ text, size: 10 }));
    categoryLines.push(...wrap("  " + words.reportIncome + ": " + report.currency + " " + decimalAmount(category.incomeMinor, report.currency) +
      " | " + words.reportExpense + ": " + report.currency + " " + decimalAmount(category.expenseMinor, report.currency) +
      " | " + words.reportNet + ": " + report.currency + " " + decimalAmount(category.netMinor, report.currency) +
      " | " + words.reportCount + ": " + category.entryCount).map(text => ({ text, size: 9 })));
    if (pages.at(-1).length + categoryLines.length > 45) pages.push(repeatedHeader.slice());
    pages.at(-1).push(...categoryLines);
  }
  const transactions = report.transactions ?? [];
  const suppliers = supplierTotals(transactions,words.missingSupplier);
  if (suppliers.length) {
    const supplierHeading = {text:words.supplierTitle,size:12};
    if (pages.at(-1).length>39) pages.push(heading.slice(0,4));
    pages.at(-1).push({text:"",size:9},supplierHeading);
    for (const item of suppliers) {
      const lines = wrap(item.name+" · "+words.purchases+": "+item.purchases+" · "+words.refunds+": "+item.reversals+
        " · "+words.reportNet+": "+report.currency+" "+decimalAmount(item.netMinor,report.currency));
      for (const text of lines) {
        if (pages.at(-1).length>=45) pages.push([...heading.slice(0,4),supplierHeading]);
        pages.at(-1).push({text,size:10});
      }
    }
  }
  if (transactions.length) {
    const detailHeader = heading.slice(0, 4).concat([{ text: words.reportDetail, size: 12 }]);
    const firstLines = transactionPdfLines(transactions[0], report, words);
    if (pages.at(-1).length + firstLines.length + 2 <= 45) {
      pages.at(-1).push({ text: "", size: 9 }, { text: words.reportDetail, size: 12 });
    } else pages.push(detailHeader.slice());
    for (const transaction of transactions) {
      const transactionLines = transactionPdfLines(transaction, report, words);
      if (pages.at(-1).length + transactionLines.length > 45) pages.push(detailHeader.slice());
      pages.at(-1).push(...transactionLines);
    }
  }
  return pdfFile(pages);
}

function pdfFile(pages) {
  const streams = pages.map(lines => lines.map((line, index) => {
    const y = 790 - index * 16;
    return `BT /F1 ${line.size} Tf 48 ${y} Td ${pdfString(line.text)} Tj ET`;
  }).join("\n"));
  const objects = [];
  const fontId = 3 + streams.length * 2;
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${streams.map((_, index) => (3 + index * 2) + " 0 R").join(" ")}] /Count ${streams.length} >>`;
  streams.forEach((stream, index) => {
    const pageId = 3 + index * 2;
    const streamId = pageId + 1;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`;
  });
  objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  const header = "%PDF-1.4\n";
  const chunks = [header];
  const offsets = ["0000000000 65535 f \n"];
  let bytePosition = encoder.encode(header).length;
  for (let id = 1; id < objects.length; id++) {
    offsets.push(String(bytePosition).padStart(10, "0") + " 00000 n \n");
    const chunk = id + " 0 obj\n" + objects[id] + "\nendobj\n";
    chunks.push(chunk);
    bytePosition += encoder.encode(chunk).length;
  }
  chunks.push(`xref\n0 ${objects.length}\n`, ...offsets,
    `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${bytePosition}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

export function buildPdf(report, words) {
  return reportPdf(report, words);
}

export function downloadPdf(report, words) {
  save(buildPdf(report, words), reportFilename(report, words, "pdf"));
}

function tableRows(table, header = false, styleDecimals = false) {
  return table.map((cells, index) => {
    const row = index + 1;
    const content = cells.map((value, column) => {
      if (value === "" || value == null) return "";
      const ref = columnName(column + 1) + row;
      const amount = typeof value === "object" ? value.decimal : null;
      if (amount !== null && /^-?\d+(?:\.\d+)?$/.test(amount) &&
          amount.replace(/[^0-9]/g, "").replace(/^0+/, "").replace(/0+$/, "").length <= 15) {
        return `<c r="${ref}"${styleDecimals ? ' s="2"' : ""}><v>${amount}</v></c>`;
      }
      return `<c r="${ref}"${header && index === 0 ? ' s="1"' : ""} t="inlineStr"><is><t xml:space="preserve">${xml(amount ?? value)}</t></is></c>`;
    }).join("");
    return `<row r="${row}"${header && index === 0 ? ' ht="32" customHeight="1"' : ""}>${content}</row>`;
  }).join("");
}

export function buildTableXlsx(table, { columns = 5, widths = [], name, freeze = false, summary, details, decimalPlaces } = {}) {
  if (decimalPlaces !== undefined && (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 12)) throw new RangeError("Invalid decimal places");
  const columnXml = widths.length
    ? Array.from({ length: columns }, (_, index) =>
      `<col min="${index + 1}" max="${index + 1}" width="${widths[index] ?? 20}" customWidth="1"/>`).join("")
    : `<col min="1" max="${columns}" width="24" customWidth="1"/>`;
  const extra = summary ? [{ name: summary.name, rows: tableRows(summary.rows),
    columns: '<col min="1" max="1" width="42" customWidth="1"/><col min="2" max="4" width="28" customWidth="1"/>' }] : [];
  if (details) {
    const detailColumnXml = Array.from({ length: details.rows[0]?.length ?? 1 }, (_, index) =>
      `<col min="${index + 1}" max="${index + 1}" width="${details.widths[index] ?? 20}" customWidth="1"/>`).join("");
    extra.push({ name: details.name, rows: tableRows(details.rows, true), columns: detailColumnXml, freeze: true,
      filter: `A1:${columnName(details.rows[0]?.length ?? 1)}${details.rows.length}` });
  }
  return spreadsheetFile(tableRows(table, freeze, decimalPlaces !== undefined), columnXml, undefined, extra, {
    decimalPlaces,
    ...(name ? { name } : {}), freeze,
    filter: freeze ? "A1:" + columnName(columns) + table.length : undefined,
  });
}

export function buildTablePdf(title, table, { repeat = [], groups = [], lineWidth = 82 } = {}) {
  if (!Number.isInteger(lineWidth) || lineWidth < 1) throw new RangeError("Invalid line width");
  const linesFor = row => wrap(row.map(value => typeof value === "object" ? value.decimal : value)
    .join("  |  "),lineWidth).map(text => ({ text, size: 10 }));
  const titleLine = [{ text: title, size: 16 }];
  const repeatedHeader = [...titleLine, ...repeat.flatMap(linesFor)];
  const pages = [titleLine.slice()];
  const append = lines => {
    if (pages.at(-1).length + lines.length > 45) pages.push(repeatedHeader.slice());
    pages.at(-1).push(...lines);
  };
  for (const row of table) append(linesFor(row));
  for (const group of groups) append(group.flatMap(linesFor));
  return pdfFile(pages);
}
