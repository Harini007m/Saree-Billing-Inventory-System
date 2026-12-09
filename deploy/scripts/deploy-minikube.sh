#!/usr/bin/env bash
set -euo pipefail

IMAGE_TAG="${1:-local}"
NAMESPACE="saree-billing"
API_IMAGE="saree-billing-api:${IMAGE_TAG}"
WEB_IMAGE="saree-billing-web:${IMAGE_TAG}"

echo "Building local Docker images (${IMAGE_TAG})..."
docker build -t "${API_IMAGE}" -t "saree-billing-api:latest" ./backend
docker build -t "${WEB_IMAGE}" -t "saree-billing-web:latest" ./frontend

echo "Ensuring Minikube is running..."
minikube status >/dev/null 2>&1 || minikube start

echo "Loading local images into Minikube (no external registry)..."
docker image inspect postgres:16-alpine >/dev/null 2>&1 || docker pull postgres:16-alpine
minikube image load postgres:16-alpine
minikube image load "${API_IMAGE}"
minikube image load "${WEB_IMAGE}"

echo "Applying Kubernetes manifests in namespace ${NAMESPACE}..."
kubectl apply -f deploy/k8s/namespace.yaml
kubectl apply -f deploy/k8s/configmap.yaml

if ! kubectl get secret saree-billing-secret -n "${NAMESPACE}" >/dev/null 2>&1; then
  echo "Creating initial Kubernetes Secret in ${NAMESPACE}..."
  kubectl create secret generic saree-billing-secret \
    --namespace="${NAMESPACE}" \
    --from-literal=POSTGRES_USER=saree_user \
    --from-literal=POSTGRES_PASSWORD="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)" \
    --from-literal=SECRET_KEY="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)" \
    --from-literal=JWT_SECRET_KEY="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)"
fi

kubectl apply -f deploy/k8s/postgres-pvc.yaml
kubectl apply -f deploy/k8s/postgres.yaml
kubectl rollout status statefulset/postgres -n "${NAMESPACE}" --timeout=180s

kubectl apply -f deploy/k8s/backend.yaml
kubectl set image deployment/saree-billing-api api="${API_IMAGE}" -n "${NAMESPACE}"
kubectl rollout status deployment/saree-billing-api -n "${NAMESPACE}" --timeout=180s

kubectl apply -f deploy/k8s/frontend.yaml
kubectl set image deployment/saree-billing-web web="${WEB_IMAGE}" -n "${NAMESPACE}"
kubectl rollout status deployment/saree-billing-web -n "${NAMESPACE}" --timeout=180s

kubectl apply -f deploy/k8s/backup-cronjob.yaml

echo "Deployment complete in namespace ${NAMESPACE}."
kubectl get pods,svc -n "${NAMESPACE}"
