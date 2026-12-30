"""KubeOps demo and opt-in local Kubernetes lab."""
import json
from pathlib import Path

from live import api
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

root = Path(__file__).resolve().parent
clusters = json.loads((root / "clusters.json").read_text(encoding="utf-8"))
app = FastAPI(title="KubeOps", version="1.0")
app.include_router(api)


@app.get("/clusters.json")
def inventory():
    return clusters


@app.get("/api/clusters/{name}/workloads")
def workloads(name: str, namespace: str | None = None):
    cluster = next((item for item in clusters if item["id"] == name), None)
    if cluster is None:
        raise HTTPException(404, "Unknown simulated cluster")
    return [item for item in cluster["workloads"]
            if namespace is None or item["ns"] == namespace]


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(root / "index.html")


@app.get("/{asset}", include_in_schema=False)
def static_file(asset: str):
    types = {"ui.js": "text/javascript", "live.js": "text/javascript", "app.js": "text/javascript", "model.js": "text/javascript", "styles.css": "text/css"}
    if asset not in types:
        raise HTTPException(404)
    return FileResponse(root / asset, media_type=types[asset])

