export declare const validationYear: 2024;
export declare const syntheticRucA: string;
export declare const syntheticRucB: string;

export interface FiscalYearTotal {
  currency: string;
  bookCount: number;
  invoiceCount: number;
  incomeMinor: string;
  expenseMinor: string;
  netMinor: string;
  issuedMinor: string;
  creditedMinor: string;
  voidedMinor: string;
  documentNetMinor: string;
  collectedMinor: string;
  refundedMinor: string;
  taxBreakdown: {
    issuedBaseMinor: string;
    issuedTaxMinor: string;
    creditedBaseMinor: string;
    creditedTaxMinor: string;
    voidedBaseMinor: string;
    voidedTaxMinor: string;
    documentBaseNetMinor: string;
    documentTaxNetMinor: string;
  };
  collectionsByMethod: Array<{method: string; amountMinor: string}>;
  refundsByMethod: Array<{method: string; amountMinor: string}>;
}

export interface FiscalYearReconciliation {
  holder: string;
  totals: FiscalYearTotal[];
}

export interface FiscalYearAnnualReport {
  holder: string;
  format: "pdf" | "xlsx";
  bytes: number;
}

export interface FiscalYearValidationResult {
  status: "PASS";
  year: 2024;
  months: 12;
  leapDay: "2024-02-29";
  syntheticRucs: ["synthetic-format-only-not-verified-A", "synthetic-format-only-not-verified-B"];
  annualReports: FiscalYearAnnualReport[];
  reconciliation: FiscalYearReconciliation[];
  checks: string[];
  officialValidity: "NOT_CHECKED — synthetic 13-digit values only; no SRI call, legal determination, tax calculation, or filing";
}

export declare function runFiscalYearValidation(): Promise<FiscalYearValidationResult>;
