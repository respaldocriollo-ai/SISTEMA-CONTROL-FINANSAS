// Allocate once, in stable service order. Cumulative rounding preserves every cent.
// The Worker and preview use the same rule. Each further cost uses the remaining bases.
export function distributeCosts(bases,shared){
  const remaining=bases.map(base=>base>0n?base:0n);
  const parts=remaining.map(()=>[]);
  let total=remaining.reduce((a,b)=>a+b,0n);
  for(const cost of shared){
    const value=BigInt(cost.amount);
    if(value<1n||value>total)return null;
    let weight=0n,assigned=0n;
    for(let i=0;i<remaining.length;i++){
      weight+=remaining[i];
      const cumulative=(weight*value+total/2n)/total;
      const share=cumulative-assigned;
      if(share)parts[i].push({label:cost.label,amount:String(share),shared:true});
      assigned=cumulative;
      remaining[i]-=share;
    }
    total-=value;
  }
  return parts;
}
