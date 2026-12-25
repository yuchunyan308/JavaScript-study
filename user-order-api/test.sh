#!/usr/bin/env bash
# 完整流程测试：创建用户 -> 创建订单 -> 查询关联数据
# 用法: ./test.sh [BASE_URL]    默认 http://localhost:8080
BASE="${1:-http://localhost:8080}"
J='Content-Type: application/json'

pp() { if command -v jq >/dev/null 2>&1; then jq .; else cat; fi; }
step() { printf '\n\033[1;36m== %s ==\033[0m\n' "$1"; }

step "1. 创建用户 Alice / Bob（带随机后缀，可重复执行）"
SUF=$RANDOM
curl -s -X POST "$BASE/users" -H "$J" -d "{\"name\":\"Alice\",\"email\":\"alice$SUF@example.com\"}" | tee /tmp/_alice.json | pp
curl -s -X POST "$BASE/users" -H "$J" -d "{\"name\":\"Bob\",\"email\":\"bob$SUF@example.com\"}" | pp

ALICE_ID=$(sed -n 's/.*"id":\([0-9]*\).*/\1/p' /tmp/_alice.json | head -1)
rm -f /tmp/_alice.json

step "2. 邮箱重复 -> 期望 409"
curl -s -X POST "$BASE/users" -H "$J" -d "{\"name\":\"Alice2\",\"email\":\"alice$SUF@example.com\"}" | pp

step "3. 用户列表"
curl -s "$BASE/users" | pp

step "4. 为 Alice(id=$ALICE_ID) 创建两笔订单"
curl -s -X POST "$BASE/orders" -H "$J" -d "{\"user_id\":$ALICE_ID,\"amount\":199.99,\"status\":\"paid\"}" | pp
curl -s -X POST "$BASE/orders" -H "$J" -d "{\"user_id\":$ALICE_ID,\"amount\":88.00}" | pp

step "5. 用户不存在 -> 期望 404"
curl -s -X POST "$BASE/orders" -H "$J" -d '{"user_id":999999,"amount":100}' | pp

step "6. 金额非法 -> 期望 400"
curl -s -X POST "$BASE/orders" -H "$J" -d "{\"user_id\":$ALICE_ID,\"amount\":-50}" | pp

step "7. JSON 格式错误 -> 期望 400"
curl -s -X POST "$BASE/orders" -H "$J" -d '{bad json' | pp

step "8. 用户详情（级联订单）"
curl -s "$BASE/users/$ALICE_ID" | pp

step "9. 用户不存在 -> 期望 404"
curl -s "$BASE/users/999999" | pp

step "10. 订单列表 / 按 user_id 筛选"
curl -s "$BASE/orders" | pp
curl -s "$BASE/orders?user_id=$ALICE_ID" | pp
