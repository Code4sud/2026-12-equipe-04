#!/bin/bash
cd /home/archivist/Repositories/2026-12-equipe-04/frontend-temp || exit 3
LOG=/home/archivist/Repositories/2026-12-equipe-04/_vite_run.txt
pkill -f "vite.*5173" 2>/dev/null
sleep 1
nohup npx vite --host 0.0.0.0 --port 5173 --strictPort > "$LOG" 2>&1 &
echo "pid=$!" > /tmp/vite_pid.txt
sleep 6
cat "$LOG" | tail -20
curl -s -o /dev/null -w "root=%{http_code}\n" http://127.0.0.1:5173/
curl -s -o /dev/null -w "api_proxy=%{http_code}\n" http://127.0.0.1:5173/api/health
