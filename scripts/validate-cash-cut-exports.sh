#!/bin/sh
set -eu
script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
project_dir=$(dirname -- "$script_dir")
command -v pdftotext >/dev/null
python3 -c 'import openpyxl' >/dev/null
node "$script_dir/fixtures/generate-cash-cut-exports.mjs"
python3 "$script_dir/validate-cash-cut-exports.py" "$project_dir/artifacts"
