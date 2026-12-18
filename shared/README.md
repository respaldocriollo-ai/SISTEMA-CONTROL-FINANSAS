# Currency catalog

`currency-catalog.json` is the shared ISO 4217 currency-code and minor-unit snapshot used by the Worker and the interface. Its upstream data is the ISO list one included with `currency-codes` 2.2.0, published 2024-06-25. The package is MIT licensed; see its upstream project at https://github.com/freeall/currency-codes. The Caribbean guilder (XCG) was added for the 2025 adoption by Curaçao and Sint Maarten; its numeric code is 532 and exponent is 2.

ISO data and names can change. Review the current ISO list before product releases. `XXX` (no currency involved) is intentionally excluded from money entry. Having a code in this catalog does not implement exchange rates, foreign-currency accounts, tax rules, or cross-currency consolidation.
