const requiredColumns = ["date", "kind", "amount", "currency", "cash_account", "category", "payment_method"];
const optionalColumns = ["note", "late_reason"];
const maximumBytes = 32 * 1024;
const maximumRows = 100;

function chooseDelimiter(text) {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (let index = 0; index < text.length && text[index] !== "\n" && text[index] !== "\r"; index++) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') index++;
      else quoted = !quoted;
    } else if (!quoted && character === ",") commas++;
    else if (!quoted && character === ";") semicolons++;
  }
  return semicolons > commas ? ";" : ",";
}

function parseRecords(text, delimiter) {
  const records = [];
  let record = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') { field += '"'; index++; }
        else {
          const next = text[index + 1];
          if (next !== undefined && next !== delimiter && next !== "\r" && next !== "\n") throw new Error("INVALID_CSV_QUOTE");
          quoted = false;
        }
      } else field += character;
      continue;
    }
    if (character === '"') {
      if (field) throw new Error("INVALID_CSV_QUOTE");
      quoted = true;
    } else if (character === delimiter) {
      record.push(field); field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index++;
      record.push(field); field = "";
      if (record.some(value => value.trim())) records.push(record);
      record = [];
    } else field += character;
  }
  if (quoted) throw new Error("INVALID_CSV_QUOTE");
  record.push(field);
  if (record.some(value => value.trim())) records.push(record);
  return records;
}

export function parseImportCsv(source) {
  if (typeof source !== "string" || new TextEncoder().encode(source).byteLength > maximumBytes) {
    throw new Error("IMPORT_FILE_TOO_LARGE");
  }
  const text = source.replace(/^\uFEFF/, "");
  const records = parseRecords(text, chooseDelimiter(text));
  if (!records.length) throw new Error("INVALID_IMPORT_HEADER");
  const headers = records[0].map(value => value.trim().toLowerCase());
  if (new Set(headers).size !== headers.length || requiredColumns.some(name => !headers.includes(name)) ||
      headers.some(name => ![...requiredColumns, ...optionalColumns].includes(name))) {
    throw new Error("INVALID_IMPORT_HEADER");
  }
  const rows = [];
  for (const record of records.slice(1)) {
    if (record.length !== headers.length) throw new Error("INVALID_CSV_COLUMNS");
    const data = Object.fromEntries(headers.map((header, index) => [header, record[index]]));
    if (requiredColumns.some(name => !data[name]?.trim())) throw new Error("INVALID_IMPORT_ROW");
    rows.push(data);
    if (rows.length > maximumRows) throw new Error("IMPORT_ROW_LIMIT");
  }
  if (!rows.length) throw new Error("IMPORT_EMPTY");
  return rows;
}

export function importCsvTemplate() {
  return "\uFEFFdate;kind;amount;currency;cash_account;category;payment_method;note;late_reason\r\n";
}
