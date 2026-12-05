#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

echo "Đang sao lưu PostgreSQL..."
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-pdfviet}" "${POSTGRES_DB:-pdfviet_pro}" \
  | gzip > "${BACKUP_DIR}/postgres_${TIMESTAMP}.sql.gz"

echo "Đã tạo bản sao lưu: ${BACKUP_DIR}/postgres_${TIMESTAMP}.sql.gz"
