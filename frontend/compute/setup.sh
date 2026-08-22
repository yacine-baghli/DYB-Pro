#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
if ! command -v micromamba >/dev/null 2>&1; then
  echo "micromamba is required. On macOS: brew install micromamba" >&2
  exit 1
fi

mkdir -p "$ROOT/.compute"
MAMBA_ROOT_PREFIX="$ROOT/.compute/mamba" micromamba create \
  -y \
  -p "$ROOT/.compute/env" \
  -f "$ROOT/compute/environment.yml"

echo "Local molecular-compute environment is ready at $ROOT/.compute/env"
