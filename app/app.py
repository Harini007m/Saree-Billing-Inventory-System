
from flask import Flask, jsonify

app = Flask(__name__)


@app.route("/")
def home():
    return jsonify({
        "project": "AWS DevOps CI/CD Pipeline",
        "message": "Welcome to DevOps Demo API!",
        "status": "running"
    })


@app.route("/health")
def health():
    return jsonify({
        "status": "healthy"
    })


@app.route("/api/message")
def message():
    return jsonify({
        "message": "Hello from DevOps Pipeline!",
        "status": "success"
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
