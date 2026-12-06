# Game server image for Kubernetes (docs/DEPLOY-K8S.md). Build context: mongchiton-runtime/.
# The mirrored client is baked in (several GB), so the image is large but needs no volume for it.
FROM node:24-bookworm-slim

# TRUST_PROXY is not baked in: set it only where an ingress fronts the pod (deploy/k8s/deployment.yaml).
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3100 \
    OFFLINE=1 \
    CDN_MISS_LOG=/app/server/storage/cdn-misses.json

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Data first, code last: a code change rebuilds only the small top layers.
COPY client ./client
COPY resolved-data ./resolved-data
COPY server ./server

# server/storage holds the JSON state, bug reports and CDN misses; mount a volume there.
RUN mkdir -p /app/server/storage && chown -R node:node /app/server/storage
USER node
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# node is PID 1 and handles SIGTERM itself (drain, flush the state, exit).
CMD ["node", "server/index.cjs"]
