// Pure simulation. All timestamps are milliseconds; callers control the clock.
export const interval = 1600;

export function createState(cluster, now) {
  return {
    requests: [{
      name: cluster.workloads[1].name, time: now - 240000, status: "Pending",
      reason: "Refresh the worker configuration"
    }],
    events: [
      {time: now - 240000, name: cluster.workloads[1].name, text: "Restart requested"},
      {time: now - 480000, name: "inventory-sync", text: "Readiness probe failed"},
      {time: now - 960000, name: "checkout-api", text: "Deployment completed"}
    ]
  };
}

export function active(state, name) {
  return state.requests.find(r => r.name === name && ["Pending","Running"].includes(r.status));
}

export function update(cluster, state, name, action, now, reason = "") {
  const workload = cluster.workloads.find(w => w.name === name);
  if (!workload) throw Error("Unknown workload");
  const current = active(state, name);
  let text;
  if (action === "request") {
    if (current) throw Error("A restart already exists for this workload");
    if (!reason.trim() || reason.length > 120) throw Error("Enter a reason (1–120 characters)");
    state.requests.unshift({name, reason: reason.trim(), time: now, status:"Pending"});
    text = "Restart requested";
  } else if (action === "approve" || action === "reject") {
    if (current?.status !== "Pending") throw Error("No pending request");
    current.status = action === "approve" ? "Running" : "Rejected";
    current.start = now;
    text = action === "approve" ? "Approved · rolling restart started" : "Restart rejected";
  } else throw Error("Unknown action");
  state.events.unshift({time:now, name, text});
}

export function step(cluster, state, now) {
  let changed = false;
  for (const req of state.requests.filter(r => r.status === "Running")) {
    const workload = cluster.workloads.find(w => w.name === req.name);
    req.done = Math.min(workload.replicas, Math.floor((now - req.start) / interval));
    if (req.done >= workload.replicas) {
      req.status = "Completed";
      state.events.unshift({time: now, name: req.name, text:"Rolling restart completed"});
    }
    changed = true;
  }
  return changed;
}

export function snapshot(cluster, state) {
  return cluster.workloads.map(w => {
    const running = active(state,w.name)?.status === "Running";
    const restarts = state.requests.filter(r => r.name === w.name && r.status === "Completed").length;
    const status = running ? "Restarting" : restarts ? "Healthy" : w.state;
    return {...w, status, restarts, ready: w.replicas - (status === "Healthy" ? 0 : 1)};
  });
}

export function series(key, count, at, step, base, amplitude) {
  // Deterministic sample at a point in time, shared across chart ranges.
  return Array.from({length:count}, (_,i) => {
    const t = at - (count-1-i)*step;
    const n = Math.sin(t*0.18+key) + 0.55*Math.sin(t*0.73+key) + 0.37*Math.cos(t*1.81+key);
    return Math.round(Math.max(1, Math.min(97, base + n*amplitude)));
  });
}
