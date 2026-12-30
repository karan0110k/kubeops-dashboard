import {createState, active, update, snapshot, step, series} from "./model.js";

import {$,icon,esc} from "./ui.js";
const pages = {Overview:"grid", Workloads:"box", Nodes:"nodes", Approvals:"shield", Activity:"pulse"};
const colors = {Healthy:"#46dbaf",Degraded:"#ffaf62",Pending:"#939cfb",Restarting:"#56c8ff",Completed:"#46dbaf",Running:"#56c8ff",Rejected:"#fa8093"};
const badge = status => `<span class="badge" style="--tone:${colors[status]}"><i></i>${status}</span>`;
const time = ms => new Date(ms).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
const stamp = ms => new Date(ms).toLocaleString("en-GB",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
const options = (items,selected) => items.map(x=>`<option ${x===selected?"selected":""}>${x}</option>`).join("");
const minutes = () => Math.floor(Date.now()/60000);
let clusters, cluster, state, rows, page="Overview", period=60, query="", namespace="All namespaces", statusFilter="All statuses", now=minutes(), toastTimer;
const session = {};
const storageKey = () => "kubeops-v1-"+cluster.id;
function persist(){
  session[cluster.id]=state;
  try {localStorage.setItem(storageKey(),JSON.stringify(state))} catch {}
}
function useCluster(id){
  cluster=clusters.find(c=>c.id===id);
  let stored;
  try {stored=JSON.parse(localStorage.getItem(storageKey()))} catch {}
  state=session[id] || stored || createState(cluster, Date.now());
  step(cluster,state,Date.now());
  persist();
  clearFilters();
  render();
}
function clearFilters(){ query=""; namespace="All namespaces"; statusFilter="All statuses" }
function notice(text){
  $("toast").textContent=text; $("toast").className="show";
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$("toast").className="",3400);
}
function navigation(){
  const waiting=state.requests.filter(r=>r.status==="Pending").length;
  const nav = name=>`<button data-page="${name}" ${page===name?'aria-current="page"':""}>${icon(pages[name])}${name}${name==="Approvals"&&waiting?'<b>'+waiting+'</b>':""}</button>`;
  $("sidebar").innerHTML=`<div class="brand"><span>${icon("layers",24)}</span>KubeOps</div>
  <label class="muted">Cluster</label><div class="cluster">${icon("box")}<select aria-label="Cluster" id="cluster">${options(clusters.map(c=>c.id),cluster.id)}</select>${icon("down",15)}</div>
  <nav><label class="muted">Monitor</label>${nav("Overview")}${nav("Workloads")}${nav("Nodes")}
  <label class="muted">Operations</label>${nav("Approvals")}${nav("Activity")}</nav>
  <div class="bottom"><button data-act="help">${icon("info")}Demo guide</button><a href="https://github.com/karan0110k/kubeops-dashboard" target="_blank" rel="noopener">Source code ${icon("link",16)}</a>
  <div class="avatar"><strong>KK</strong><div>Karan Kalra<small>Platform engineer</small></div></div></div>`;
  $("bar").innerHTML=`<button id="menu" aria-label="Toggle menu" data-act="menu">${icon("menu")}</button>
  <div class="crumb">Clusters ${icon("arrow",14)} <strong>${cluster.id}</strong></div>
  <div class="right"><button class="demo" data-act="help"><i></i>Mock demo</button>
  <button data-act="reset" aria-label="Reset demo" title="Reset demo">${icon("refresh",16)}<span>Reset demo</span></button></div>`;
}
function stats(){
  const k=clusters.indexOf(cluster);
  const ready=rows.reduce((s,w)=>s+w.ready,0), total=rows.reduce((s,w)=>s+w.replicas,0);
  const healthy=rows.filter(x=>x.status==="Healthy").length;
  const cpu=series(k+1,61,now,period/60,42-k*6,10), mem=series(k+8,61,now,period/60,63-k*7,6);
  const card=(name,type,value,sub,points,c)=>{if(!points)points=Array.from({length:type==="nodes"?cluster.nodes:rows.length},(_,i)=>type==="nodes"?76:Math.round(rows[i].ready/rows[i].replicas*80));return `<article class="metric" style="--tone:${c}">
    <div class="metricName">${icon(type,17)}${name}</div>
    <div class="value">${value}</div><small>${sub}</small>
    ${type==="nodes"||type==="box"? '<div class="blocks">'+points.map(n=>'<span style="height:'+n+'%;opacity:'+(n<80&&type==="box"?0.45:1)+'"></span>').join("")+'</div>':`<svg class="spark" viewBox="0 0 100 48" aria-hidden="true"><defs><linearGradient id="s${type}" x2="0" y2="1"><stop stop-color="${c}" stop-opacity=".26"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 47 ${points.map((n,i)=>'L'+i*100/(points.length-1)+' '+(44-n*0.44)).join(" ")} V48Z" fill="url(#s${type})"/>
    <polyline points="${points.map((n,i)=>i*100/(points.length-1)+','+(44-n*0.44)).join(" ")}" stroke="${c}" fill="none" stroke-width="2" stroke-linejoin="round"/></svg>`}</article>`};
  const group=`<div class="metrics">
    ${card("CPU usage","cpu",cpu.at(-1)+"%","Of capacity",cpu.slice(-24),"#9486ff")}
    ${card("Memory","mem",mem.at(-1)+"%","Of capacity",mem.slice(-24),"#4dd6ee")}
    ${card("Ready pods","box",ready+"<em> / "+total+"</em>",(total-ready)+" unavailable",null,"#46dbaf")}
    ${card("Worker nodes","nodes",cluster.nodes,"All ready",null,"#6fa8ff")}</div>`;
  return group+charts(cpu,mem,healthy);
}
function charts(cpu,mem,healthy){
  const xs=i=>i*10, ys=n=>200-n*2;
  const line=(values,tone,id)=>{
    const d=values.map((n,i)=>(i?"L":"M")+xs(i)+" "+ys(n)).join(" ");
    return `<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${tone}" stop-opacity=".25"/><stop offset="1" stop-color="${tone}" stop-opacity="0"/></linearGradient></defs><path d="${d} L600 200H0Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${tone}" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  };
  let end=0;
  const legend=["Healthy","Degraded","Pending","Restarting"].map(status=>{
    const count=rows.filter(w=>w.status===status).length;
    if(!count&&status==="Restarting")return null;
    const start=end;
    end+=count/rows.length*100;
    return {status,count,arc:count?colors[status]+" "+start+"% "+(end-.65)+"%, var(--panel) "+(end-.65)+"% "+end+"%":""};
  }).filter(Boolean);
  return `<div class="charts">
  <article class="usage"><div class="head"><h2>Resource usage</h2><select aria-label="Time range" id="period">${[1,6,24].map(n=>'<option value="'+n*60+'" '+(period===n*60?'selected':'')+'>Last '+n+(n===1?' hour':' hours')+'</option>').join("")}</select></div>
    <div class="legend"><i></i> CPU <i></i> Memory</div>
    <div id="plot" tabindex="0" aria-label="CPU and memory over time. Use arrow keys to inspect values." data-cpu="${cpu}" data-mem="${mem}">
    ${[0,25,50,75,100].map(n=>'<div class="axis" style="top:'+(100-n)+'%"><span>'+n+'%</span></div>').join("")}
    <svg viewBox="0 0 600 200" preserveAspectRatio="none">${line(mem,"#4dd6ee","memory")}${line(cpu,"#9486ff","cpu")}</svg>
    <div class="times">${[0,1,2,3,4].map(n=>'<span>'+time((now-period+n*period/4)*60000)+'</span>').join("")}</div><output hidden></output></div>
  </article>
  <article class="health"><div class="head"><h2>Workload health</h2><button class="link" data-page="Workloads">View all ${icon("arrow",14)}</button></div>
  <div class="donut" style="background:conic-gradient(${legend.map(l=>l.arc).filter(Boolean).join(',')})"><div><b>${Math.round(healthy/rows.length*100)}%</b><small>Healthy</small></div></div>
  <div class="keys">${legend.map(l=>`<button data-filter="${l.status}" style="--tone:${colors[l.status]}"><i></i>${l.status}<b>${l.count}</b></button>`).join("")}</div>
  </article></div>`;
}

function workloadTable(){
  return `<article class="tableCard"><div class="head filters"><h2>Workloads <span id="count"></span></h2>
    <label class="search">${icon("search",16)}<input id="query" type="search" aria-label="Search workloads" placeholder="Search workloads" value="${esc(query)}"></label>
    <select aria-label="Namespace" id="namespace">${options(["All namespaces",...new Set(rows.map(w=>w.ns))],namespace)}</select>
    <select aria-label="Status" id="status">${options(["All statuses","Healthy","Degraded","Pending","Restarting"],statusFilter)}</select></div>
    <div class="scroll"><table><thead><tr><th>Workload</th><th>Namespace</th><th>Status</th><th>Ready</th><th>CPU</th><th>Memory</th><th aria-label="Details"></th></tr></thead><tbody id="workloads"></tbody></table></div></article>`;
}

function list(){
  const selected=rows.filter(w=>(namespace==="All namespaces"||namespace===w.ns)&&(statusFilter==="All statuses"||statusFilter===w.status)&&w.name.includes(query.toLowerCase().trim()));
  $("count").textContent=selected.length;
  $("workloads").innerHTML=selected.map(w=>`<tr data-detail="${w.name}"><td><button data-detail="${w.name}">${icon("box",16)}${w.name}</button></td><td>${w.ns}</td><td>${badge(w.status)}</td><td>${w.ready}/${w.replicas}</td><td>${w.cpu}m</td><td>${w.mem} MiB</td><td>${icon("arrow",15)}</td></tr>`).join("")||'<tr><td colspan="7" class="empty">No matching workloads. <button data-act="clear">Clear filters</button></td></tr>';
}
function operations(){
  if(page==="Nodes")return `<article class="tableCard"><div class="scroll"><table><thead><tr><th>Node</th><th>Status</th><th>Zone</th><th>CPU</th><th>Memory</th><th>Version</th></tr></thead><tbody>${Array.from({length:cluster.nodes},(_,i)=>`<tr><td>aks-pool-${i+1}</td><td>${badge("Healthy")}</td><td>${cluster.region} · ${i%3+1}</td><td>${series(i,1,now,1,42,12)}%</td><td>${series(i+4,1,now,1,62,9)}%</td><td>v${cluster.version}</td></tr>`).join("")}</tbody></table></div></article>`;
  if(page==="Activity")return '<article>'+state.events.map(e=>`<div class="event">${icon("clock")}<div><strong>${e.name}</strong><small>${e.text}</small></div><small>${stamp(e.time)}</small></div>`).join("")+'</article>';
  return `<p>Act as the reviewer in this simulation. Decisions affect only this browser.</p>`+state.requests.map(r=>`<article class="request"><div class="head"><h2>${r.name}</h2>${badge(r.status)}</div><p>${esc(r.reason)}</p><small>Requested ${stamp(r.time)}</small>
  ${r.status==="Pending"?`<div class="actions"><button data-action="reject" data-name="${r.name}">Reject</button><button class="primary" data-action="approve" data-name="${r.name}">Approve restart</button></div>`:""}
  ${r.status==="Running"?`<p>${r.done||0} of ${rows.find(w=>w.name===r.name).replicas} pods replaced</p><progress value="${r.done||0}" max="${rows.find(w=>w.name===r.name).replicas}"></progress>`:""}</article>`).join("");
}
function render(){
  rows=snapshot(cluster,state);
  document.title="KubeOps • "+page;
  navigation();
  $("main").innerHTML=`<div class="title"><div><h1>${page==="Overview"?"Cluster overview":page}</h1><div class="metadata">${cluster.region} <span>·</span> Kubernetes v${cluster.version}</div></div>
    <button class="primary" data-act="new">${icon("plus",17)}Request restart</button></div>`+
    (page==="Overview"?stats():"")+(["Overview","Workloads"].includes(page)?workloadTable():operations())+
    '<footer>Simulated data · No connection to a live cluster</footer>';
  if($("workloads"))list();
}
function show(title,html){
  $("modal").innerHTML=`<div class="head"><h2 id="dialogTitle">${title}</h2><button aria-label="Close" data-act="close">${icon("close")}</button></div>${html}`;
  if(!$("modal").open)$("modal").showModal();
}
function details(name){
  const w=rows.find(item=>item.name===name);
  const request=active(state,name);
  const recent=state.events.filter(e=>e.name===name).slice(0,4);
  show(name,`<p>${w.ns} · ${cluster.id}</p>${badge(w.status)}
  <div class="facts"><div><small>Ready pods</small>${w.ready}/${w.replicas}</div><div><small>Image tag</small>v${w.version}</div><div><small>CPU</small>${w.cpu}m</div><div><small>Memory</small>${w.mem} MiB</div></div>
  <h3>Simulated logs</h3><pre>${time(Date.now()-120000)} INFO  Container initialized
${time(Date.now()-90000)} INFO  Configuration loaded
${time(Date.now())} ${({Healthy:"INFO  Ready to serve",Degraded:"WARN  Readiness probe timeout",Pending:"WARN  Waiting for capacity",Restarting:"INFO  Rolling restart in progress"})[w.status]}</pre>
  <h3>Recent activity</h3>${recent.map(e=>'<p>'+stamp(e.time)+' · '+e.text+'</p>').join("")||'<p>No recent changes</p>'}
  <div class="actions">${request?'<button data-page="Approvals">View restart</button>':'<button class="primary" data-new="'+name+'">Request restart</button>'}</div>`);
}
function form(name){
  const available=rows.filter(w=>!active(state,w.name)).map(w=>w.name);
  if(!available.length){show("No workloads available","<p>All workloads have active requests.</p>");return}
  show("Request a rolling restart",`<p>${cluster.id} · Simulated operation</p>
  <form><label>Workload<select name="workload">${options(available,name)}</select></label>
  <label>Reason<input name="reason" placeholder="e.g. Refresh configuration" maxlength="120" required pattern=".*\\S.*"></label>
  <p>After approval, the simulator replaces one pod at a time. No cluster will be contacted.</p>
  <div class="actions"><button type="button" data-act="close">Cancel</button><button class="primary">Submit request</button></div></form>`);
}

function navigate(target){
  $("modal").close();
  page=target;
  document.body.classList.remove("open");
  render();
  window.scrollTo(0,0);
}
function operation(name,action,reason){
  try {update(cluster,state,name,action,Date.now(),reason)}
  catch(error){notice(error.message);return}
  persist();
  navigate("Approvals");
  notice(state.events[0].text);
}
document.addEventListener("submit",e=>{
  e.preventDefault();
  const data=new FormData(e.target);
  operation(data.get("workload"),"request",data.get("reason"));
});
document.addEventListener("change",e=>{
  const {id,value}=e.target;
  if(id==="cluster"){useCluster(value);document.body.classList.remove("open");window.scrollTo(0,0)}
  if(id==="period"){period=Number(value);render()}
  if(id==="namespace"){namespace=value;list()}
  if(id==="status"){statusFilter=value;list()}
});
document.addEventListener("input",e=>{
  if(e.target.id==="query"){query=e.target.value;list()}
});
document.addEventListener("click",e=>{
  const target=e.target.closest("button,[data-detail]");
  if(!target)return;
  const d=target.dataset;
  if(d.page){clearFilters();navigate(d.page)}
  if(d.filter){clearFilters();statusFilter=d.filter;navigate("Workloads")}
  if(d.detail)details(d.detail);
  if(d.new)form(d.new);
  if(d.action)operation(d.name,d.action);
  switch(d.act){
    case "clear":clearFilters();render();break;
    case "menu":document.body.classList.toggle("open");break;
    case "close":$("modal").close();break;
    case "new":form();break;
    case "help":show("Explore KubeOps",`<p>All three clusters are fictional. No credentials or live resources are used.</p><h3>Try a rolling restart</h3><p>Select a workload, request a restart and enter a reason. Open Approvals to act as reviewer. Watch the pods roll over, then open Activity to see the timeline.</p><p>Each demo cluster keeps its own history in this browser. Reset demo restores the selected cluster. Don’t enter private information.</p><button class="primary" data-page="Workloads">Browse workloads</button>`);break;
    case "reset":show("Reset "+cluster.id+"?",'<p>Restore the sample workloads and clear the simulated history for this cluster in this browser.</p><div class="actions"><button data-act="close">Cancel</button><button class="primary" data-act="restore">Reset cluster</button></div>');break;
    case "restore":state=createState(cluster,Date.now());persist();clearFilters();navigate("Overview");notice("Demo reset");break;
  }
});
let chartIndex=60;
function inspectChart(plot,index){
  chartIndex=Math.min(60,Math.max(0,index));
  const out=plot.querySelector("output");
  out.hidden=false;
  out.style.left=Math.min(74,chartIndex/60*76)+"%";
  out.textContent=time((now-period+chartIndex*period/60)*60000)+" · CPU "+plot.dataset.cpu.split(",")[chartIndex]+"% · Memory "+plot.dataset.mem.split(",")[chartIndex]+"%";
}
document.addEventListener("pointermove",e=>{
  const plot=$("plot");
  if(!plot)return;
  if(e.target.closest("#plot")){
    const rect=plot.getBoundingClientRect();
    inspectChart(plot,Math.round((e.clientX-rect.left)/rect.width*60));
  }else plot.querySelector("output").hidden=true;
});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape")document.body.classList.remove("open");
  if(e.target.id==="plot"&&["ArrowLeft","ArrowRight"].includes(e.key)){
    e.preventDefault();inspectChart(e.target,chartIndex+(e.key==="ArrowRight"?1:-1));
  }
});

async function start(){
  const response=await fetch("./clusters.json");
  if(!response.ok)throw Error("No data");
  clusters=await response.json();
  useCluster(clusters[0].id);
  setInterval(()=>{
    const advanced=step(cluster,state,Date.now());
    if(advanced)persist();
    const refresh=minutes()!==now;
    now=minutes();
    if(advanced||refresh){
      rows=snapshot(cluster,state);
      if($("workloads"))list();
      if(page==="Approvals"||page==="Activity"||page==="Nodes")$("main").querySelectorAll("article").length&&render();
      if(page==="Overview"&&!["INPUT","SELECT"].includes(document.activeElement.tagName))render();
    }
  },1000);
}
start().catch(error=>{
  console.error(error);
  $("main").innerHTML="<h1>Demo unavailable</h1><p>Serve this folder over HTTP and check that clusters.json is available.</p>";
});

