pipeline {
    agent any

    stages {
        stage('Checkout') {
            steps {
                echo 'Checking out Supermarket POS source code'
                checkout scm
            }
        }

        stage('Build Docker Image') {
            steps {
                echo 'Building Flask backend Docker image'
                sh 'docker build -t supermarket-pos-backend:v1 .'
            }
        }
    }
}
