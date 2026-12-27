export declare const syntheticRuc: string;
export declare const fiscalMonth: string;

export interface FiscalValidationTotal {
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
}

export interface FiscalValidationAnomaly {
  case: string;
  status: number;
  code: string;
  totalsProduced?: boolean;
}

export interface FiscalValidationResult {
  status: "PASS";
  scenario: string;
  month: string;
  taxIdentifier: "synthetic-format-only-not-verified";
  projects: number;
  currencies: string[];
  totals: FiscalValidationTotal[];
  checks: string[];
  anomalies: FiscalValidationAnomaly[];
  officialValidity: "NOT_CHECKED — no SRI call, legal determination, tax calculation, or filing";
}

export declare function runFiscalValidation(): Promise<FiscalValidationResult>;
