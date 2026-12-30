"""Capture only the disposable CI namespace. Never export raw Kubernetes objects."""
import json
import os
from pathlib import Path
from datetime import datetime, timezone
import shutil
import subprocess
import time

NS = "kubeops-lab"
TARGET = "storefront"


def kub(*args):
    return subprocess.check_output(
        ["kubectl", "--context=kind-kubeops", "-n", NS, "--request-timeout=12s", *args],
        text=True, timeout=20
    )


def objects(resource):
    return json.loads(kub("get", resource, "-o", "json"))["items"]


def measurement(node):
    stats = json.loads(kub("get", "--raw", f"/api/v1/nodes/{node}/proxy/stats/summary"))["node"]
    return {
        "cpu": round(stats["cpu"]["usageNanoCores"] / 1e6, 1),
        "memory": round(stats["memory"]["workingSetBytes"] / 1048576, 1),
    }


def sample(node, start):
    deployments = []
    for d in objects("deployments"):
        status = d.get("status", {})
        deployments.append({
            "name": d["metadata"]["name"],
            "desired": d["spec"]["replicas"],
            "ready": status.get("readyReplicas", 0),
            "updated": status.get("updatedReplicas", 0),
            "image": d["spec"]["template"]["spec"]["containers"][0]["image"],
        })
    return {"seconds": round(time.monotonic()-start, 2),
            "deployments": deployments, **measurement(node)}


def pod(p):
    statuses = p["status"].get("containerStatuses", [])
    return {"name": p["metadata"]["name"], "app": p["metadata"]["labels"]["app"],
            "phase": p["status"]["phase"], "created": p["metadata"]["creationTimestamp"],
            "ready": any(c["type"] == "Ready" and c["status"] == "True"
                         for c in p["status"].get("conditions", [])),
            "restarts": sum(c["restartCount"] for c in statuses)}


def event(e):
    return {"time": e.get("lastTimestamp") or e["metadata"]["creationTimestamp"],
            "type": e["type"], "reason": e["reason"],
            "object": e["involvedObject"]["name"], "kind": e["involvedObject"]["kind"]}


def capture():
    if os.environ.get("GITHUB_ACTIONS") != "true" or kub("config", "current-context").strip() != "kind-kubeops":
        raise RuntimeError("Capture only runs on the CI Kind cluster")
    nodes = objects("nodes")
    if len(nodes) != 1 or nodes[0]["metadata"]["name"] != "kubeops-control-plane":
        raise RuntimeError("Unexpected node inventory")
    node = nodes[0]["metadata"]["name"]
    start = time.monotonic()
    samples = []
    # Observe a scale-out and recovery, keeping original sample times.
    for count in (2, 4, 2):
        if samples:
            kub("scale", "deployment/"+TARGET, f"--replicas={count}")
        for i in range(35):
            point = sample(node, start)
            samples.append(point)
            target = next(d for d in point["deployments"] if d["name"] == TARGET)
            if i >= 5 and target["ready"] == target["desired"] == target["updated"] == count:
                break
            time.sleep(2)
        else:
            raise RuntimeError("Scale did not converge")
    pods = [pod(p) for p in objects("pods") if not p["metadata"].get("deletionTimestamp")]
    if not pods or not all(p["ready"] for p in pods):
        raise RuntimeError("No ready inventory")
    events = sorted(map(event, objects("events")), key=lambda e:e["time"], reverse=True)
    return {"captured": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "run": int(os.environ["GITHUB_RUN_ID"]), "commit": os.environ["GITHUB_SHA"][:7],
            "namespace": NS, "node": node, "version": nodes[0]["status"]["nodeInfo"]["kubeletVersion"],
            "samples": samples, "pods": pods, "events": events[:60]}


def publish(data, dest):
    dest.mkdir(exist_ok=False)
    for asset in ("ui.js", "snapshot.js", "styles.css", "app.js", "model.js", "clusters.json"):
        shutil.copyfile(asset, dest / asset)
    html = Path("index.html").read_text(encoding="utf-8")
    (dest / "simulator.html").write_text(html, encoding="utf-8")
    html = html.replace("./app.js", "./snapshot.js").replace("simulated cluster data", "Kubernetes snapshot")
    (dest / "index.html").write_text(html, encoding="utf-8")
    (dest / "snapshot.json").write_text(json.dumps(data), encoding="utf-8")


if __name__ == "__main__":
    snapshot = capture()
    publish(snapshot, Path("site"))
    print(f"Captured {len(snapshot['samples'])} measurements and {len(snapshot['pods'])} pods")
