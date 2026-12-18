// FestiPlus (Access-Control) CI/CD.
//   new_saas (any branch but main) -> dev server, main -> production.
// Every build: secret scan, backend syntax check, frontend npm ci + lint + build, one checksummed package.
// The server side is deploy/activate.sh: unpack into releases/<id>, npm ci, back up the DB (production),
// migrate (a failure stops before the switch), switch current, reload pm2, check the API and the site,
// and put the previous release back if they fail. See README > Deployment.
// "Build with Parameters" > ACTION=rollback points the branch's environment at an earlier release.
import groovy.transform.Field

@Field String GITLEAKS_VERSION = '8.30.1'
@Field String GITLEAKS_SHA256 = '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb'
@Field String RELEASE_ID_PATTERN = /^[0-9]{14}-b[0-9]+-[0-9a-f]{7,40}$/

pipeline {
    agent any

    parameters {
        choice(name: 'ACTION', choices: ['build', 'rollback'],
               description: 'build: the normal pipeline. rollback: point this branch\'s environment at an earlier release (migrations are not undone).')
        string(name: 'ROLLBACK_TO', defaultValue: '', trim: true,
               description: 'rollback only: a release id from <deploy path>/releases; empty = the one before the live one')
    }

    options {
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '30'))
    }

    triggers {
        githubPush()
    }

    environment {
        DEV_SERVER          = 'root@147.93.105.85'
        PROD_SERVER         = 'root@31.97.239.167'
        DEPLOY_PATH         = '/var/www/Access-Control-deploy'  // same on both servers
        SSH_CREDS           = 'server-ssh-key'
    }

    tools {
        nodejs 'node22'  // Must match the name in Jenkins > Global Tool Configuration
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                // only the commit: a leftover build (frontend/dist) would be scanned and could be packaged
                sh 'git clean -ffdx'
                script {
                    def sha = sh(returnStdout: true, script: 'git rev-parse --short=7 HEAD').trim()
                    def ts = sh(returnStdout: true, script: 'date -u +%Y%m%d%H%M%S').trim()
                    env.RELEASE_ID = "${ts}-b${env.BUILD_NUMBER}-${sha}"
                }
            }
        }

        stage('Determine Environment') {
            steps {
                script {
                    def branch = env.BRANCH_NAME ?: (env.GIT_BRANCH ? env.GIT_BRANCH.replaceFirst('^origin/', '').replaceFirst('^refs/heads/', '') : 'development')
                    def isProduction = (branch == 'main')
                    env.DEPLOY_BRANCH = branch
                    env.DEPLOY_ENV = isProduction ? 'production' : 'development'
                    env.TARGET_SERVER = isProduction ? env.PROD_SERVER : env.DEV_SERVER
                    // production backs up the database before migrating
                    env.ACTIVATE_FLAGS = isProduction ? '--backup-db' : ''
                    currentBuild.description = params.ACTION == 'rollback' ? "rollback ${env.DEPLOY_ENV}" : "${env.RELEASE_ID} -> ${env.DEPLOY_ENV}"

                    echo "=========================================="
                    echo " Repository      : Access-Control (Monorepo)"
                    echo " Branch Detected : ${branch}"
                    echo " Action          : ${params.ACTION}"
                    echo " Target Env      : ${env.DEPLOY_ENV}"
                    echo " Target Server   : ${env.TARGET_SERVER}"
                    echo " Deploy Path     : ${env.DEPLOY_PATH}"
                    echo " Release         : ${env.RELEASE_ID}"
                    echo "=========================================="
                }
            }
        }

        // before npm ci, so only the repo's own files are scanned (.gitleaks.toml lists the known false positives)
        stage('Secret scan') {
            when { expression { params.ACTION != 'rollback' } }
            steps {
                withEnv(["GITLEAKS_VERSION=${GITLEAKS_VERSION}", "GITLEAKS_SHA256=${GITLEAKS_SHA256}"]) {
                    sh '''#!/bin/bash
                        set -euo pipefail
                        dir="${WORKSPACE_TMP:-$(mktemp -d)}/gitleaks-$GITLEAKS_VERSION"
                        f="gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
                        if [[ ! -x $dir/gitleaks ]]; then
                            mkdir -p "$dir"
                            curl -sSfL -o "$dir/$f" "https://github.com/gitleaks/gitleaks/releases/download/v$GITLEAKS_VERSION/$f"
                            echo "$GITLEAKS_SHA256  $dir/$f" | sha256sum -c -
                            tar -xzf "$dir/$f" -C "$dir" gitleaks
                        fi
                        "$dir/gitleaks" dir --redact --no-banner --exit-code 1 .
                    '''
                }
            }
        }

        stage('Backend check') {
            when { expression { params.ACTION != 'rollback' } }
            steps {
                // syntax only: dependencies are installed on the server, inside the release
                sh 'find backend/src backend/migrations backend/scripts -name "*.js" -print0 | xargs -0 -n 50 node --check'
            }
        }

        stage('Frontend') {
            when { expression { params.ACTION != 'rollback' } }
            steps {
                dir('frontend') {
                    // no fallback to npm install: a lockfile out of step with package.json fails here
                    sh 'npm ci --no-audit --no-fund'
                    sh 'npm run lint'
                    sh 'VITE_API_URL=/api npm run build'
                }
            }
        }

        stage('Package') {
            when { expression { params.ACTION != 'rollback' } }
            steps {
                sh '''#!/bin/bash
                    set -euo pipefail
                    test -f frontend/dist/index.html
                    tgz="access-control-$RELEASE_ID.tgz"
                    tar -czf "$tgz" --exclude='backend/node_modules' --exclude='backend/.env' --exclude='backend/logs' \
                        backend frontend/dist deploy
                    sha256sum "$tgz" > "$tgz.sha256"
                    cat "$tgz.sha256"
                '''
            }
        }

        stage('Deploy') {
            when { expression { params.ACTION != 'rollback' } }
            steps {
                script {
                    withDeployShell {
                        sh '''#!/bin/bash
                            set -euo pipefail
                            ssh_opts=(-o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$KNOWN_HOSTS")
                            tgz="access-control-$RELEASE_ID.tgz"
                            ssh "${ssh_opts[@]}" "$TARGET_SERVER" "mkdir -p '$DEPLOY_PATH/incoming' '$DEPLOY_PATH/releases'"
                            scp "${ssh_opts[@]}" "$tgz" "$tgz.sha256" "$TARGET_SERVER:$DEPLOY_PATH/incoming/"
                            # ACTIVATE_FLAGS is --backup-db on production; Jenkins drops an empty env var, so it may be unset
                            # shellcheck disable=SC2086
                            ssh "${ssh_opts[@]}" "$TARGET_SERVER" bash -s -- "$DEPLOY_PATH" "$DEPLOY_PATH/incoming/$tgz" ${ACTIVATE_FLAGS:-} < deploy/activate.sh | tee activate.log
                            site=$(sed -n 's/^site: //p' activate.log | tail -1)
                            [[ $site =~ ^https://[a-z0-9.-]+$ ]] || { echo "activate.sh did not report the site" >&2; exit 1; }

                            # the server checked through its own nginx; now check what users reach on the public address
                            want=$(cat frontend/dist/index.html)
                            asset=$(grep -oE '/assets/index-[^"]+\\.js' frontend/dist/index.html | head -1)
                            public_ok() {
                                [[ $(curl -sf --max-time 10 -H 'Cache-Control: no-cache' "$site/") == "$want" ]] || return 1
                                curl -sf --max-time 10 -o /dev/null "$site$asset" || return 1
                                curl -sf --max-time 10 "$site/api/health" | grep -q '"status":"ok"'
                            }
                            for _ in 1 2 3 4 5 6; do public_ok && { echo "public check ok on $site"; exit 0; }; sleep 5; done
                            echo "public check FAILED on $site; putting the previous release back" >&2
                            ssh "${ssh_opts[@]}" "$TARGET_SERVER" bash -s -- "$DEPLOY_PATH" < deploy/rollback.sh || echo "rollback failed too; check the server" >&2
                            exit 1
                        '''
                    }
                }
            }
        }

        stage('Rollback') {
            when { expression { params.ACTION == 'rollback' } }
            steps {
                script {
                    def to = params.ROLLBACK_TO ?: ''
                    if (to && !(to ==~ RELEASE_ID_PATTERN)) { error("'${to}' is not a release id") }
                    withEnv(["ROLLBACK_TO=${to}"]) {
                        withDeployShell {
                            sh '''#!/bin/bash
                                set -euo pipefail
                                ssh_opts=(-o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$KNOWN_HOSTS")
                                # shellcheck disable=SC2086 # empty or a validated id
                                ssh "${ssh_opts[@]}" "$TARGET_SERVER" bash -s -- "$DEPLOY_PATH" ${ROLLBACK_TO:-} < deploy/rollback.sh
                            '''
                        }
                    }
                }
            }
        }
    }

    post {
        success {
            echo "✅ Access-Control ${params.ACTION} ${env.RELEASE_ID ?: ''} succeeded on ${env.DEPLOY_ENV} (${env.TARGET_SERVER})"
        }
        failure {
            echo "❌ Access-Control ${params.ACTION} ${env.RELEASE_ID ?: ''} FAILED on ${env.DEPLOY_ENV ?: 'unknown'} (branch ${env.DEPLOY_BRANCH ?: 'unknown'})"
        }
        always {
            deleteDir()
        }
    }
}

// ssh only to a server whose host key is pinned (the same file the ffesti pipelines use)
def withDeployShell(Closure body) {
    sshagent([env.SSH_CREDS]) {
        withCredentials([file(credentialsId: 'ffesti-known-hosts', variable: 'KNOWN_HOSTS')]) {
            body()
        }
    }
}
