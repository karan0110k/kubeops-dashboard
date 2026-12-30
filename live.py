"""Loopback-only adapter for a dedicated KubeOps lab."""
import json
import os
import re
import sqlite3
import subprocess
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

api = APIRouter()
namespace = "kubeops-lab"
context = os.getenv("KUBEOPS_CONTEXT")
database = os.getenv("KUBEOPS_DB", "lab.sqlite3")
root = Path(__file__).parent


def kubectl(*args):
    command = ["kubectl", "--context", context, "-n", namespace,
               "--request-timeout=8s", *args]
    try:
        result = subprocess.run(command, capture_output=True, encoding="utf-8",
                                errors="replace", timeout=12)
    except (OSError, subprocess.TimeoutExpired):
        raise HTTPException(503, "Check kubectl and the local cluster connection.")
    if result.returncode:
        raise HTTPException(502, "Kubernetes rejected the operation. Check the context, namespace and permissions.")
    return result.stdout


def guard(request):
    if context not in ("kind-kubeops", "envtest-kubeops") or not os.getenv("KUBECONFIG"):
        raise HTTPException(404, "Live mode requires an explicit lab kubeconfig.")
    if request.url.hostname not in ("localhost", "127.0.0.1", "testserver"):
        raise HTTPException(403)
    if request.method != "GET":
        if (request.headers.get("origin") != str(request.base_url).rstrip("/")
                or request.headers.get("x-kubeops") != "lab"):
            raise HTTPException(403)
    endpoint = kubectl("config", "view", "--minify", "-o", "jsonpath={.clusters[0].cluster.server}")
    if urlparse(endpoint).hostname not in ("localhost", "127.0.0.1"):
        raise HTTPException(403, "Only loopback clusters are supported.")


def selection():
    """Keep approval queues separate when a cluster is recreated."""
    return kubectl("get", "namespace", namespace, "-o", "jsonpath={.metadata.uid}")


def db():
    conn = sqlite3.connect(database, timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("""CREATE TABLE IF NOT EXISTS changes(
      id INTEGER PRIMARY KEY, scope TEXT, name TEXT, uid TEXT, generation INTEGER,
      action TEXT, replicas INTEGER, reason TEXT, status TEXT, created INTEGER,
      decided INTEGER)""")
    return conn


@api.get("/live", response_class=HTMLResponse)
def dashboard(request: Request):
    guard(request)
    return (root / "index.html").read_text(encoding="utf8").replace(
        "./app.js", "./live.js").replace("simulated cluster data", "local cluster data")


def items(resource):
    return json.loads(kubectl("get", resource, "-o", "json"))["items"]


@api.get("/api/lab")
def inventory(request: Request):
    guard(request)
    scope = selection()
    with closing(db()) as conn:
        changes = [dict(row) for row in conn.execute(
            "SELECT * FROM changes WHERE scope=? ORDER BY id DESC", (scope,))]
    deployments = []
    for d in items("deployments"):
        status = d.get("status", {})
        deployments.append(dict(name=d["metadata"]["name"], replicas=d["spec"]["replicas"],
                                ready=status.get("readyReplicas", 0),
                                updated=status.get("updatedReplicas", 0),
                                generation=d["metadata"]["generation"],
                                observed=status.get("observedGeneration", 0),
                                image=d["spec"]["template"]["spec"]["containers"][0]["image"]))
    pods = []
    for p in items("pods"):
        status = p.get("status", {})
        containers = status.get("containerStatuses", [])
        pods.append(dict(name=p["metadata"]["name"], phase=status.get("phase", "Pending"),
                         restarts=sum(c["restartCount"] for c in containers),
                         ready=sum(c["ready"] for c in containers),
                         total=len(p["spec"]["containers"]), node=p["spec"].get("nodeName", "Pending")))
    events = [dict(time=e.get("lastTimestamp") or e["metadata"]["creationTimestamp"],
                   name=e["involvedObject"]["name"], message=e.get("message",""),
                   reason=e["reason"]) for e in items("events")]
    nodes = [dict(name=n["metadata"]["name"], version=n["status"]["nodeInfo"]["kubeletVersion"],
                  ready=any(c["type"]=="Ready" and c["status"]=="True"
                            for c in n["status"]["conditions"])) for n in items("nodes")]
    return dict(context=context, namespace=namespace, deployments=deployments, pods=pods,
                nodes=nodes, events=sorted(events, key=lambda e:e["time"], reverse=True)[:40],
                changes=changes)


def validate(name):
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,252}", name):
        raise HTTPException(422, "Invalid Kubernetes name.")


@api.get("/api/lab/logs/{name}")
def logs(name: str, request: Request):
    guard(request)
    validate(name)
    return {"text": kubectl("logs", name, "--tail=80", "--limit-bytes=32768",
                            "--timestamps", "--all-containers=true")}


class Change(BaseModel):
    name: str
    action: Literal["restart", "scale", "rollback"]
    replicas: int | None = Field(default=None, ge=1, le=5)
    reason: str = Field(min_length=1, max_length=160)


def deployment(name):
    return json.loads(kubectl("get", "deployment", name, "-o", "json"))["metadata"]


@api.post("/api/lab/changes", status_code=201)
def propose(change: Change, request: Request):
    guard(request)
    validate(change.name)
    if not change.reason.strip() or (change.action == "scale") != (change.replicas is not None):
        raise HTTPException(422, "Provide a reason and a replica count only for scaling.")
    scope = selection()
    meta = deployment(change.name)
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute("SELECT 1 FROM changes WHERE scope=? AND name=? AND status='Pending'",
                        (scope, change.name)).fetchone():
            raise HTTPException(409, "Review the existing request first.")
        row = conn.execute("""INSERT INTO changes VALUES
            (NULL,?,?,?,?,?,?,?,'Pending',?,NULL)""",
            (scope, change.name, meta["uid"], meta["generation"], change.action,
             change.replicas, change.reason.strip(), int(time.time())))
        return {"id": row.lastrowid}


@api.post("/api/lab/changes/{number}/{decision}")
def decide(number: int, decision: Literal["approve","reject"], request: Request):
    guard(request)
    scope = selection()
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM changes WHERE id=? AND scope=? AND status='Pending'",
                           (number, scope)).fetchone()
        if not row:
            raise HTTPException(409, "No pending change.")
        status = "Rejected"
        if decision == "approve":
            meta = deployment(row["name"])
            if (meta["uid"], meta["generation"]) != (row["uid"], row["generation"]):
                status = "Stale"
            else:
                target = "deployment/" + row["name"]
                if row["action"] == "rollback":
                    kubectl("rollout", "undo", target)
                else:
                    spec = {"replicas": row["replicas"]}
                    if row["action"] == "restart":
                        now = datetime.now(timezone.utc).isoformat()
                        spec = {"template":{"metadata":{"annotations":{
                            "kubectl.kubernetes.io/restartedAt": now}}}}
                    patch = {"metadata":{"resourceVersion": meta["resourceVersion"]}, "spec":spec}
                    kubectl("patch", target, "--type=merge", "-p", json.dumps(patch))
                status = "Applied"
        conn.execute("UPDATE changes SET status=?, decided=? WHERE id=?",
                     (status, int(time.time()), number))
        return {"status": status}
