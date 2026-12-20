#!/bin/sh
set -eu

# 當前檔案：準備同步資料庫掛載目錄，然後以非 root 使用者執行服務。
chown node:node /app/data
exec su-exec node node /app/dist/node.js
