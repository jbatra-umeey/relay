#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bin="${LLAMA_SERVER:-llama-server}"
command -v "$bin" >/dev/null || { echo "Install llama.cpp with llama-server on PATH or set LLAMA_SERVER." >&2; exit 1; }
node -e 'if (+process.versions.node.split(".")[0]<24) throw Error("Use Node 24+")'
mkdir -p .models
model="${GGUF:-.models/qwen.gguf}"
if [[ -z "${GGUF:-}" ]]; then
  if [[ ! -f "$model" ]]; then
    curl -fL --retry 3 https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf -o "$model.part"
    mv "$model.part" "$model"
  fi
  node --input-type=module - "$model" <<'JS'
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
const hash=createHash('sha256');
for await (const chunk of createReadStream(process.argv[2])) hash.update(chunk);
if(hash.digest('hex')!=='1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32')
  throw Error('Unexpected model digest. Remove .models/qwen.gguf and retry.');
JS
fi
export MODEL="${MODEL:-relay}"
export BASE_URL=http://127.0.0.1:8081/v1
"$bin" -m "$model" -a "$MODEL" -np 2 -c 4096 -t "${THREADS:-4}" --host 127.0.0.1 --port 8081 >.models/server.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..120}; do
  kill -0 "$pid" 2>/dev/null || { tail .models/server.log; exit 1; }
  if curl --noproxy '*' -fs http://127.0.0.1:8081/health >/dev/null; then
    case "${1:-start}" in
      demo) node demo.js ;;
      start) node server.js ;;
      *) echo 'Usage: bash local.sh [start|demo]'; exit 1 ;;
    esac
    exit 0
  fi
  sleep 1
done
echo 'Model startup timeout. Inspect .models/server.log.' >&2
exit 1
