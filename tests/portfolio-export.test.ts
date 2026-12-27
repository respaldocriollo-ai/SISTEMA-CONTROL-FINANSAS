import assert from "node:assert/strict";
import {test} from "node:test";
const {portfolioFile,verifyPortfolio}=await import("../public/invoice-portfolio.js" as string);
const scope={bookId:"one",bookName:"Shop",issuerTaxId:"0000000000001",currency:"USD",asOf:"2024-02-29",state:"all",offset:0};
const invoice={number:"=9+2",invoiceId:"i",date:"2024-02-01",dueDate:"2024-02-15",state:"overdue",establishment:"001",
  pointOfSale:"002",netMinor:"10000",netCollectedMinor:"2500",dueMinor:"7500",refundDueMinor:"0"};
const sample={...scope,reviewRequired:true,holderId:"entity",holderName:"Synthetic",nextOffset:null,
  invoices:[invoice,{...invoice,invoiceId:"ii",number:"002",state:"refund_due",netMinor:"2200",refundDueMinor:"300",dueMinor:"0"}],
  totals:{invoiceCount:2,dueMinor:"7500",overdueMinor:"7500",refundDueMinor:"300"}};

test("document balances retain overdue and refundable amounts without offsetting invoices",async()=>{
  verifyPortfolio(sample,scope);
  for(const lang of ["es","en"]){
    const bytes=Buffer.from(await portfolioFile(sample,scope,lang).arrayBuffer());
    for(const key of ["<v>75.00</v>","<v>3.00</v>","0000000000001","=9+2"]) assert.ok(bytes.includes(key));
    assert.equal(bytes.includes("<f>"),false);
  }
});

test("portfolio refuses changing scope, mismatched dates, invalid status, incomplete and duplicate documents",()=>{
  for(const patch of [{bookId:"two"},{currency:"JPY"},{issuerTaxId:"other"},{asOf:"2024-03-01"},{reviewRequired:false},
    {invoices:[invoice,invoice]},{invoices:[invoice]},{totals:{...sample.totals,overdueMinor:"0"}},
    {invoices:[{...invoice,state:"pending"},sample.invoices[1]]},
    {invoices:[{...invoice,netCollectedMinor:"2501"},sample.invoices[1]]}]){
    assert.throws(()=>portfolioFile({...sample,...patch},scope,"es"));
  }
});
