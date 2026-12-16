#!/bin/bash
# 双击即可启动本地预览（macOS）
cd "$(dirname "$0")"
PORT=8000
echo "🪑 逛店手账已启动： http://localhost:$PORT  （关闭此窗口即停止）"
(sleep 1 && open "http://localhost:$PORT") &
python3 -m http.server $PORT
