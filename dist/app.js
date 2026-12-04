"use strict";

const $=id=>document.getElementById(id);
const kind=document.body.dataset.kind;
const invoice=kind==="invoice";
const cloud=location.hostname.endsWith(".chatgpt.site");
const cacheKey="hesed-finance-"+kind;
const labels={invoice:"세금계산서",margin:"마진율"};
const money=new Intl.NumberFormat("ko-KR",{maximumFractionDigits:4});
const clock=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"short"});
const uid=()=>crypto.randomUUID();
const start=invoice?{kind,periods:[]}:{kind,vendors:[]};
let state,revision=0,periodId="",groupId="",dirty=false,saving=false,conflict=false,reordering=false,saveJob,formAction;
const selPeriod=()=>state?.periods.find(period=>period.id===periodId);
const groups=()=>invoice?selPeriod()?.branches??[]:state?.vendors??[];
const chosen=()=>groups().find(group=>group.id===groupId);
const rows=()=>chosen()?.[invoice?"rows":"items"]??[];

function el(tag,text="",className="") {
  const node=document.createElement(tag);
  if (text!=="") node.textContent=text;
  if (className) node.className=className;
  return node;
}

function button(label,action,className="tool compact") {
  const control=el("button",label,className);
  control.type="button";
  control.addEventListener("click",action);
  return control;
}

function signal(message,error=false) {
  const status=$("save-status");
  status.textContent=message;
  status.toggleAttribute("data-error",error);
}

function alertMessage(text="") {
  $("message").hidden=!text;
  $("message").textContent=text;
}

async function api(method="GET",body) {
  const response=await fetch("api/state",{method,cache:"no-store",
    ...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
  const result=await response.json().catch(()=>null);
  if (!response.ok) throw Object.assign(Error(result?.error||"데이터를 불러오지 못했습니다."),{status:response.status});
  return result;
}

function selectCurrent() {
  if (invoice && !selPeriod()) periodId=[...state.periods].sort((a,b)=>b.id.localeCompare(a.id))[0]?.id??"";
  if (!chosen()) groupId=groups()[0]?.id??"";
}

async function openState() {
  try {
    if (cloud) {
      const result=await api();
      state=validateState(result.state,kind);
      revision=result.revision;
    } else {
      const saved=localStorage.getItem(cacheKey);
      state=validateState(saved?JSON.parse(saved):structuredClone(start),kind);
    }
    dirty=conflict=false;
    $("reload").hidden=true;
    signal(cloud?"계정에 자동 저장":"이 브라우저에 자동 저장");
    alertMessage();
    selectCurrent();
    render();
  } catch(error) {
    alertMessage(error.message);
    signal("장부를 불러오지 못했습니다.",true);
    $("reload").hidden=false;
  }
}

function changed() {
  dirty=true;
  render();
  signal("저장 중…");
  clearTimeout(saveJob);
  saveJob=setTimeout(save,120);
}

async function save() {
  if (!dirty || saving || conflict) return;
  saving=true;
  try {
    while (dirty) {
      dirty=false;
      if (cloud) {
        const result=await api("PUT",{state,revision});
        revision=result.revision;
        signal("자동 저장 · "+clock.format(result.modifiedAt));
      } else {
        localStorage.setItem(cacheKey,JSON.stringify(state));
        signal("이 브라우저에 저장됨");
      }
    }
    alertMessage();
    $("reload").hidden=true;
  } catch(error) {
    dirty=true;
    conflict=error.status===409;
    signal("저장되지 않음",true);
    alertMessage(error.message);
    $("reload").hidden=false;
  } finally {saving=false;}
}

function selectList(values, selected) {
  const control=el("select");
  for (const [value,label] of values) control.add(new Option(label,value));
  control.value=selected;
  return control;
}

function input(name,value="",options={}) {
  const control=el("input");
  Object.assign(control,{name,...options});
  control.value=value??"";
  return control;
}

function area(name,value) {
  const control=el("textarea");
  Object.assign(control,{name,value,rows:3,maxLength:1000});
  return control;
}

function labeled(label,control) {
  const line=el("label",label);
  line.append(control);
  return line;
}

function dialogOpen(title,fields,action) {
  $("dialog-title").textContent=title;
  $("dialog-fields").replaceChildren(...fields);
  $("dialog-error").hidden=true;
  formAction=action;
  $("edit-dialog").showModal();
  $("dialog-fields").querySelector("input:not([type=checkbox]),select,textarea")?.focus();
}

$("edit-form").addEventListener("submit",event=>{
  event.preventDefault();
  try {
    formAction(new FormData(event.currentTarget));
    $("edit-dialog").close();
  } catch(error) {
    $("dialog-error").textContent=error.message;
    $("dialog-error").hidden=false;
  }
});
for(const id of ["close-dialog","cancel-dialog"]) $(id).addEventListener("click",()=>$("edit-dialog").close());

function displayMonth(value) {
  const [year,month]=value.split("-");
  return year+"년 "+Number(month)+"월";
}

function nextMonth() {
  const seoul=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit"}).format(new Date());
  if (!periodId) return seoul;
  const [year,month]=periodId.split("-").map(Number);
  return new Date(Date.UTC(year,month,1)).toISOString().slice(0,7);
}

function editMonth() {
  const original=selPeriod();
  const copy=input("copy","1",{type:"checkbox",checked:Boolean(original),disabled:!original});
  const label=labeled("선택한 달의 매장과 거래처를 복사",copy);
  label.className="checkbox";
  dialogOpen("새 월 만들기",[labeled("기준월",input("month",nextMonth(),{type:"month",min:"2000-01",max:"2099-12",required:true})),label,
    el("small","발급 상태는 미확인으로 시작하며, 분기와 계약 종료 표시는 이어집니다.")],data=>{
    const id=data.get("month");
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(id)) throw Error("기준월을 확인해 주세요.");
    if (state.periods.some(period=>period.id===id)) throw Error("이미 등록된 기준월입니다.");
    const branches=data.has("copy")?structuredClone(original.branches):[];
    for (const branch of branches) for (const row of branch.rows) {
      if (!["quarter","ended"].includes(row.status)) row.status="unknown";
    }
    state.periods.push({id,branches});
    periodId=id;
    selectCurrent();
    changed();
  });
}

function nameFrom(data) {
  const name=data.get("name").trim().replace(/\s+/g," ");
  if (!name) throw Error("이름을 입력해 주세요.");
  return name;
}

function deleteControl(label,action) {
  return button(label,()=>{if(confirm(label+"하시겠습니까? 저장된 항목이 함께 제거됩니다.")){
    action();$( "edit-dialog").close();selectCurrent();changed();
  }},"tool danger");
}

function editGroup(group) {
  if (invoice && !selPeriod()) {editMonth();return;}
  const noun=invoice?"매장":"업체";
  const fields=[labeled(noun+"명",input("name",group?.name,{required:true,maxLength:100}))];
  if (invoice) {
    const type=selectList(Object.entries(branchTypes),group?.type??"direct");
    type.name="type";
    fields.push(labeled("운영 구분",type));
  }
  if (group) fields.push(deleteControl(noun+" 삭제",()=>groups().splice(groups().indexOf(group),1)));
  dialogOpen(noun+(group?" 관리":" 추가"),fields,data=>{
    const raw=nameFrom(data);
    const name=invoice&&!raw.endsWith("점")?raw+"점":raw;
    if (name.length>100) throw Error("매장명을 100자 이내로 입력해 주세요.");
    if (groups().some(other=>other!==group && other.name===name)) throw Error("같은 이름이 이미 등록되어 있습니다.");
    const entry={name,...(invoice?{type:data.get("type")}:{})};
    if (group) Object.assign(group,entry);
    else {
      const created={id:uid(),...entry,[invoice?"rows":"items"]:[]};
      groupId=created.id;
      groups().push(created);
    }
    changed();
  });
}

function invoiceEditor(row) {
  const stage=selectList(Object.entries(invoiceStatuses),row?.status??"unknown");
  stage.name="status";
  const section=selectList(Object.entries(sectionLabels),row?.section??"vendor");
  section.name="section";
  return [labeled("상호명",input("name",row?.name,{required:true,maxLength:140})),labeled("구분",section),
    labeled("발급여부",stage),labeled("비고",area("note",row?.note??""))];
}

function marginEditor(row) {
  const method=selectList(Object.entries(marginModes),row?.mode??"margin");
  method.name="mode";
  const cost=input("cost",row?.cost??0,{type:"number",min:0,max:1e9,step:"any",required:true});
  const rate=input("rate",row?.rate??20,{type:"number",min:0,step:"any",required:true});
  const tax=input("tax",row?.tax??10,{type:"number",min:0,max:100,step:"any",required:true});
  const summary=el("p","","preview-calculation");
  summary.setAttribute("aria-live","polite");
  function calculate() {
    rate.max={markup:1e4,margin:99.999,multiplier:100,price:1e9}[method.value];
    const result=priceFor({cost:Number(cost.value),mode:method.value,rate:Number(rate.value),tax:Number(tax.value)});
    summary.textContent=Number.isFinite(result.total)&&Number(rate.value)<=Number(rate.max)
      ?"출고단가 "+money.format(result.wholesale)+"원 · VAT "+money.format(result.vat)+"원 · 출고가 "+money.format(result.total)+"원"
      :"계산 값을 확인해 주세요.";
  }
  for (const control of [cost,rate,tax,method]) control.addEventListener("input",calculate);
  method.addEventListener("change",calculate);
  calculate();
  const fields=[labeled("품명",input("name",row?.name,{required:true,maxLength:150})),
    labeled("규격",input("spec",row?.spec,{maxLength:140})),labeled("수량 표기",input("quantity",row?.quantity,{maxLength:100})),
    labeled("입고단가 (원)",cost),labeled("계산 기준",method),labeled("기준값 (%·배·원)",rate),
    labeled("VAT (%)",tax),labeled("비고",area("note",row?.note??"")),summary];
  if (row?.note.includes("면세") && row.tax>0) fields.push(el("small","원본 수식은 VAT를 계산하며 비고에는 면세라고 적혀 있습니다. 적용 세율을 확인해 주세요."));
  return fields;
}

function editRow(row) {
  const fields=invoice?invoiceEditor(row):marginEditor(row);
  if (row) fields.push(deleteControl("품목 삭제",()=>rows().splice(rows().indexOf(row),1)));
  const title=invoice?"거래처":"품목";
  dialogOpen(title+(row?" 수정":" 추가"),fields,data=>{
    const values=invoice?{name:nameFrom(data),status:data.get("status"),section:data.get("section"),note:data.get("note").trim()}:
      {name:nameFrom(data),spec:data.get("spec").trim(),quantity:data.get("quantity").trim(),cost:Number(data.get("cost")),
        mode:data.get("mode"),rate:Number(data.get("rate")),tax:Number(data.get("tax")),note:data.get("note").trim()};
    if (row) Object.assign(row,values);
    else rows().push({id:uid(),...values});
    changed();
  });
}

function renderGroups() {
  const visible=groups();
  const items=[];
  if (invoice) {
    $("period").replaceChildren(...[...state.periods].sort((a,b)=>b.id.localeCompare(a.id)).map(period=>new Option(displayMonth(period.id),period.id)));
    $("period").value=periodId;
    for (const [type,label] of Object.entries(branchTypes)) {
      const matches=visible.filter(item=>item.type===type);
      if (matches.length) items.push(el("h3",label),...matches.map(groupButton));
    }
  } else items.push(...visible.map(groupButton));
  $("groups").replaceChildren(...(items.length?items:[el("small",invoice?"등록한 매장이 없습니다.":"등록한 업체가 없습니다.")]));
}

function groupButton(group) {
  const control=button("",()=>{
    groupId=group.id;
    $("query").value="";
    $("status-filter").value="";
    render();
    [...$("groups").querySelectorAll("button")].find(item=>item.dataset.group===group.id)?.focus();
  },"");
  control.dataset.group=group.id;
  control.append(el("span",group.name),el("small",group[invoice?"rows":"items"].length+"건"));
  if (group.id===groupId) control.setAttribute("aria-current","true");
  return control;
}

function metric(label,value) {
  const card=el("div","","metric");
  card.append(el("span",label),el("strong",value));
  return card;
}

function rowMetric() {
  const all=rows();
  if (invoice) {
    const count=status=>all.filter(row=>row.status===status).length;
    return [["전체",all.length+"건"],["발급 완료",count("issued")+"건"],
      ["확인 필요",all.filter(row=>["waiting","unknown","review"].includes(row.status)).length+"건"]];
  }
  const known=all.map(priceFor).map(price=>price.margin).filter(value=>value!==null);
  const average=known.length?money.format(known.reduce((sum,value)=>sum+value,0)/known.length)+"%":"—";
  return [["품목",all.length+"개"],["평균 마진율",average],["VAT 0% 품목",all.filter(row=>row.tax===0).length+"개"]];
}

function shownRows() {
  const term=$("query").value.trim().toLowerCase();
  return rows().filter(row=>(!invoice||!$("status-filter").value||row.status===$("status-filter").value) &&
    [row.name,row.spec,row.note].some(value=>value?.toLowerCase().includes(term)));
}

function cell(row,tag,text,className="") {
  const element=el(tag,text,className);
  row.append(element);
  return element;
}

function changeStatus(item,control) {
  item.status=control.value;
  changed();
  document.getElementById("status-"+item.id)?.focus({preventScroll:true});
}

function invoiceRow(row,item,index) {
  cell(row,"td",index+1,"center");
  cell(row,"th").append(button(item.name,()=>editRow(item),"row-name"));
  const stage=selectList(Object.entries(invoiceStatuses),item.status);
  stage.id="status-"+item.id;
  stage.className="stage";
  stage.dataset.status=item.status;
  stage.setAttribute("aria-label",item.name+" 발급여부");
  stage.addEventListener("change",()=>changeStatus(item,stage));
  cell(row,"td","","center").append(stage);
  cell(row,"td",item.note,"notes");
}

function rateLabel(item) {
  const formatted=money.format(item.rate);
  if (item.mode==="multiplier") return formatted+"배";
  if (item.mode==="price") return "지정 "+formatted+"원";
  return (item.mode==="margin"?"마진 ":"가산 ")+formatted+"%";
}

function marginRow(row,item) {
  const price=priceFor(item);
  cell(row,"th").append(button(item.name,()=>editRow(item),"row-name"));
  cell(row,"td",item.spec||"—");
  cell(row,"td",item.quantity||"—");
  cell(row,"td",money.format(item.cost),"num");
  cell(row,"td",rateLabel(item),"num");
  cell(row,"td",money.format(price.profit),"num"+(price.profit<0?" negative":""));
  cell(row,"td",price.margin===null?"—":money.format(price.margin)+"%","num");
  cell(row,"td",money.format(price.wholesale),"num");
  const vat=cell(row,"td",money.format(price.vat),"num");
  vat.title="VAT "+money.format(item.tax)+"%";
  cell(row,"td",money.format(price.total),"num emphasis");
  cell(row,"td",item.note,"notes");
}

const invoiceHeaders=["번호","상호명","발급여부","비고"];
const marginHeaders=["품명","규격","수량","입고단가","계산 기준","이익액","마진율","출고단가","VAT","출고가","비고"];

function drawTable() {
  const visible=shownRows();
  $("export-csv").disabled=!visible.length;
  $("print").disabled=!visible.length;
  const table=el("table","",invoice?"invoice-table":"margin-table");
  table.setAttribute("aria-label",invoice?"세금계산서 목록":"업체 품목 마진율");
  const headings=invoice?invoiceHeaders:marginHeaders;
  const header=table.createTHead().insertRow();
  headings.forEach((text,i)=>cell(header,"th",text,invoice?[0,2].includes(i)?"center":"":i>=3&&i<=9?"num":""));
  if (reordering) cell(header,"th","순서","print-hidden center");
  const body=table.createTBody();
  if (!visible.length) {
    const empty=cell(body.insertRow(),"td",chosen()?"표시할 항목이 없습니다.":"목록에서 "+(invoice?"매장을":"업체를")+" 추가하거나 선택하세요.","empty");
    empty.colSpan=headings.length+Number(reordering);
  }
  const sections=invoice?Object.entries(sectionLabels):[["items",""]];
  for (const [section,label] of sections) {
    const list=invoice?visible.filter(row=>row.section===section):visible;
    if (!list.length) continue;
    if (label) {
      const line=body.insertRow();
      line.className="group-heading";
      const group=cell(line,"th",label);
      group.colSpan=headings.length+Number(reordering);
      group.append(el("small",list.length+"건"));
    }
    list.forEach((item,index)=>{
      const row=body.insertRow();
      if (invoice) invoiceRow(row,item,index);else marginRow(row,item);
      if (reordering) {
        const sort=cell(row,"td","","print-hidden center");
        for (const [offset,label] of [[-1,"위"],[1,"아래"]]) {
          const next=list[index+offset];
          const control=button(label,()=>{
            const list=rows();
            const from=list.indexOf(item),to=list.indexOf(next);
            [list[from],list[to]]=[list[to],list[from]];
            changed();
            document.getElementById("order-"+item.id+offset)?.focus({preventScroll:true});
          });
          control.id="order-"+item.id+offset;
          control.setAttribute("aria-label",item.name+" "+label+"로 이동");
          control.disabled=!next;
          sort.append(control);
        }
      }
    });
  }
  $("table").replaceChildren(table);
}

function render() {
  const group=chosen();
  renderGroups();
  $("group-title").textContent=group?.name??(invoice?"매장 선택":"업체 선택");
  $("group-detail").textContent=invoice?[periodId&&displayMonth(periodId),group&&branchTypes[group.type]].filter(Boolean).join(" · "):"원 단위 · 출고가는 VAT 포함";
  $("metrics").replaceChildren(...rowMetric().map(([title,value])=>metric(title,value)));
  $("add-item").disabled=$("edit-group").disabled=!group;
  $("backup").disabled=$("restore").disabled=false;
  $("sort-items").hidden=rows().length<2;
  $("sort-items").textContent=reordering?"순서 변경 완료":"순서 변경";
  $("sort-items").setAttribute("aria-pressed",String(reordering));
  drawTable();
}

function fileDownload(name,text,type) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=el("a");
  link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function csvCell(value) {
  const safe=typeof value==="string" && /^[\s]*[=+@-]/.test(value)?"'"+value:String(value??"");
  return '"'+safe.replaceAll('"','""')+'"';
}

function exportCsv() {
  const headers=invoice?["월","매장","구분","상호명","발급여부","비고"]:["업체",...marginHeaders];
  const data=shownRows().map(item=>{
    if (invoice) return [periodId,chosen().name,sectionLabels[item.section],item.name,invoiceStatuses[item.status],item.note];
    const price=priceFor(item);
    return [chosen().name,item.name,item.spec,item.quantity,item.cost,rateLabel(item),price.profit,price.margin,
      price.wholesale,price.vat,price.total,item.note];
  });
  fileDownload(labels[kind]+"_"+chosen().name+".csv","\ufeff"+[headers,...data].map(row=>row.map(csvCell).join(",")).join("\r\n"),"text/csv;charset=utf-8");
}

const themeKey=cacheKey+"-theme";
function theme(black) {
  document.documentElement.dataset.theme=black?"black":"light";
  $("theme").textContent=black?"라이트 모드":"블랙 모드";
  $("theme").setAttribute("aria-pressed",String(black));
  try {localStorage.setItem(themeKey,black?"black":"light");} catch {}
}
try {theme(localStorage.getItem(themeKey)==="black");} catch {theme(false);}
$("theme").onclick=()=>theme(document.documentElement.dataset.theme!=="black");
$("list-label").textContent=invoice?"매장 목록":"업체 목록";
$("page-description").textContent=invoice?"월별로 매장의 발급 상태와 비고를 확인하세요.":"업체별 원가, 출고단가와 부가세를 계산합니다.";
$("footnote").textContent=invoice?"엑셀의 0 표기는 발급 완료로, 빈칸은 미확인으로 가져왔습니다. 발급 상태는 직접 확인해 수정할 수 있습니다.":
  "마진율은 (출고단가 − 입고단가) ÷ 출고단가입니다. 원본의 VAT 수식을 적용했으며, 면세가 필요한 품목은 VAT를 0%로 수정할 수 있습니다.";
$("period-controls").hidden=$("status-control").hidden=!invoice;
$("status-filter").replaceChildren(new Option("전체 상태",""),...Object.entries(invoiceStatuses).map(([value,label])=>new Option(label,value)));
$("status-filter").onchange=drawTable;
$("query").placeholder=invoice?"상호명 또는 비고 검색":"품명·규격·비고 검색";
$("query").addEventListener("input",event=>{if (!event.isComposing && state) drawTable();});
$("query").addEventListener("compositionend",()=>{if(state) drawTable();});
const sortButton=button("순서 변경",()=>{reordering=!reordering;render();},"tool");
sortButton.id="sort-items";
sortButton.hidden=true;
$("export-csv").before(sortButton);
$("period").onchange=event=>{periodId=event.target.value;selectCurrent();render();};
$("add-group").onclick=()=>{if(state) editGroup();};
$("edit-group").onclick=()=>editGroup(chosen());
$("add-period").onclick=()=>{if(state) editMonth();};
$("add-item").onclick=()=>editRow();
$("export-csv").onclick=exportCsv;
$("print").onclick=()=>window.print();
$("backup").onclick=()=>fileDownload(labels[kind]+"_백업.json",JSON.stringify(state,null,2),"application/json");
$("restore").onclick=()=>$("backup-file").click();
$("backup-file").onchange=async event=>{
  const file=event.target.files[0];
  event.target.value="";
  if (!file) return;
  try {
    if (file.size>1_200_000) throw Error("백업 파일 크기가 한도를 넘었습니다.");
    const next=validateState(JSON.parse(await file.text()),kind);
    if (!confirm("선택한 백업으로 현재 장부를 교체할까요?")) return;
    state=next;selectCurrent();changed();
  } catch(error) {alertMessage(error.message);}
};
$("reload").onclick=()=>{if (!saving && (!dirty || conflict && confirm("저장되지 않은 변경이 있습니다. 최신 장부를 불러올까요?"))) openState();else if(!conflict) save();};
window.addEventListener("beforeunload",event=>{if(dirty||saving){event.preventDefault();event.returnValue="";}});
openState();
