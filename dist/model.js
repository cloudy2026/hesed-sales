"use strict";

const invoiceStatuses={
  unknown:"미확인",issued:"발급 완료",waiting:"대기",quarter:"분기",ended:"계약 종료",review:"별도 확인"
};
const sectionLabels={vendor:"거래처",recurring:"공과금·정기 비용",advertising:"광고"};
const branchTypes={direct:"카츠헤세드 직영",franchise:"카츠헤세드 가맹",karis:"카리스"};
const marginModes={markup:"원가 가산율",margin:"판매가 기준 마진율",multiplier:"원가 배수",price:"출고단가 직접 입력"};
const stableNumber=value=>Number(value.toFixed(8));

function priceFor({cost,mode,rate,tax}) {
  let wholesale;
  if (mode==="markup") wholesale=cost*(1+rate/100);
  if (mode==="margin") wholesale=cost/(1-rate/100);
  if (mode==="multiplier") wholesale=cost*rate;
  if (mode==="price") wholesale=rate;
  const profit=stableNumber(wholesale-cost);
  const vat=stableNumber(wholesale*tax/100);
  return {wholesale:stableNumber(wholesale),profit,vat,total:stableNumber(wholesale+vat),
    margin:wholesale===0?null:stableNumber((wholesale-cost)/wholesale*100)};
}

function validateState(state,kind) {
  const invalid=()=>{throw Error("장부 형식이나 입력값을 확인해 주세요.");};
  const word=(value,max,required=false)=>{
    if (typeof value!=="string" || value.length>max || (required && !value.trim())) invalid();
  };
  const enumValue=(table,key)=>{if (!Object.hasOwn(table,key)) invalid();};
  const number=(value,min,max)=>{
    if (typeof value!=="number" || !Number.isFinite(value) || value<min || value>max) invalid();
  };
  const list=(items,max,check)=>{
    if (!Array.isArray(items) || items.length>max) invalid();
    const identifiers=new Set();
    for (const item of items) {
      if (!item || typeof item!=="object") invalid();
      word(item.id,100,true);
      if (identifiers.has(item.id)) invalid();
      identifiers.add(item.id);
      check(item);
    }
  };
  if (!state || state.kind!==kind) invalid();
  if (kind==="invoice") {
    list(state.periods,120,month=>{
      if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month.id)) invalid();
      list(month.branches,80,branch=>{
        word(branch.name,100,true);
        enumValue(branchTypes,branch.type);
        list(branch.rows,500,row=>{
          word(row.name,140,true);word(row.note,1000);
          enumValue(invoiceStatuses,row.status);enumValue(sectionLabels,row.section);
        });
      });
    });
  } else if (kind==="margin") {
    list(state.vendors,100,vendor=>{
      word(vendor.name,100,true);
      list(vendor.items,500,item=>{
        word(item.name,150,true);word(item.spec,140);word(item.quantity,100);word(item.note,1000);
        enumValue(marginModes,item.mode);
        number(item.cost,0,1e9);number(item.tax,0,100);
        number(item.rate,0,{markup:1e4,margin:99.999,multiplier:100,price:1e9}[item.mode]);
      });
    });
  } else invalid();
  return state;
}
