#!/bin/sh
# 平台部署的单端口启动入口：构建前端、初始化数据库、启动服务。
set -e

cd "$(dirname "$0")/.."

# 前端登录页预填密码来自构建期环境变量，与 seed 密码保持一致。
VITE_SEED_PASSWORD=DemoPass2026 npm run build --workspace frontend

# 演示环境的 JWT 密钥在每次启动时随机生成，不写入仓库，也不出现在部署命令中。
JWT_SECRET="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"
export JWT_SECRET

export NODE_ENV=production
export DEV_VERIFY_CODE_MODE=console
export DATABASE_PATH=./data/app.db
export SEED_PASSWORD=DemoPass2026

npx tsx backend/src/seed.ts
exec npx tsx backend/src/server.ts
