from fastapi.testclient import TestClient

from server import app

client = TestClient(app)


def test_inventory():
    for cluster in client.get("/clusters.json").json():
        path = f"/api/clusters/{cluster['id']}/workloads"
        items = cluster["workloads"]
        assert client.get(path).json() == items
        ns = items[0]["ns"]
        assert client.get(path, params={"namespace": ns}).json() == [
            item for item in items if item["ns"] == ns
        ]
        assert client.post(path).status_code == 405


def test_assets():
    for path in ["/", "/app.js", "/model.js", "/styles.css"]:
        assert client.get(path).status_code == 200
    assert client.get("/server.py").status_code == 404
    assert client.get("/api/clusters/missing/workloads").status_code == 404
