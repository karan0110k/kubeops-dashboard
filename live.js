import {$,icon,esc} from "./ui.js";

let data, view="Overview", busy=false, timer;
const sections={Overview:"grid",Deployments:"layers",Pods:"box",Nodes:"nodes",Approvals:"shield",Events:"pulse"};
const label=(s,ok)=>`<span class="badge" style="--tone:${ok?"#46dbaf":"#ffba7c"}"><i></i>${esc(s)}</span>`;
const date=t=>new Date(t).toLocaleString();
const empty=msg=>`<p class="empty">${msg}</p>`;

async function api(path="",payload){
  const response=await fetch("/api/lab"+path,payload?{
    method:"POST", headers:{"Content-Type":"application/json","X-KubeOps":"lab"},
    body:JSON.stringify(payload)
  }:{cache:"no-store"});
  const result=await response.json();
  if(!response.ok)throw Error(typeof result.detail==="string"?result.detail:"Check request details.");
  return result;
}
function message(text){
  $("toast").textContent=text;
  $("toast").className="show";
  clearTimeout(timer);
  timer=setTimeout(()=>$("toast").className="",5000);
}
function table(title,headers,rows){
  return `<article class="tableCard"><div class="head filters"><h2>${title} <span class="n">${rows.length}</span></h2></div>
  <div class="scroll"><table><thead><tr>${headers.map(h=>"<th>"+h+"</th>").join("")}</tr></thead>
  <tbody>${rows.map(r=>"<tr>"+r.map(cell=>"<td>"+cell+"</td>").join("")+"</tr>").join("")}</tbody></table></div>
  ${rows.length?"":empty("No "+title.toLowerCase()+" reported by Kubernetes.")}</article>`;
}
function metric(title,ico,total,sub,color){
  return `<article class="metric" style="--tone:${color}"><div class="metricName">${icon(ico)}${title}</div><div class="value">${total}</div><small>${sub}</small></article>`;
}
function deployments(){
  return table("Deployments",["Name","Container image","Ready","Revision status",""],data.deployments.map(d=>{
    const current=d.generation===d.observed&&d.updated===d.replicas&&d.ready===d.replicas;
    return [esc(d.name),esc(d.image),d.ready+" / "+d.replicas,label(current?"Current":"Progressing",current),
      `<button data-change="${esc(d.name)}">Manage ${icon("arrow",14)}</button>`];
  }));
}
function history(limit){
  return data.changes.slice(0,limit).map(c=>`<article class="request">
    <div class="head"><h2>${esc(c.name)} · ${esc(c.action)} ${c.replicas??""}</h2>${label(c.status,c.status==="Applied")}</div>
    <p>${esc(c.reason)}</p><small>#${c.id} · Requested ${date(c.created*1000)} ${c.decided?" · Reviewed "+date(c.decided*1000):""}</small>
    ${c.status==="Pending"?`<div class="actions"><button data-decision="${c.id}/reject">Reject</button><button class="primary" data-decision="${c.id}/approve">Approve & apply</button></div>`:""}
    </article>`).join("")||empty("No requests yet. Select Manage on a deployment to start.");
}
function overview(){
  const ds=data.deployments;
  const ready=ds.reduce((s,d)=>s+d.ready,0),desired=ds.reduce((s,d)=>s+d.replicas,0);
  const pct=desired?Math.min(100,Math.round(ready/desired*100)):0;
  return `<div class="metrics">
    ${metric("Deployments","layers",ds.length,esc(data.namespace),"#a89aff")}
    ${metric("Pods","box",data.pods.length,data.pods.reduce((s,p)=>s+p.restarts,0)+" container restarts","#50dbdc")}
    ${metric("Ready nodes","nodes",data.nodes.filter(n=>n.ready).length,data.nodes.length+" registered","#82afff")}
    ${metric("Review queue","shield",data.changes.filter(c=>c.status==="Pending").length,"Pending decisions","#ffba7c")}</div>
    <div class="charts"><article><div class="head"><h2>Replica availability</h2><small>Ready / desired</small></div>
    ${ds.map(d=>`<div class="replica"><div class="head"><strong>${esc(d.name)}</strong><small>${d.ready} / ${d.replicas}</small></div><progress max="${d.replicas||1}" value="${d.ready}"></progress></div>`).join("")||empty("No deployments")}
    ${data.nodes.length?"":"<p>No worker nodes registered. Workloads cannot start until a node joins.</p>"}</article>
    <article><h2>Deployment readiness</h2><div class="donut" style="background:conic-gradient(#46dbaf ${pct}%,#273043 0)"><div><b>${pct}%</b><small>${ready} / ${desired} ready</small></div></div></article></div>`+deployments();
}
function render(){
  const nav=Object.entries(sections).map(([name,ico])=>`<button data-view="${name}" ${view===name?'aria-current="page"':""}>${icon(ico)}${name}</button>`).join("");
  $("sidebar").innerHTML=`<div class="brand"><span>${icon("layers",24)}</span>KubeOps</div><label class="muted">Local Kubernetes</label><nav>${nav}</nav><div class="bottom"><a href="/">${icon("grid")} Open simulation</a></div>`;
  $("bar").innerHTML=`<button id="menu" aria-label="Toggle menu" data-menu>${icon("menu")}</button><div class="crumb">${esc(data.context)}</div><div class="right">${label("Local API",true)}<button aria-label="Refresh" data-refresh>${icon("refresh")}</button></div>`;
  const pages={
    Overview:overview, Deployments:deployments,
    Pods:()=>table("Pods",["Pod","Status","Containers","Restarts","Node",""],data.pods.map(p=>[
      esc(p.name),label(p.phase,p.phase==="Running"),p.ready+"/"+p.total,p.restarts,esc(p.node),`<button data-logs="${esc(p.name)}">Logs</button>`])),
    Nodes:()=>table("Nodes",["Node","Kubelet","Status"],data.nodes.map(n=>[esc(n.name),esc(n.version),label(n.ready?"Ready":"Unavailable",n.ready)])),
    Approvals:()=>"<p>Approval sends the change to Kubernetes. Check deployment readiness separately. This local lab lets you play both roles.</p>"+history(),
    Events:()=>"<article>"+(data.events.map(e=>`<div class="event">${icon("clock")}<div><strong>${esc(e.name)} · ${esc(e.reason)}</strong><p>${esc(e.message)}</p><small>${date(e.time)}</small></div></div>`).join("")||empty("No events reported."))+"</article>"
  };
  document.title="KubeOps • "+view;
  $("main").innerHTML=`<div class="title"><div><h1>${view==="Overview"?"Cluster overview":view}</h1><div class="metadata">${esc(data.namespace)} · Updated ${new Date().toLocaleTimeString()}</div></div></div>`+pages[view]()+"<footer>Local Kubernetes · Refreshes every 15 seconds</footer>";
}
async function refresh(){
  if(busy)return;
  busy=true;
  try{data=await api();render()}
  catch(e){$("bar").textContent="Disconnected";$("main").textContent=e.message}
  finally{busy=false}
}
function modal(title,html){
  $("modal").innerHTML=`<div class="head"><h2 id="dialogTitle">${esc(title)}</h2><button data-close aria-label="Close">${icon("close")}</button></div>`+html;
  $("modal").showModal();
}
document.addEventListener("click",async e=>{
  const d=e.target.closest("button")?.dataset;
  if(!d)return;
  if("menu" in d)document.body.classList.toggle("open");
  if("close" in d)$("modal").close();
  if("refresh" in d)refresh();
  if(d.view&&data){view=d.view;document.body.classList.remove("open");render()}
  if(d.change){
    modal(d.change,`<form><input type="hidden" name="name" value="${esc(d.change)}">
      <label>Operation<select name="action"><option value="restart">Rolling restart</option><option value="scale">Scale replicas</option><option value="rollback">Roll back to previous revision</option></select></label>
      <label hidden id="countLabel">Replicas<input name="replicas" type="number" min="1" max="5" required disabled value="2"></label>
      <label>Reason<input name="reason" maxlength="160" required placeholder="Why is this change needed?"></label>
      <div class="actions"><button class="primary">Request review</button></div></form>`);
    $("modal").querySelector("select").onchange=ev=>{
      $("countLabel").hidden=$("countLabel").querySelector("input").disabled=ev.target.value!=="scale";
    };
  }
  try{
    if(d.logs)modal(d.logs,"<pre>"+esc((await api("/logs/"+d.logs)).text||"No log entries.")+"</pre>");
    if(d.decision){const result=await api("/changes/"+d.decision,{});message(result.status);await refresh()}
  }catch(err){message(err.message)}
});
document.addEventListener("submit",async e=>{
  e.preventDefault();
  try{
    await api("/changes",Object.fromEntries(new FormData(e.target)));
    $("modal").close();view="Approvals";await refresh();
  }catch(err){
    let error=e.target.querySelector("p")||e.target.appendChild(document.createElement("p"));
    error.textContent=err.message;
  }
});
refresh();
setInterval(()=>{if(!$("modal").open&&!document.hidden)refresh()},15000);
