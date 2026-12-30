import json
from capture import pod, event, publish


def test_selected_fields_only(tmp_path):
    raw = {"metadata":{"name":"shop-1","labels":{"app":"shop"},"creationTimestamp":"now",
                       "annotations":{"private":"secret"}},
           "status":{"phase":"Running","podIP":"10.0.0.1","containerStatuses":[{"restartCount":1}],
                     "conditions":[{"type":"Ready","status":"True"}]}}
    result = pod(raw)
    assert result["ready"] and result["restarts"] == 1
    record = event(dict(metadata=raw["metadata"], type="Normal", reason="Created",
                        involvedObject={"name":"shop-1","kind":"Pod"},message="secret"))
    dest = tmp_path / "site"
    publish({"pods":[result],"events":[record]}, dest)
    data = (dest / "snapshot.json").read_text()
    assert "secret" not in data and "10.0.0.1" not in data
    assert "snapshot.js" in (dest / "index.html").read_text(encoding="utf-8")
    assert "app.js" in (dest / "simulator.html").read_text(encoding="utf-8")
    assert not (dest / "live.py").exists()
    assert json.loads(data)["events"][0]["reason"] == "Created"
