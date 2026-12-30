"""Run against a disposable cluster with a storefront deployment."""
import os
import time

import pytest
from fastapi.testclient import TestClient

import live
from server import app

client = TestClient(app, headers={"origin":"http://testserver", "x-kubeops":"lab"})
endpoint = "/api/lab/changes"
name = "storefront"


def test_no_implicit_cluster(monkeypatch):
    monkeypatch.setattr(live, "context", None)
    assert client.get("/live").status_code == 404


def test_reject_foreign_origin(monkeypatch):
    monkeypatch.setattr(live, "context", "kind-kubeops")
    monkeypatch.setenv("KUBECONFIG", "unused")
    assert client.post(endpoint, headers={"origin":"https://example.org"},
                       json=dict(name=name, action="restart", reason="Test")).status_code == 403


@pytest.mark.skipif(os.getenv("KUBEOPS_TEST") != "1", reason="Requires disposable lab")
def test_lab(tmp_path, monkeypatch):
    monkeypatch.setattr(live, "database", str(tmp_path / "test.sqlite3"))
    assert client.get("/live").status_code == 200
    assert client.get("/api/lab").status_code == 200

    def request(action, **kwargs):
        return client.post(endpoint, json=dict(name=name, action=action, reason="Integration test", **kwargs))

    def review(response, decision="approve"):
        assert response.status_code == 201, response.text
        return client.post(f"{endpoint}/{response.json()['id']}/{decision}")

    def wait_ready():
        if live.context == "kind-kubeops":
            for _ in range(90):
                d = next(x for x in client.get("/api/lab").json()["deployments"] if x["name"] == name)
                if d["observed"] == d["generation"] and d["ready"] == d["updated"] == d["replicas"]:
                    return
                time.sleep(1)
            pytest.fail("Rollout timed out")

    assert request("scale", replicas=7).status_code == 422
    initial = live.deployment(name)["generation"]
    pending = request("restart")
    assert request("restart").status_code == 409
    assert review(pending, "reject").json()["status"] == "Rejected"
    assert review(pending).status_code == 409
    assert live.deployment(name)["generation"] == initial
    pending = request("restart")
    assert review(pending).json()["status"] == "Applied"
    assert "kubectl.kubernetes.io/restartedAt" in live.kubectl("get", "deployment", name, "-o", "json")
    assert review(pending).status_code == 409
    wait_ready()
    stale = request("restart")
    live.kubectl("scale", "deployment/"+name, "--replicas=1")
    assert review(stale).json()["status"] == "Stale"
    assert review(request("scale", replicas=2)).json()["status"] == "Applied"
    assert live.kubectl("get", "deployment", name, "-o", "jsonpath={.spec.replicas}") == "2"
    wait_ready()
    if live.context == "kind-kubeops":
        assert review(request("rollback")).json()["status"] == "Applied"
        wait_ready()
        pods = client.get("/api/lab").json()["pods"]
        pod = next(p for p in pods if p["ready"] and p["name"].startswith("storefront-"))
        assert client.get("/api/lab/logs/" + pod["name"]).status_code == 200
