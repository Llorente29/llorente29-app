#!/usr/bin/env bash
# scripts/e2e/por-fichero.sh — las pruebas de un trozo, FICHERO A FICHERO, cada
# uno con la barrera de staging cogida solo mientras corre (V03, respuesta 6,
# 26/10).
#
#   por-fichero.sh <lista> [trozo]
#
# <lista>: un fichero de tests/e2e por línea (lo que da trozos.mjs reparto).
#
# POR QUÉ. Hasta hoy la e2e cogía la barrera de migrar para TODO el job: una
# entera de hora y media dejaba a aplicar-staging-conta esperando 40 min y
# rindiéndose, y mientras esperaba ninguna e2e nueva podía empezar. Ahora:
#   · cada fichero coge la barrera COMPARTIDA (carril.sh barrera-entrar) antes
#     de empezar y la suelta al acabar;
#   · si alguien espera para aplicar, el fichero siguiente espera a que acabe
#     de aplicar (lo apunta) y luego sigue: la aplicación entra entre dos
#     ficheros, nunca en mitad de uno.
#
# CÓMO. El servidor de la app (vite preview) se arranca una vez y lo reusan
# todos (E2E_SERVIDOR_FUERA=1 en playwright.config.ts). Cada fichero deja:
#   · su informe para juntar en blob-report/trozo-<T>-<NNN>.zip (el job
#     «entera» los junta con los de los demás trozos);
#   · sus trazas en test-results/<NNN> (Playwright vacía su carpeta al
#     empezar: con una sola, cada fichero borraría lo del anterior).
# Al final, el informe HTML del trozo con todos (playwright-report) y, en
# $RUNNER_TEMP/por-fichero.tsv y en el resumen del run, cuánto esperó cada
# fichero a la barrera y cuánto tardó.
#
# Sale en rojo si falló algún fichero (o no pudo coger la barrera); sigue con
# los demás igualmente, como haría Playwright con la lista entera.
#
# SI PIERDE EL CARRIL, PARA (06/12). Antes de cada fichero pregunta a
# carril.sh comprobar si el carril sigue siendo suyo. Si ya es de otro (el
# 06/12 otra e2e lo cogió, lo borró y le cambió las claves, y este trozo siguió
# dando 522 «No se pudo entrar … HTTP 400»), o staging lleva demasiado sin
# contestar, no corre nada más: los que quedan salen como «sin correr» y el
# trozo, en rojo con el motivo.
#
# FUERA DE LA ZONA, EL TIEMPO NO BLOQUEA (Julio, 26/10). En la e2e de un push
# (E2E_ZONA=1), un fichero que no es de la zona del PR (E2E_PROPIAS: la carpeta
# de la rama, las que cambia el PR…; las demás son el juego común y la rápida
# de pantallas) y que falla SOLO por tiempo no pone el trozo en rojo: se apunta
# como aviso en el run y en el resumen, y lo mira la entera de la noche. «Por
# tiempo» es lo que dice Playwright cuando se acaba una espera sin encontrar
# lo que busca: «Test timeout of …», «Timeout … exceeded», «TimeoutError» o
# «element(s) not found». Un fallo que ve otra cosa (un texto distinto, un
# error de la página) bloquea siempre, y en un fichero de la zona, todo bloquea.
#
# LO QUE HABÍA EN PANTALLA (Q03, 18/11). Las sesiones leen el registro pero no
# pueden bajar los artefactos. De cada prueba que falla, el reporter
# scripts/e2e/reporter-pantalla.mjs deja qué esperaba, lo que había en
# pantalla (el árbol de la página de error-context.md), lo que contestó la base
# con un 4xx o un 5xx y los errores de la página. Aquí se saca al registro
# justo después del grupo plegado de su fichero, y al resumen del run, al final.
# Con tope por prueba y por run (pantalla.mjs, TOPES); lo que se corta, se dice.
set -uo pipefail

LISTA=${1:?uso: por-fichero.sh <lista> [trozo]}
TROZO=${2:-${TROZO:-1}}
AQUI=$(cd "$(dirname "$0")" && pwd)
CARRIL=${CARRIL:-$AQUI/carril.sh}
PLAYWRIGHT=${PLAYWRIGHT:-npx playwright}
SERVIDOR=${E2E_SERVIDOR:-npx vite preview --port 4173 --strictPort --host 127.0.0.1}
URL=${E2E_URL:-http://127.0.0.1:4173}
TSV=${POR_FICHERO_TSV:-${RUNNER_TEMP:-/tmp}/por-fichero.tsv}
RESUMEN=${GITHUB_STEP_SUMMARY:-/dev/null}
CARRIL_DIR=${CARRIL_DIR:-${RUNNER_TEMP:-/tmp}/carril}
export CARRIL_DIR
TMP=${RUNNER_TEMP:-/tmp}
export PANTALLA_ESTADO="$TMP/pantalla-estado.json" PANTALLA_RESUMEN="$TMP/pantalla-resumen.md"
rm -f "$PANTALLA_ESTADO" "$PANTALLA_RESUMEN"

mapfile -t FICHEROS < <(grep -v '^[[:space:]]*$' "$LISTA")
if [ "${#FICHEROS[@]}" = 0 ]; then echo "A este trozo no le toca ningún fichero."; exit 0; fi

# El servidor, una vez para todos.
SPID=
if [ -z "${E2E_SIN_SERVIDOR:-}" ]; then
  $SERVIDOR > "${RUNNER_TEMP:-/tmp}/servidor.log" 2>&1 &
  SPID=$!
  for _ in $(seq 120); do curl -fsS -o /dev/null "$URL" 2>/dev/null && break; sleep 0.5; done
  curl -fsS -o /dev/null "$URL" || { echo "::error::El servidor de la app no ha arrancado en 60 s:"; cat "${RUNNER_TEMP:-/tmp}/servidor.log"; exit 1; }
fi
# Si se corta a mitad de un fichero (cancelado), la barrera se suelta igual.
DENTRO=0
parar() {
  [ "$DENTRO" = 1 ] && { "$CARRIL" barrera-salir > /dev/null 2>&1 || true; }
  [ -n "$SPID" ] && kill "$SPID" 2>/dev/null || true
}
trap parar EXIT

mkdir -p blob-report test-results
printf 'fichero\tespera_s\tduracion_s\tresultado\n' > "$TSV"
fallos=0 i=0 avisos=0
# ¿Es de la zona del PR? Fuera del push (a mano, la noche) todo es de la zona.
propia() {
  [ "${E2E_ZONA:-0}" = 1 ] || return 0
  local p
  for p in ${E2E_PROPIAS:-}; do { [ "$1" = "$p" ] || [[ "$1" == "$p/"* ]]; } && return 0; done
  return 1
}
POR_TIEMPO='Test timeout of [0-9]+ms exceeded|Timeout [0-9]+ms exceeded|TimeoutError|element\(s\) not found'
# Lo que no es tiempo: otra cosa que se ve y no cuadra (un texto, un número) o un error de la página.
NO_TIEMPO='Expected( string| pattern| value)?: |Received string: |\[error de la página\]'
parado=
for f in "${FICHEROS[@]}"; do
  i=$((i + 1)); n=$(printf '%03d' "$i")
  if [ -n "$parado" ]; then
    printf '%s\t0\t0\tsin correr: %s\n' "$f" "$parado" >> "$TSV"; continue
  fi
  if ! "$CARRIL" comprobar; then
    parado='el carril ya no era de este trozo (o staging no contestaba)'
    printf '%s\t0\t0\tsin correr: %s\n' "$f" "$parado" >> "$TSV"
    fallos=$((fallos + 1)); continue
  fi
  echo "::group::[$i/${#FICHEROS[@]}] $f"
  rm -f "$CARRIL_DIR/barrera.espera"
  if ! BARRERA_QUE="$f" "$CARRIL" barrera-entrar; then
    # Lo que esperó de verdad (antes ponía siempre «20m», aunque fallara al momento).
    printf '%s\t%s\t0\tsin barrera\n' "$f" "$(cat "$CARRIL_DIR/barrera.espera" 2>/dev/null || echo '?')" >> "$TSV"
    fallos=$((fallos + 1)); echo "::endgroup::"; continue
  fi
  DENTRO=1
  espera=$(cat "$CARRIL_DIR/barrera.espera" 2>/dev/null || echo 0)
  t0=$(date +%s)
  E2E_SERVIDOR_FUERA=1 E2E_SALIDA="test-results/$n" \
    PLAYWRIGHT_BLOB_OUTPUT_FILE="blob-report/trozo-$TROZO-$n.zip" PWTEST_BLOB_DO_NOT_REMOVE=1 \
    PANTALLA_REGISTRO="$TMP/pantalla-$n.txt" \
    $PLAYWRIGHT test "$f" --reporter="list,github,blob,$AQUI/reporter-pantalla.mjs" 2>&1 | tee "${RUNNER_TEMP:-/tmp}/salida-$n.txt"
  r=${PIPESTATUS[0]}
  "$CARRIL" barrera-salir; DENTRO=0
  dur=$(( $(date +%s) - t0 ))
  salida="${RUNNER_TEMP:-/tmp}/salida-$n.txt"
  if [ "$r" = 0 ]; then res=verde
  elif ! propia "$f" && grep -Eq "$POR_TIEMPO" "$salida" && ! grep -Eq "$NO_TIEMPO" "$salida"; then
    res='por tiempo, fuera de la zona: no bloquea'; avisos=$((avisos + 1))
    echo "::warning title=Fuera de la zona, por tiempo::$f falla por tiempo y no es de la zona del PR: no bloquea fusionar. Lo mira la entera de la noche."
  else res=rojo; fallos=$((fallos + 1)); fi
  printf '%s\t%s\t%s\t%s\n' "$f" "$espera" "$dur" "$res" >> "$TSV"
  echo "::endgroup::"
  echo "[$i/${#FICHEROS[@]}] $f: $res en $dur s (esperó $espera s a la barrera)."
  # Fuera del grupo: lo que había en pantalla en cada prueba que falló.
  if [ -s "$TMP/pantalla-$n.txt" ]; then echo; cat "$TMP/pantalla-$n.txt"; fi
done

# El informe HTML del trozo, con todos los ficheros.
if ls blob-report/*.zip > /dev/null 2>&1; then
  $PLAYWRIGHT merge-reports --reporter html blob-report > /dev/null 2>&1 || echo "::warning::No he podido juntar el informe HTML del trozo."
fi

python3 - "$TSV" <<'PY' | tee -a "$RESUMEN"
import sys, csv
filas = list(csv.DictReader(open(sys.argv[1]), delimiter='\t'))
num = lambda v: int(v) if v.isdigit() else 0
esperas = [num(f['espera_s']) for f in filas]
print(f"### Trozo fichero a fichero: {len(filas)} ficheros, {sum(f['resultado'] == 'verde' for f in filas)} en verde")
fuera = [f['fichero'] for f in filas if f['resultado'].startswith('por tiempo')]
if fuera:
    print()
    print(f"**Por tiempo y fuera de la zona del PR (no bloquean; los mira la entera de la noche):** {', '.join(fuera)}")
print()
print(f"Espera a la barrera (se estaba aplicando algo a staging): total {sum(esperas)} s, la mayor {max(esperas, default=0)} s.")
print()
print('| fichero | espera (s) | tarda (s) | resultado |')
print('|---|---:|---:|---|')
for f in filas:
    print(f"| {f['fichero']} | {f['espera_s']} | {f['duracion_s']} | {f['resultado']} |")
PY

# Lo que había en pantalla en cada prueba que falló, plegado, en el resumen del run.
if [ -s "$PANTALLA_RESUMEN" ]; then
  {
    echo
    echo "### Lo que había en pantalla cuando falló"
    echo
    echo "Cada prueba, con lo que esperaba; al abrirla, lo que había en pantalla, lo que contestó la base y los errores de la página. Entero, en el registro del job."
    echo
    cat "$PANTALLA_RESUMEN"
    python3 -c 'import json,sys; e=json.load(open(sys.argv[1])); n=e.get("cortadas",0); print(f"… y {n} pruebas más sin su pantalla (tope del run); están en el artefacto «playwright-report».") if n else None' "$PANTALLA_ESTADO" 2>/dev/null || true
  } >> "$RESUMEN"
fi

# Las esperas, también como aviso del run: se ven en su portada y por la API.
python3 - "$TSV" <<'PY2'
import sys, csv
filas = list(csv.DictReader(open(sys.argv[1]), delimiter='\t'))
num = lambda v: int(v) if v.isdigit() else 0
mayor = max(filas, key=lambda f: num(f['espera_s']), default=None)
total = sum(num(f['espera_s']) for f in filas)
detalle = '; '.join(f"{f['fichero'].removeprefix('tests/e2e/')} {f['espera_s']} s" for f in filas if num(f['espera_s']) >= 5)
print(f"::notice title=Esperas a la barrera::{len(filas)} ficheros, total {total} s, la mayor {mayor['espera_s'] if mayor else 0} s{' (' + detalle + ')' if detalle else ''}.")
PY2
if [ -n "$parado" ]; then
  echo "::error::Parado antes de acabar: $parado. $(grep -c $'\tsin correr: ' "$TSV") de ${#FICHEROS[@]} ficheros sin correr; lo que falló antes puede ser por lo mismo. Hay que relanzar la e2e."
  exit 1
fi
if [ "$fallos" -gt 0 ]; then echo "::error::$fallos de ${#FICHEROS[@]} ficheros en rojo."; exit 1; fi
if [ "$avisos" -gt 0 ]; then echo "$avisos fuera de la zona por tiempo: apuntados, no bloquean."; fi
echo "Los ${#FICHEROS[@]} ficheros en verde."
