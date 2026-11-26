#!/bin/bash

set -e

AWS_ACCOUNT_ID="829162041520"
AWS_REGION="ap-south-1"
ECR_REPOSITORY="aws-devops-pipeline"
NAMESPACE="devops-demo"
DEPLOYMENT="flask-api"
CONTAINER="flask-api"

# Get the current Git commit SHA
IMAGE_TAG=$(git rev-parse HEAD)

echo "Deploying image: $IMAGE_TAG"

# Refresh ECR authentication in Kubernetes
kubectl create secret docker-registry ecr-secret \
  --docker-server=$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com \
  --docker-username=AWS \
  --docker-password="$(aws ecr get-login-password --region $AWS_REGION)" \
  --namespace=$NAMESPACE \
  --dry-run=client -o yaml | kubectl apply -f -

# Update Kubernetes deployment
IMAGE="$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/$ECR_REPOSITORY:$IMAGE_TAG"

kubectl set image deployment/$DEPLOYMENT \
  $CONTAINER=$IMAGE \
  -n $NAMESPACE

# Wait for deployment
kubectl rollout status deployment/$DEPLOYMENT -n $NAMESPACE

echo "Deployment completed successfully!"

kubectl get pods -n $NAMESPACE
