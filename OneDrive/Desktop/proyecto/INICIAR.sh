#!/usr/bin/env bash
cd "$(dirname "$0")"
docker compose down
docker compose up -d --build || exit 1
sleep 8
echo "Claves temporales (guárdalas):"
sleep 5; docker compose logs --no-color
echo "Listo: http://localhost:8080"
