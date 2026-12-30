// Normalize both kinds of visits before checking the idempotency key. No prices from clients.
export function parseSupplies(input:unknown) {
  const supplies:{itemId:string;quantityMilli:number;version:number}[]=[];
  if (input!==undefined) {
    if (!Array.isArray(input) || !input.length || input.length>12)
      return null;
    for (const line of input) {
      if (typeof line?.itemId!=="string" || !/^[\w-]{1,128}$/.test(line.itemId) || Object.keys(line).length!==3 ||
          supplies.some(s=>s.itemId===line.itemId) || typeof line.quantityMilli!=="string" ||
          !/^[1-9]\d{0,12}$/.test(line.quantityMilli) || Number(line.quantityMilli)>1e12 ||
          !Number.isSafeInteger(line.version) || line.version<2) return null;
      supplies.push({itemId:line.itemId,quantityMilli:Number(line.quantityMilli),version:line.version});
    }
    supplies.sort((a,b)=>a.itemId<b.itemId?-1:1);
  }
  return supplies;
}
