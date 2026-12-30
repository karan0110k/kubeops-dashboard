# KubeOps Dashboard

KubeOps is a local Kubernetes dashboard for inspecting pods and reviewing changes to Deployments. A FastAPI adapter calls kubectl against a dedicated loopback cluster. SQLite stores each request, decision and timestamp under the namespace UID.

| Mode | Data | Changes |
| --- | --- | --- |
| GitHub Pages | Latest successful Kind capture, including kubelet CPU, memory and readiness | Read-only |
| Restart simulator and local / | Synthetic cluster inventory and metrics | Browser simulation only |
| Local /live | Kubernetes API, pod logs, readiness, nodes and events | Review and apply a restart, scale or rollback |

[Open the Kubernetes snapshot](https://karan0110k.github.io/kubeops-dashboard/) · [See workflow runs](https://github.com/karan0110k/kubeops-dashboard/actions/workflows/lab.yml)

The workflow runs after changes to main, on manual dispatch and daily at 04:17 UTC. It tests the API on a fresh Kind cluster, then scales storefront from two replicas to four and back. Each sample records actual elapsed time, the kubelet node CPU and memory working set, and Kubernetes deployment readiness. Pod status and recent event reasons are captured at the end. The cluster is removed after the job. A failed capture leaves the last successful site online.

The site links each snapshot to its GitHub Actions run. Only curated fields and static assets are published. No cluster credentials, raw logs, IP addresses or Kubernetes control endpoints are sent to visitors.

## [Restart simulator](https://karan0110k.github.io/kubeops-dashboard/simulator.html)

The public simulator shows how a platform team can review a restart request and follow a rolling replacement across a Kubernetes workload. Three simulated AKS clusters let you explore the workflow without credentials or infrastructure.

## Try a rollout

1. Open **Workloads** and filter by namespace or health. Select a workload to inspect its replica count and sample logs.
2. Open **Approvals** and approve the pending request for `orders-worker`. Watch six replicas roll through one at a time.
3. Check **Activity** for the completion event. Request another restart, reject it and compare the history.
4. Switch clusters to explore a separate inventory. **Reset demo** restores only the selected cluster.

## How the simulator works

GitHub Pages serves HTML, CSS, JavaScript and a synthetic inventory in `clusters.json`. The charts use deterministic samples. The browser stores decisions locally and calculates rollout progress from elapsed time. Both reviewer and requester are simulated by the same visitor.

The model assumes replacement pods become ready after a fixed interval. A completed restart clears the simulated failure. Real workloads may remain unhealthy and need further investigation. No Kubernetes API, Azure account or external telemetry is involved.

## Run locally

With Python 3.11+ installed, run these commands from the project directory in a virtual environment.

```sh
python -m pip install -r requirements.txt
python -m uvicorn server:app --reload
```

Open http://127.0.0.1:8000/ for the dashboard or http://127.0.0.1:8000/docs for the optional read-only FastAPI service. For example, `GET /api/clusters/aks-prod-east/workloads?namespace=commerce` filters the original inventory. Browser decisions never change the API response.

For a static preview matching GitHub Pages, use `python -m http.server 8000 --bind 127.0.0.1` instead.

## Connect a disposable Kind cluster

Install Docker, Kind, kubectl and Helm. Run the following from Bash in a fresh checkout with no existing Kind cluster named kubeops. The kubeconfig belongs outside the repository.

```sh
export KUBECONFIG="$(mktemp -d)/config"
export KUBEOPS_CONTEXT=kind-kubeops
kind create cluster --name kubeops --kubeconfig "$KUBECONFIG"
helm install lab ./chart -n kubeops-lab --create-namespace --wait
python -m uvicorn server:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/live and select **Manage** beside storefront. Request a restart and review it under **Approvals**. Applied means Kubernetes accepted the change. Watch **Deployments** for updated replicas, then inspect **Pods** and **Events**. Rollback needs a previous ReplicaSet. Scaling is limited to one through five replicas.

This is a single-operator lab. The same person can request and approve. Keep the server on loopback, use a dedicated local kubeconfig and never expose the API or connect production credentials. The API uses the local kubectl identity. It does not provide multi-user identity enforcement. The chart installs three small Nginx Deployments, with no external ingress.

After stopping the server, run `kind delete cluster --name kubeops` to remove this disposable lab.

## Tests

Run the simulation tests with Node.js 24 and the API tests in the Python environment.

```sh
node --test test.mjs
python -m pytest -q
```

The Kubernetes lab workflow creates an ephemeral Kind cluster and installs the chart. To run that test yourself, stop the server and run `KUBEOPS_TEST=1 python -m pytest -q` in the same shell with the disposable lab configured. It modifies storefront, tests duplicate and stale requests, restarts, scales, rolls back and checks the pod log endpoint. The envtest-kubeops test context only checks API changes because envtest has no worker nodes.

