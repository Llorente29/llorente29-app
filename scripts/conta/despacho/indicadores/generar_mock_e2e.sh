#!/usr/bin/env bash
# scripts/conta/despacho/indicadores/generar_mock_e2e.sh
#
# IND0 · Rehace las respuestas que sirve la e2e de Dirección › Indicadores desde la función de verdad, en la base local
# (scripts/staging/base-local.sh, con la 1215 puesta). Ver mock_e2e.sql. Uso:
#   PGHOST=… PGUSER=… scripts/conta/despacho/indicadores/generar_mock_e2e.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
DEST=tests/e2e/conta/crm/indicadores-datos
mkdir -p "$DEST"
psql -d "${BASE:-staging_local}" -q -At -f scripts/conta/despacho/indicadores/mock_e2e.sql | python3 -c '
import sys, json
txt = sys.stdin.read()
partes = [p for p in txt.split("\n") if p]
actual, buf, salida = None, [], {}
for linea in txt.splitlines():
    if "|" in linea and linea.split("|", 1)[0] in ("panel", "panel-coste", "sin-historia") and linea.split("|", 1)[1].startswith("{"):
        if actual: salida[actual] = "\n".join(buf)
        actual, buf = linea.split("|", 1)[0], [linea.split("|", 1)[1]]
    elif actual:
        buf.append(linea)
if actual: salida[actual] = "\n".join(buf)
for n, j in salida.items():
    obj = json.loads(j)
    open(f"'"$DEST"'/{n}.json", "w").write(json.dumps(obj, ensure_ascii=False, indent=1) + "\n")
    print(n, "ok")
'
