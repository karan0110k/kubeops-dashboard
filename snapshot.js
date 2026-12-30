import {$, icon, esc} from "./ui.js";

const repo = "https://github.com/karan0110k/kubeops-dashboard";
const pages = {Overview:"grid", Deployments:"layers", Pods:"box", Events:"pulse", Capture:"clock"};
const stamp = s => new Date(s).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"medium",timeZone:"UTC"})+" UTC";
const tone = (text,good=true) => `<span class="badge" style="--tone:${good?"#46dbaf":"#ffb26c"}"><i></i>${esc(text)}</span>`;
let data, last, page = "Overview", mode = "cpu", selected = "";

function table(title, headers, rows){
  return `<article class="tableCard"><div class="head filters"><h2>${title} <span id="count">${rows.length}</span></h2>
    ${selected?'<button data-clear class="link">Show all pods</button>':""}</div><div class="scroll"><table><thead><tr>
    ${headers.map(h=>"<th>"+h+"</th>").join("")}</tr></thead><tbody>
    ${rows.map(r=>"<tr>"+r.map(c=>"<td>"+c+"</td>").join("")+"</tr>").join("")}</tbody></table></div></article>`;
}
function deployments(){
  return table("Deployments",["Workload","Image","Status","Ready","Updated",""],last.deployments.map(d=>[
    `<button data-app="${esc(d.name)}">${icon("box",16)} ${esc(d.name)}</button>`,esc(d.image),
    d.ready===d.desired?tone("Ready"):tone("Progressing",false),d.ready+" / "+d.desired,d.updated,
    `<button data-app="${esc(d.name)}" class="link">Pods ${icon("arrow",14)}</button>`
  ]));
}
function pods(){
  return table(selected?esc(selected)+" pods":"Pods",["Pod","Phase","Readiness","Restarts","Created"],
    data.pods.filter(p=>!selected||p.app===selected).map(p=>[esc(p.name),esc(p.phase),p.ready?tone("Ready"):tone("Waiting",false),p.restarts,stamp(p.created)]));
}
function events(){
  return table("Recent events",["Reason","Object","Kind","Recorded"],data.events.map(e=>[
    tone(e.reason,e.type==="Normal"),esc(e.object),esc(e.kind),stamp(e.time)]));
}
const workload = s=>s.deployments.find(d=>d.name==="storefront");
const metrics = {cpu:["Node CPU","m"],memory:["Working set"," MiB"],ready:["Storefront replicas",""]};
const points = key=>data.samples.map(s=>key==="ready"?workload(s).ready:key==="desired"?workload(s).desired:s[key]);
function path(key,max,min=0){
  return points(key).map((v,i)=>`${i?"L":"M"}${600*data.samples[i].seconds/last.seconds} ${200-198*(v-min)/(max-min)}`).join(" ");
}
function metric(name,type,value,sub,color,key){
  const values=key?points(key):[];
  const spark=key?`<svg class="spark" aria-hidden="true" viewBox="0 0 600 200" preserveAspectRatio="none"><path d="${path(key,Math.max(...values)+0.1,Math.min(...values)-0.1)}" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/></svg>`:"";
  return `<article class="metric" style="--tone:${color}"><div class="metricName">${icon(type,17)}${name}</div><div class="value">${value}</div><small>${sub}</small>${spark}</article>`;
}
function chart(){
  const [name,unit]=metrics[mode],values=points(mode);
  const color=mode==="memory"?"#4dd6ee":"#a394ff";
  const top=mode==="ready"?Math.max(...points("desired"),...values):Math.ceil(Math.max(...values)*1.08/4)*4||4;
  const bottom=mode==="memory"?Math.floor(Math.min(...values)*0.95/4)*4:0;
  const d=path(mode,top,bottom);
  return `<article class="usage"><div class="head"><h2>Scale test</h2><select aria-label="Chart metric" id="metric">
    ${Object.entries(metrics).map(([k,v])=>`<option value="${k}" ${mode===k?"selected":""}>${v[0]}</option>`).join("")}</select></div>
    <div class="legend"><i style="background:${color}"></i>${mode==="ready"?"Ready <i></i> Desired":name+" ("+unit.trim()+")"} · ${values.length} samples</div>
    <div id="plot" tabindex="0" aria-label="Scale test readings. Use left and right arrows to inspect samples.">
    ${[0,1,2,3,4].map(n=>'<div class="axis" style="top:'+25*n+'%"><span>'+(top-n*(top-bottom)/4)+'</span></div>').join("")}
    <svg viewBox="0 0 600 200" preserveAspectRatio="none"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".36"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path fill="url(#fill)" d="${d} L600 200H0Z"/><path stroke="${color}" stroke-width="2.6" vector-effect="non-scaling-stroke" fill="none" d="${d}"/>
    ${mode==="ready"?`<path stroke="#4dd6ee" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" fill="none" d="${path("desired",top)}"/>`:""}</svg>
    <div class="times">${[0,1,2,3,4].map(n=>"<span>"+Math.round(last.seconds*n/4)+"s</span>").join("")}</div><output hidden></output></div></article>`;
}
function overview(){
  const ready=data.pods.filter(p=>p.ready).length, pct=Math.round(ready/data.pods.length*100);
  return `<div class="metrics">
  ${metric("Node CPU","cpu",Math.round(last.cpu)+"<em> m</em>","Millicores","#a394ff","cpu")}
  ${metric("Memory","mem",Math.round(last.memory)+"<em> MiB</em>","Working set","#4dd6ee","memory")}
  ${metric("Ready pods","box",ready+"<em> / "+data.pods.length+"</em>",esc(data.namespace),"#46dbaf")}
  ${metric("Deployments","layers",last.deployments.length,"Helm release · lab","#74aeff")}</div>
  <div class="charts">${chart()}<article class="health"><div class="head"><h2>Pod readiness</h2><button class="link" data-page="Pods">View pods ${icon("arrow",14)}</button></div>
  <div class="donut" style="background:conic-gradient(#46dbaf ${pct}%,#273448 0)"><div><b>${pct}%</b><small>Ready</small></div></div>
  <div class="keys">${last.deployments.map(d=>`<button data-app="${esc(d.name)}" style="--tone:#46dbaf"><i></i>${esc(d.name)}<b>${d.ready}/${d.desired}</b></button>`).join("")}</div></article></div>`+deployments();
}
function capture(){
  return `<article><h2>How this snapshot was collected</h2><p>GitHub Actions created a single-node Kind cluster, installed the Helm chart and tested restarts, scaling and rollback. The capture then sampled the node while storefront scaled from two replicas to four and back to two. Kubernetes removed the temporary environment after the run.</p>
  <p>CPU and memory come from the kubelet summary API for the whole node, including system processes. Pod and deployment counts cover only kubeops-lab. The chart starts at the first sampling interval. This site publishes the last successful capture and never connects to a cluster.</p>
  <p>${esc(data.node)} · ${esc(data.version)} · commit ${esc(data.commit)}</p>
  <a class="link" href="./snapshot.json">Inspect snapshot JSON ${icon("link",15)}</a></article><br>`+
    table("Measurements",["Elapsed","CPU","Memory","Storefront ready / desired"],data.samples.map(s=>[s.seconds+"s",s.cpu+"m",s.memory+" MiB",workload(s).ready+" / "+workload(s).desired]));
}
function render(){
  document.title="KubeOps • "+page;
  $("sidebar").innerHTML=`<div class="brand"><span>${icon("layers",24)}</span>KubeOps</div>
    <label class="muted">Kubernetes snapshot</label>
    <nav>${Object.entries(pages).map(([p,i])=>`<button data-page="${p}" ${page===p?'aria-current="page"':""}>${icon(i)}${p}</button>`).join("")}</nav>
    <div class="bottom"><a href="./simulator.html">${icon("refresh")}Restart simulator</a><a href="${repo}">${icon("link")}Source code</a>
    <div class="avatar"><strong>KK</strong><div>Karan Kalra<small>Platform engineer</small></div></div></div>`;
  $("bar").innerHTML=`<button id="menu" aria-label="Toggle menu">${icon("menu")}</button><div class="crumb">Clusters ${icon("arrow",14)}<strong>kind-kubeops</strong></div>
    <div class="right"><button class="demo" data-page="Capture"><i></i>Snapshot</button><a href="${repo}/actions/runs/${Number(data.run)}">View run ${icon("link",15)}</a></div>`;
  $("main").innerHTML=`<div class="title"><div><h1>${page==="Overview"?"Cluster overview":page}</h1>
    <div class="metadata">Captured ${stamp(data.captured)}</div></div><button class="primary" data-page="Capture">${icon("clock",16)}Capture details</button></div>`
    +({Overview:overview, Deployments:deployments, Pods:pods, Events:events, Capture:capture})[page]()
    +'<footer>Read-only snapshot · Temporary Kind cluster · Daily GitHub Actions run</footer>';
  const plot=$("plot");
  if(!plot)return;
  let index=data.samples.length-1;
  const inspect=i=>{
    index=Math.max(0,Math.min(data.samples.length-1,i));
    const out=plot.querySelector("output"),s=data.samples[index];
    out.hidden=false;
    out.style.left=15+55*s.seconds/last.seconds+"%";
    out.textContent=s.seconds+"s · "+points(mode)[index]+metrics[mode][1]+(mode==="ready"?" / "+workload(s).desired+" desired":"");
  };
  plot.onpointermove=e=>{
    const r=plot.getBoundingClientRect(), t=(e.clientX-r.left)/r.width*last.seconds;
    inspect(data.samples.reduce((a,s,i)=>Math.abs(s.seconds-t)<Math.abs(data.samples[a].seconds-t)?i:a,0));
  };
  plot.onpointerleave=plot.onblur=()=>plot.querySelector("output").hidden=true;
  plot.onkeydown=e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();inspect(index+(e.key==="ArrowLeft"?-1:1))}};
}
document.addEventListener("click",e=>{
  const b=e.target.closest("button");
  if(!b||!data)return;
  if(b.id==="menu"){document.body.classList.toggle("open");return}
  selected=b.dataset.app||"";
  page=b.dataset.page||"Pods";
  document.body.classList.remove("open");
  render();window.scrollTo(0,0);
});
document.addEventListener("change",e=>{
  if(e.target.id==="metric"){mode=e.target.value;render();$("metric").focus()}
});
fetch("./snapshot.json",{cache:"no-store"}).then(r=>r.json()).then(result=>{
  data=result;last=data.samples.at(-1);render();
}).catch(()=>{
  $("main").innerHTML='<h1>Snapshot unavailable</h1><p>Check the latest successful capture on GitHub.</p><a href="'+repo+'/actions">View workflow runs</a>';
});
