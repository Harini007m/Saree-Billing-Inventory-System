pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timestamps()
    }

    environment {
        IMAGE_TAG       = "${env.GIT_COMMIT ? env.GIT_COMMIT.take(8) : env.BUILD_NUMBER}"
        API_IMAGE       = "saree-billing-api"
        WEB_IMAGE       = "saree-billing-web"
        K8S_NAMESPACE   = "saree-billing"
        COMPOSE_PROJECT = "sb_ci_${env.BUILD_NUMBER}"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Backend Lint & Tests') {
            steps {
                dir('backend') {
                    sh '''
                        python3 -m venv .venv-ci
                        . .venv-ci/bin/activate
                        pip install --quiet --upgrade pip
                        pip install --quiet -r requirements.txt
                        ruff check app tests
                        pytest -v --cov=app
                    '''
                }
            }
        }

        stage('Frontend Lint, Tests & Build') {
            steps {
                dir('frontend') {
                    sh '''
                        npm ci
                        npm run lint
                        npm test
                        npm run build
                    '''
                }
            }
        }

        stage('Build Local Docker Images') {
            steps {
                sh '''
                    docker build -t ${API_IMAGE}:${IMAGE_TAG} -t ${API_IMAGE}:latest ./backend
                    docker build -t ${WEB_IMAGE}:${IMAGE_TAG} -t ${WEB_IMAGE}:latest ./frontend
                '''
            }
        }

        stage('Compose Smoke Test') {
            steps {
                sh '''
                    set -e
                    docker compose -p ${COMPOSE_PROJECT} up -d
                    trap "docker compose -p ${COMPOSE_PROJECT} down -v" EXIT
                    bash deploy/scripts/smoke-test.sh http://127.0.0.1:8088
                '''
            }
        }

        stage('Deploy to Minikube') {
            steps {
                sh '''
                    bash deploy/scripts/deploy-minikube.sh ${IMAGE_TAG}
                '''
            }
        }

        stage('Deploy Monitoring (Prometheus + Grafana)') {
            steps {
                sh '''
                    # Load monitoring images into Minikube (pull if not already present)
                    docker pull prom/prometheus:latest || true
                    docker pull grafana/grafana:latest || true
                    minikube image load prom/prometheus:latest
                    minikube image load grafana/grafana:latest

                    # Apply manifests
                    kubectl apply -f deploy/k8s/prometheus.yaml
                    kubectl apply -f deploy/k8s/grafana.yaml

                    # Wait for rollout
                    kubectl rollout status deployment/prometheus -n saree-billing --timeout=180s
                    kubectl rollout status deployment/grafana -n saree-billing --timeout=180s

                    # Quick health check via Minikube IP + NodePort
                    MK_IP=$(minikube ip)
                    curl -fsS "http://${MK_IP}:30092/-/healthy" && echo "Prometheus OK"
                    curl -fsS "http://${MK_IP}:30091/api/health" && echo "Grafana OK"
                '''
            }
        }
    }

    post {
        always {
            sh 'rm -rf backend/.venv-ci || true'
        }
        success {
            echo "Pipeline succeeded for build ${env.BUILD_NUMBER} (${env.IMAGE_TAG})."
        }
        failure {
            echo "Pipeline failed for build ${env.BUILD_NUMBER}."
        }
    }
}
