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
| `deploy/k8s/ingress-admin.yaml` | `/admin` and `/admin-api` on the same domain, behind HTTP basic auth (section 4). |
| `deploy/k8s/service.yaml`, `ingress.yaml` | ClusterIP service and an ingress-nginx ingress with WebSocket timeouts. |
| `deploy/k8s/networkpolicy.yaml` | Lets only the ingress controller reach port 3100 (the server trusts its `X-Real-IP`). |
| `deploy/k8s/data/` | Optional MySQL 8.4 and Redis 7 in the same namespace, their NetworkPolicies and a migration Job (section 6). |
| `.github/workflows/docker-image.yml` | Builds the image on GitHub Actions and pushes it to Docker Hub (section 1). |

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

The image holds the whole client mirror, so it is several GB. Two ways to build it: on GitHub Actions (recommended, nothing to install), or on your own machine.

### On GitHub Actions, pushed to Docker Hub

`.github/workflows/docker-image.yml` builds the image and pushes it to Docker Hub.

1. **Create a private repository on Docker Hub**, for example `mongchiton`. It must be private: the image contains the publisher's client and data. The free plan includes one private repository.
2. **Create an access token** on Docker Hub: Account settings → Personal access tokens → Generate, with Read & Write scope.
3. **Add the settings on GitHub**, under Settings → Secrets and variables → Actions:
   - Variables tab: `DOCKERHUB_USERNAME` = your Docker Hub user or organisation. Optionally add `DOCKERHUB_REPO` if the repository is not named `mongchiton`.
   - Secrets tab: `DOCKERHUB_TOKEN` = the token.
4. **Trigger a build.** The workflow runs in three cases:

   | Trigger | Image tags |
   | --- | --- |
   | Push a version tag: `git tag v1.0.0 && git push origin v1.0.0` | `1.0.0`, `1.0`, `latest` |
   | Push to `main` (changes to docs and `deploy/` alone are skipped) | `main`, `sha-<commit>` |
   | Actions → docker-image → Run workflow | the branch name, `sha-<commit>` |

5. **Point the cluster at the image.** In `kustomization.yaml`, set `newName: docker.io/<user>/mongchiton` and `newTag: 1.0.0`.
6. **Let the cluster pull from the private repository.** Create the pull secret with a Docker Hub token that has Read-only scope:

   ```bash
   kubectl -n mongchiton create secret docker-registry registry-credentials \r
     --docker-server=https://index.docker.io/v1/ --docker-username=<user> --docker-password=<read-only token>
   ```

How it behaves:

- The first build takes about 10–20 minutes, mostly checking out and uploading the client.
- Later builds reuse the layer cache, which is stored as the `buildcache` tag in the same Docker Hub repository. A code-only change then uploads only the last layers.
- The workflow does not run the tests. Run `npm test` before tagging a release.
- Pull requests never trigger it, so forks never see the token.
- Prefer version tags in the cluster over `main`. A fixed tag makes the rollout and the rollback explicit.

### On your own machine

Run from the repository root:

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

   With `kubectl` configured (Rancher → cluster → Download KubeConfig), the same is one command run from the repository root:

   ```bash
   kubectl apply -k deploy/k8s
   ```

5. **Watch it start.** Go to Workloads → Deployments → `mongchiton` → the pod → View Logs. The first start loads the data (the startup probe allows up to 5 minutes). Then `/healthz` turns the pod Ready.
6. **HTTPS.** The ingress asks the cluster's cert-manager issuer `letsencrypt-prod` for a certificate. See the next section.

   The client builds its links from `Host` and `X-Forwarded-Proto`, which ingress-nginx sets, so HTTPS works without other changes.

Open `https://your-domain/`, register at `/dang-ky/`, and play.

### HTTPS with cert-manager

The cluster's existing cert-manager `ClusterIssuer` named `letsencrypt-prod` issues the certificate. The ingress already asks for it:

- the annotation `cert-manager.io/cluster-issuer: letsencrypt-prod`;
- a `tls` block for your domain, with the secret `mongchiton-tls`.

cert-manager creates the certificate in that secret and renews it before it expires. If your issuer has another name, change the annotation (`kubectl get clusterissuer`).

**In Rancher, without editing YAML:**

1. Go to Service Discovery → Ingresses → `mongchiton` → ⋮ → Edit Config.
2. Under **Labels & Annotations**, add the annotation `cert-manager.io/cluster-issuer` = `letsencrypt-prod`.
3. Under **Certificates**, add your domain as host, with the secret name `mongchiton-tls`.
4. Save.

**Check the certificate.** `mongchiton-tls` should show `READY=True`, usually within 1–2 minutes:

```bash
kubectl -n mongchiton get certificate
kubectl -n mongchiton describe challenge     # only while it is not ready
```

If it stays not ready, check the two things the HTTP-01 challenge needs:

- the domain's DNS points at the ingress;
- port 80 is open from the internet.

**Without cert-manager:**

- create `mongchiton-tls` yourself (Storage → Secrets → TLS Certificate);
- or remove the `tls` block and the annotation, and serve plain HTTP.

### k3s with Traefik instead of ingress-nginx

1. Set `ingressClassName: traefik` and drop the `nginx.ingress.kubernetes.io/*` annotations. Traefik handles WebSocket upgrades by default and has no idle timeout on them.
2. In `networkpolicy.yaml`, allow the Traefik pods instead (`kube-system`, `app.kubernetes.io/name: traefik` on k3s).
3. Traefik does not set `X-Real-IP`. Add a Middleware that sets it, or set `TRUST_PROXY` to `0`, in which case all players appear as the Traefik pod.

## 4. Admin panel

The panel is served on your domain at `https://your-domain/admin/`, behind two locks:

1. **HTTP basic auth** at the ingress (`ingress-admin.yaml`), with the user and password stored in the secret `mongchiton-admin-auth`.
2. **`ADMIN_TOKEN`**, which you paste on the page.

`configmap.yaml` sets `ADMIN_REMOTE: "1"`, so the server answers admin requests from outside the pod. Use it only with HTTPS (section 3) and the basic-auth ingress in place.

1. **Create the basic-auth secret.** Pick a user name. Use the APR1-MD5 hash (`htpasswd` default, or `openssl passwd -apr1`): nginx's basic auth does not read bcrypt hashes on every build. Either tool works; `htpasswd` comes with `apache2-utils`:

   ```bash
   htpasswd -c auth admin                                   # asks for the password; or, without apache2-utils:
   printf 'admin:%s\n' "$(openssl passwd -apr1)" > auth     # also asks for the password
   kubectl -n mongchiton create secret generic mongchiton-admin-auth --from-file=auth
   rm auth
   ```

   The key must be named `auth`. In Rancher: Storage → Secrets → Create → Opaque, name `mongchiton-admin-auth`, key `auth`, and as value the `user:hash` line from `htpasswd`.

2. **Apply** with `kubectl apply -k deploy/k8s`, or import `ingress-admin.yaml` in Rancher with your domain in both places. Then restart the server so it reads `ADMIN_REMOTE`:

   ```bash
   kubectl -n mongchiton rollout restart deploy/mongchiton
   ```

3. **Check that the lock is on** before you use it:

   ```bash
   curl -sI https://your-domain/admin/ | head -1          # must be 401
   curl -sI -u admin:'<password>' https://your-domain/admin/ | head -1   # 200
   ```

   If the first line is `200`, the basic-auth ingress is not in front: fix it before going further, or remove `ADMIN_REMOTE`.

4. **Open** `https://your-domain/admin/`, enter the basic-auth user and password, then paste `ADMIN_TOKEN`.

The page sends its token in the `X-VLCM-Admin-Token` header, so the browser's basic-auth `Authorization` header reaches nginx untouched. Scripts may still send `Authorization: Bearer <ADMIN_TOKEN>` when they bypass basic auth through a port-forward.

To limit the panel to your own addresses as well, uncomment `whitelist-source-range` in `ingress-admin.yaml`.

**Local only instead.** Remove `ADMIN_REMOTE` from the ConfigMap and `ingress-admin.yaml` from the kustomization. Then reach the panel through a port-forward, which arrives from loopback:

```bash
kubectl -n mongchiton port-forward deploy/mongchiton 3100:3100
# open http://localhost:3100/admin/ and paste ADMIN_TOKEN
```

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

The JSON file on the volume is enough for a group of friends. Switch to MySQL and Redis when you want a real database:

- MySQL holds the characters and accounts. It becomes the authoritative store, with revision checks against stale writers, and you can back it up with `mysqldump`.
- Redis holds the login sessions, so players stay logged in across a server restart.

You can run both inside the cluster with the manifests in `deploy/k8s/data/` (6.1), or use a managed service or a Helm chart (6.2). Either way, the game server finds them through two secrets in `mongchiton-secrets`:

```text
MYSQL_URL=mysql://mongchiton:<MYSQL_PASSWORD>@mysql.mongchiton.svc:3306/mongchiton
REDIS_URL=redis://:<REDIS_PASSWORD>@redis.mongchiton.svc:6379/0
```

Use hex passwords (`openssl rand -hex 24`). Any other character that is special in a URL (`@ : / ? # %`) must be percent-encoded.

### 6.1 In the cluster, with the provided manifests

| File | What it is |
| --- | --- |
| `data/secret.example.yaml` | Template for `mongchiton-db-secrets`: MySQL root and game passwords, Redis password. |
| `data/mysql.yaml` | MySQL 8.4 StatefulSet with its own 5 Gi volume, a headless Service `mysql`, and the settings from `deploy/mysql/mongchiton.cnf` (utf8mb4, 64 MB packets). |
| `data/redis.yaml` | Redis 7 Deployment and Service `redis`. It has a password, a 128 MB limit with `volatile-ttl`, and no persistence. Losing sessions only means logging in again. |
| `data/networkpolicy.yaml` | Only the game pod and the migration Job may reach MySQL. Only the game pod may reach Redis. |
| `data/migrate-job.yaml` | One-off Job: `npm run db:migrate`, and optionally the import of `state.json` from the game volume. |

1. **Create the database secret.** Copy `deploy/k8s/data/secret.example.yaml` to `secret.yaml` in the same folder (git-ignored), put three generated passwords in it, then:

   ```bash
   kubectl -n mongchiton apply -f deploy/k8s/data/secret.yaml
   ```

   In Rancher: Storage → Secrets → Create → Opaque, named `mongchiton-db-secrets`, with the same three keys.

2. **Start MySQL and Redis:**

   ```bash
   kubectl apply -k deploy/k8s/data
   kubectl -n mongchiton rollout status statefulset/mysql   # the first start initialises the data, about 1 min
   kubectl -n mongchiton rollout status deploy/redis
   ```

   In Rancher: Import YAML of `mysql.yaml`, `redis.yaml` and `networkpolicy.yaml` into the `mongchiton` namespace. If the cluster has no default StorageClass, uncomment `storageClassName` in `mysql.yaml` first.

3. **Give the game server the URLs.** Add `MYSQL_URL` and `REDIS_URL` (format above) to `mongchiton-secrets`. Use the same passwords as in `mongchiton-db-secrets`. Do it by editing your `deploy/k8s/secret.yaml` and applying it again, or in Rancher → Storage → Secrets → `mongchiton-secrets` → Edit.

4. **Create the tables.** Stop the game first, because the Job mounts the same ReadWriteOnce volume. Set the Job's `image` to the image and tag you deploy, then run it:

   ```bash
   kubectl -n mongchiton scale deploy/mongchiton --replicas=0
   kubectl -n mongchiton apply -f deploy/k8s/data/migrate-job.yaml
   kubectl -n mongchiton logs -f job/mongchiton-db-migrate     # "Applied 001_state.sql" ...
   kubectl -n mongchiton delete job mongchiton-db-migrate
   ```

5. **Optional: import the characters from the JSON file.** This works only into an empty database.
   1. Back up `state.json` first (section 7).
   2. In `migrate-job.yaml`, set `IMPORT_STATE` to `"1"`.
   3. Run the Job again, as in step 4. The log ends with `Imported roles: N`.
   4. Set `IMPORT_STATE` back to `"0"`, so a later run cannot fail on a non-empty database.

6. **Start the game again:**

   ```bash
   kubectl -n mongchiton scale deploy/mongchiton --replicas=1
   kubectl -n mongchiton logs deploy/mongchiton | head     # no MySQL / Redis connection errors
   ```

   From now on the characters live in MySQL. The volume still keeps bug reports and the CDN miss log.

Rerun the migration Job (step 4) after an update that adds a file to `server/migrations/`. Migrations that already ran are skipped.

### 6.2 Managed service or Helm chart instead

- **Managed MySQL / Redis** from a cloud provider, or a database server outside the cluster:
  1. Create a database `mongchiton` (utf8mb4) and a user with `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX` on it. `deploy/mysql/create-database.sql` has the exact statements.
  2. Put the provider's host names in `MYSQL_URL` / `REDIS_URL`.
  3. Run the migration Job as in steps 4–6 above.
  4. Skip `deploy/k8s/data/` apart from `migrate-job.yaml`. The app's egress is not restricted, so the pod can reach outside hosts.
- **Helm charts from Rancher Apps** (Apps → Charts) work too: a MySQL chart and a Redis chart, installed into the `mongchiton` namespace with authentication on.
  - Use the Service names the charts create in the URLs.
  - Check the chart's image source and licence before relying on it, because some vendors have moved their free images.
  - Add your own NetworkPolicy, as in `data/networkpolicy.yaml`, with the charts' pod labels.

### 6.3 Backups and restore

- **MySQL dump.** Copy the dump off the cluster regularly:

  ```bash
  kubectl -n mongchiton exec statefulset/mysql -- \
    sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines mongchiton' \
    > mongchiton-$(date +%F).sql
  ```

- **Restore.** Scale the game to 0, load the dump, then scale back to 1:

  ```bash
  kubectl -n mongchiton exec -i statefulset/mysql -- \
    sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" mongchiton' < mongchiton-2026-12-06.sql
  ```

- **Volume snapshots.** With Longhorn, also schedule snapshots of the `data-mysql-0` volume.
- **Redis** needs no backup.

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
