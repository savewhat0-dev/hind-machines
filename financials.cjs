// Amounts are in whole INR. COD becomes collected only after payment is recorded.
module.exports=(orders,expenses)=>{
 const totals={collected:0,refunds:0,pending:0,settling:0,goods:0,delivery:0,other:0,missing:0,expenses:expenses.reduce((n,x)=>n+Number(x.amount),0)};
 for(const o of orders){
   if(!o.reserved)continue;
   if(o.state==="cod"&&!o.cancelled&&!o.refunded)totals.pending+=o.total;
   if(o.collectedAt&&!o.settledAt&&!o.refunded)totals.settling+=o.total;
   const paid=o.state==="paid";
   if(paid){totals.collected+=o.total;totals.refunds+=Number(o.refunded||0);}
   const consumed=paid&&!o.receivedAt;
   if(consumed)totals.goods+=o.goodsCost??0;
   totals.delivery+=o.logisticsCost??0;
   totals.other+=o.otherCost??0;
   if((consumed&&o.goodsCost==null)||((paid||o.tracking)&&o.logisticsCost==null))totals.missing++;
 }
 totals.net=totals.collected-totals.refunds-totals.goods-totals.delivery-totals.other-totals.expenses;
 return totals;
};