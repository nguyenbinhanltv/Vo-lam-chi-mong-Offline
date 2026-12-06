# Deploying to Kubernetes with Rancher

This runs the game server as one pod on a Kubernetes cluster that Rancher manages. Files:

| File | What it is |
| --- | --- |
| `Dockerfile`, `.dockerignore` | The server image. The mirrored client is baked in, so no volume is needed for it. |
| `deploy/k8s/kustomization.yaml` | Lists the manifests below and sets the image name and tag. |
| `deploy/k8s/namespace.yaml` | The `mongchiton` namespace. |
| `deploy/k8s/pvc.yaml` | 2 Gi volume for `server/storage`: JSON state, bug reports, CDN misses. |
| `deploy/k8s/configmap.yaml` | Non-secret settings (`CLIENT_BUILD`, `OFFLINE`, channels...). |
| `deploy/k8s/secret.example.yaml` | Template for `ADMIN_TOKEN` and, optionally, `MYSQL_URL` / `REDIS_URL`. |
| `deploy/k8s/deployment.yaml` | One replica, `Recreate`, probes on `/healthz`, volume mounted. |
| `deploy/k8s/service.yaml`, `ingress.yaml` | ClusterIP service and an ingress-nginx ingress with WebSocket timeouts. |
| `deploy/k8s/networkpolicy.yaml` | Lets only the ingress controller reach port 3100 (the server trusts its `X-Real-IP`). |

Two server settings exist for containers:

- `HOST=0.0.0.0`: listen on all interfaces. The default is `127.0.0.1`, which is unreachable in a pod.
- `TRUST_PROXY=1`: take the player's address from the ingress's `X-Real-IP`. It is used by maintenance mode and logs. Without it every player appears as the ingress controller. A forwarded loopback address from a non-loopback peer is ignored, and the NetworkPolicy keeps other pods from reaching the port at all, so the header cannot be spoofed to pass the admin panel's loopback check.

## Before you start

- **Rights.** The client, art and data belong to the original publisher. Keep the server private:
  - give the address only to your friends;
  - leave `OPEN_LOGIN` off, so players need an account from `/dang-ky/`;
  - add an IP allow-list or basic auth on the ingress if you can.
- **One replica only.** The world, monsters and combat live in the process memory. Two pods would be two worlds overwriting the same state. Do not add a HorizontalPodAutoscaler, and do not scale the Deployment past 1.
- **You need:**
  - a cluster in Rancher with an ingress controller (ingress-nginx on RKE2; Traefik on k3s, see below);
  - a default StorageClass (Longhorn, local-path...);
  - a container registry: Docker Hub, GHCR, Harbor, or a GitLab registry;
  - a domain pointing at the cluster's ingress address;
  - a machine with Docker to build the image.

## 1. Build and push the image

The image holds the whole client mirror, so it is several GB. Build it on a machine with Docker and enough disk. Run from `mongchiton-runtime/`:

```bash
docker build -t registry.example.com/mongchiton:1.0.0 .
docker push registry.example.com/mongchiton:1.0.0
```

- Code-only changes rebuild just the last layers, because the client and data layers come first.
- The cluster nodes pull the big layers once, then reuse them.
- Check the image before pushing:

```bash
docker run --rm -p 3100:3100 -e CLIENT_BUILD=c4e0fb041d42 registry.example.com/mongchiton:1.0.0
# then open http://localhost:3100/ and curl http://localhost:3100/healthz
```

## 2. Prepare the manifests

1. In `deploy/k8s/kustomization.yaml`, set `images[0].newName` / `newTag` to the image you pushed.
2. In `deploy/k8s/ingress.yaml`, replace `game.example.com`, in both the rule and the `tls` block, with your domain.
3. In `deploy/k8s/configmap.yaml`, pick `CLIENT_BUILD`:
   - `c4e0fb041d42` is the newer client, with the Section D features;
   - `7c1bebf98598` is the default mirror.
4. If the registry is public, delete `imagePullSecrets` from `deployment.yaml`. If it is private, create the pull secret (step 3).
5. If the cluster has no default StorageClass, uncomment `storageClassName` in `pvc.yaml`.

## 3. Deploy from Rancher

Rancher UI, on the target cluster:

1. **Namespace.** Go to Cluster → Projects/Namespaces → Create Namespace, name it `mongchiton`, and put it in a project. Or let `namespace.yaml` create it.
2. **Registry credentials** (private registry only). Go to Storage → Secrets → Create → Registry, set the name to `registry-credentials` and namespace `mongchiton`, and fill in the registry host, user and token.
3. **App secret.** Go to Storage → Secrets → Create → Opaque, name it `mongchiton-secrets`, namespace `mongchiton`. Add the key `ADMIN_TOKEN` with a random value (`openssl rand -hex 24`). Add `MYSQL_URL` / `REDIS_URL` only if you use them (section 6). Never commit a filled `secret.yaml`; it is git-ignored.
4. **Import the manifests.** Click the top-right "Import YAML" button and paste these files in this order, with namespace `mongchiton`:
   1. `pvc.yaml`
   2. `configmap.yaml`
   3. `deployment.yaml`, after replacing `image: mongchiton` with the full image, because Import YAML does not run kustomize
   4. `service.yaml`
   5. `ingress.yaml`
   6. `networkpolicy.yaml`: it admits only pods labelled `app.kubernetes.io/name: ingress-nginx` (namespace `ingress-nginx`) or `rke2-ingress-nginx` (namespace `kube-system`). Check yours with `kubectl get pods -A --show-labels | grep ingress` and adjust.

   With `kubectl` configured (Rancher → cluster → Download KubeConfig), the same is one command run from `mongchiton-runtime/`:

   ```bash
   kubectl apply -k deploy/k8s
   ```

5. **Watch it start.** Go to Workloads → Deployments → `mongchiton` → the pod → View Logs. The first start loads the data (the startup probe allows up to 5 minutes). Then `/healthz` turns the pod Ready.
6. **TLS.** If cert-manager is installed, uncomment `cert-manager.io/cluster-issuer` in the ingress. Otherwise:
   - create a TLS secret `mongchiton-tls` (Storage → Secrets → TLS Certificate) from your certificate;
   - or remove the `tls` block and serve plain HTTP.

   The client builds its links from `Host` and `X-Forwarded-Proto`, which ingress-nginx sets, so HTTPS works without other changes.

Open `https://your-domain/`, register at `/dang-ky/`, and play.

### k3s with Traefik instead of ingress-nginx

1. Set `ingressClassName: traefik` and drop the `nginx.ingress.kubernetes.io/*` annotations. Traefik handles WebSocket upgrades by default and has no idle timeout on them.
2. In `networkpolicy.yaml`, allow the Traefik pods instead (`kube-system`, `app.kubernetes.io/name: traefik` on k3s).
3. Traefik does not set `X-Real-IP`. Add a Middleware that sets it, or set `TRUST_PROXY` to `0`, in which case all players appear as the Traefik pod.

## 4. Admin panel

`/admin/` is refused for anyone outside the pod. Reach it through a port-forward, which arrives from loopback:

```bash
kubectl -n mongchiton port-forward deploy/mongchiton 3100:3100
# open http://localhost:3100/admin/ and paste ADMIN_TOKEN
```

Do not set `ADMIN_REMOTE=1` on a public ingress.

## 5. Moving your local characters to the cluster

The JSON state lives at `server/storage/state.json` on your machine (`.local/state.json` when started with `run.bat` / `run.sh`). To copy it into the volume:

1. Scale to 0 so nothing writes the file:

   ```bash
   kubectl -n mongchiton scale deploy/mongchiton --replicas=0
   ```

2. Copy the file in with a helper pod that mounts the same PVC:

   ```bash
   kubectl -n mongchiton run state-copy --image=busybox --restart=Never \
     --overrides='{"spec":{"containers":[{"name":"c","image":"busybox","command":["sleep","600"],"volumeMounts":[{"name":"s","mountPath":"/s"}]}],"volumes":[{"name":"s","persistentVolumeClaim":{"claimName":"mongchiton-storage"}}]}}'
   kubectl -n mongchiton cp ./state.json state-copy:/s/state.json
   kubectl -n mongchiton exec state-copy -- chown 1000:1000 /s/state.json
   kubectl -n mongchiton delete pod state-copy
   ```

3. Scale back to 1:

   ```bash
   kubectl -n mongchiton scale deploy/mongchiton --replicas=1
   ```

## 6. Optional: MySQL and Redis

The JSON file is enough for a group of friends. For MySQL (authoritative, with revision checks) and Redis (sessions):

1. Install MySQL 8 and Redis in the namespace, from Rancher Apps (Bitnami charts) or a managed service.
2. Put `MYSQL_URL` and `REDIS_URL` in `mongchiton-secrets`.
3. Create the tables once, and import the JSON state if you have one, from the running pod:

   ```bash
   kubectl -n mongchiton exec deploy/mongchiton -- npm run db:migrate
   kubectl -n mongchiton exec deploy/mongchiton -- npm run db:import   # only into an empty database
   kubectl -n mongchiton rollout restart deploy/mongchiton
   ```

## 7. Updates and backups

- **Update.**
  1. Build and push a new tag, then change `newTag` in the kustomization, or the image in Rancher → Deployment → Edit Config.
  2. `Recreate` stops the old pod first. It drains on SIGTERM and flushes the state within the 60 s grace period. Then the new pod starts, so players see a short disconnect.
- **Backup.** Copy the state out regularly:

  ```bash
  kubectl -n mongchiton cp deploy/mongchiton:/app/server/storage/state.json ./state-$(date +%F).json
  ```

  With Longhorn, also schedule volume snapshots or backups in the Longhorn UI.
- **Maintenance.** Set `MAINTENANCE: "1"` and `MAINTENANCE_IPS` in the ConfigMap, then restart. Only the listed addresses can log in.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| Pod Ready but the site does not load | Ingress host or DNS wrong; check `kubectl -n mongchiton get ingress`. |
| Login works, the game screen disconnects at once | WebSocket blocked or timing out at the ingress or an outer proxy or CDN. Keep `/ws` upgradable and set its idle timeout above 10 s. |
| `CrashLoopBackOff` with `EACCES` on `server/storage` | The volume is not writable by uid 1000. Keep `fsGroup: 1000`, or chown the volume once. |
| Images or sounds missing (404) | `OFFLINE=1` answers 404 for files missing from the mirror. The miss list is in `server/storage/cdn-misses.json`. |
| Every player has the same IP in logs or maintenance | `TRUST_PROXY` is off, or the ingress does not set `X-Real-IP`. |
