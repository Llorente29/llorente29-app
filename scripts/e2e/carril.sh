#!/usr/bin/env bash
# scripts/e2e/carril.sh — cada e2e con sus propias cuentas (W02, paso 1c).
#
#   carril.sh coger          coge un carril libre (espera su turno si están todos
#                            cogidos) y deja su número en $CARRIL_DIR/numero
#   carril.sh barrera-entrar no deja migrar staging mientras dura: lo coge cada
#                            fichero de pruebas antes de empezar, y el clon
#   carril.sh barrera-salir  lo suelta (al acabar el fichero, pase lo que pase)
#   carril.sh clonar         copia la plantilla de prueba en ese carril (y le pone
#                            a sus usuarios la contraseña de un solo uso)
#   carril.sh borrar         borra lo del carril (también lo que dejó un run
#                            cortado que usó el mismo número)
#   carril.sh comprobar      ¿sigue siendo mío el carril? Lo pregunta por-fichero.sh
#                            antes de cada fichero: si lo ha perdido, rojo y para
#   carril.sh soltar         borra y suelta (pase lo que pase: if: always()); si
#                            el carril ya no es suyo, no lo borra
#   carril.sh plantilla-coger   TRANSICIÓN: espera a que ninguna e2e de las de
#                            antes (e2e.cerrojo) esté escribiendo en la plantilla
#                            y coge ese cerrojo para el rato del clon
#   carril.sh plantilla-soltar  lo suelta (clonar lo hace al acabar; soltar, siempre)
#   carril.sh migrar-coger   aplicar-staging-conta: espera a que acaben los
#                            ficheros de prueba en marcha y no deja empezar
#                            ninguno mientras aplica
#   carril.sh migrar-soltar  lo suelta
#   carril.sh ensayo [N]     clona en N (4001 por defecto) DENTRO de una
#                            transacción que se deshace: lo que tarda y cuánto copia
#
# Entorno: DB_URL; CARRIL_DIR (por defecto $RUNNER_TEMP/carril); CARRIL_YO (quién:
# «run 123 · trozo 2/4 · conta/b02…», sale en pg_stat_activity); CLAVE_PRUEBAS
# (clonar). Opcionales: PSQL, CARRIL_MAX (2), y lo que espera cada uno, en
# minutos: CARRIL_ESPERA_MIN (55: a que quede un carril libre), CARRIL_BARRERA_MIN
# (20: un fichero, a que acabe de aplicarse algo) y CARRIL_MIGRAR_MIN (15: la
# aplicación, a que acaben los ficheros en marcha). Nadie espera para siempre:
# al acabarse su espera falla en rojo diciendo quién tiene lo que esperaba.
#
# EL TOPE (W02, 17/10). CARRIL_MAX es cuántos trozos corren A LA VEZ en todo
# staging, de todas las ramas. Con 4 a la vez la Micro se satura (ocupación
# p95 2.312 ms/s contra 578 con 2; run 484) y las pruebas caen por tiempo, cada
# vuelta unas. El que llega con los carriles cogidos espera su turno. Va escrito
# en el workflow (26/12: con la variable E2E_CARRILES en 4, la base se reiniciaba
# de 3 a 8 veces cada mañana; ver EL TOPE en e2e-staging-conta.yml).
#
# CÓMO SE CIERRA.
#   · El CARRIL (06/12): es de quien está en e2e_carril.dueno
#     (scripts/e2e/carril/dueno.sql), con su token, su latido y el id de su job
#     en GitHub. Además coge el cerrojo consultivo (4203, N) en un psql en
#     segundo plano (un «guardián»): lo miran las ramas que aún no tienen la
#     tabla. Un VIGILANTE late cada CARRIL_LATIDO_S y, si el guardián ha perdido
#     su conexión (staging se cae), lo rehace.
#     Por qué no solo el cerrojo: el 06/12 staging dejó de contestar 13 min
#     (HTTP 504/520/521), la conexión del guardián del carril 1 se cayó con él,
#     el cerrojo se fue sin avisar y, 20 min después, otra e2e cogió el carril
#     1, lo borró y le cambió las claves; el trozo que lo tenía siguió y dio
#     cientos de «No se pudo entrar … HTTP 400» que no eran del PR.
#     Ahora: (a) antes de cada fichero, por-fichero.sh pregunta «comprobar»: si
#     el carril ya es de otro (o su cerrojo lo tiene otro), el trozo para en
#     rojo diciendo de quién es, sin correr lo que queda (y al soltar no lo
#     borra); si staging no contesta, espera hasta CARRIL_SIN_CONTACTO_MIN y
#     entonces para, también en rojo y diciéndolo. (b) Una fila que no late NO
#     libera el carril: quien quiere cogerlo pregunta a GitHub si el job dueño
#     sigue en marcha, y si sigue no lo toca (si GitHub no contesta, espera
#     CARRIL_HUERFANO_MIN, más que el tope de un trozo).
#   · La BARRERA (Respuesta 4 al V04, 27/10): una RESERVA con latido en
#     e2e_carril.barrera (scripts/e2e/carril/barrera.sql), no un cerrojo sujeto
#     por una conexión. «lee» la reserva cada fichero de pruebas mientras corre
#     (y el clon, y el borrado); «migra», quien aplica a staging. Un «lee» nuevo
#     no entra si alguien quiere migrar: no se cuela nadie, y quien migra entra
#     en cuanto acaban los ficheros en marcha.
#     Cada reserva late cada CARRIL_LATIDO_S (15 s) desde un proceso aparte. Si
#     ese proceso muere (el runner, el job, un kill), deja de latir y la
#     reserva caduca sola a los CARRIL_CADUCA_S (60 s): el siguiente entra en
#     menos de 2 minutos. Y quien espera ve siempre quién la tiene, con su latido.
#     Por qué no el cerrojo (4202, 0) de antes: con el pooler de Supabase, la
#     sesión que lo sujetaba podía seguir viva en el servidor con el cliente
#     muerto, o morir sin decir nada; la noche del 27/10 (entera 969) dos
#     ficheros se quedaron sin barrera y el que esperaba leía «La tienen: nadie».
#
# LA COLA (V03, respuesta 6, 26/10). Hasta hoy la e2e cogía (4202,0) para TODO
# el job: una entera de hora y media dejaba a la aplicación esperando 40 min y
# rindiéndose, y mientras esperaba ninguna e2e nueva podía entrar. C y D
# estuvieron casi 3 horas parados. Ahora la barrera es por FICHERO
# (scripts/e2e/por-fichero.sh): la aplicación espera, como mucho, a que acabe
# el fichero más largo en marcha (unos 5,5 min), entra, y los ficheros
# siguientes continúan. Nunca se aplica nada en mitad de un fichero.
#
# Por qué no el cerrojo de antes (e2e.cerrojo): aquel ponía en fila TODAS las
# e2e porque compartían las cuentas A y B. Con un carril cada una, solo hace
# falta esperar mientras se aplica algo a staging (mediana 0,6 min).
#
# LA TRANSICIÓN (mientras quede una rama con la e2e de antes). La e2e de antes
# no tiene carril: corre en las cuentas de la plantilla y ESCRIBE en ellas,
# cogiendo e2e.cerrojo para toda su duración. El clon las lee. Para no copiar
# una plantilla a medio escribir, el carril coge también e2e.cerrojo, solo
# desde que acaba de esperar hasta que termina el clon (segundos), con
# caducidad corta. Orden siempre el mismo —primero la barrera (4202,0),
# luego e2e.cerrojo— en el clon y en aplicar-staging-conta: así no hay
# abrazo mortal.
# Cuando no quede ninguna rama vieja, CARRIL_CERROJO_VIEJO=0 lo apaga.
set -euo pipefail

PSQL=${PSQL:-/usr/lib/postgresql/17/bin/psql}
AQUI=$(cd "$(dirname "$0")" && pwd)
SQL="$AQUI/carril"
CARRIL_DIR=${CARRIL_DIR:-${RUNNER_TEMP:-/tmp}/carril}
ESPERA_MIN=${CARRIL_ESPERA_MIN:-15}
BARRERA_MIN=${CARRIL_BARRERA_MIN:-20}
MIGRAR_MIN=${CARRIL_MIGRAR_MIN:-15}
CADUCA_S=${CARRIL_CADUCA_S:-60}
LATIDO_S=${CARRIL_LATIDO_S:-15}
MAX=${CARRIL_MAX:-2}
# El carril (dueno.sql): una fila sin latir más de esto se pregunta a GitHub;
# si GitHub no sabe, se toca pasado HUERFANO_MIN (más que el tope de un trozo, 180 desde el #1025).
CADUCA_CARRIL_S=${CARRIL_CADUCA_CARRIL_S:-120}
HUERFANO_MIN=${CARRIL_HUERFANO_MIN:-210}
SIN_CONTACTO_MIN=${CARRIL_SIN_CONTACTO_MIN:-10}
COLA_S=${CARRIL_COLA_S:-15}
GH=${CARRIL_GH:-gh}
VIEJO=${CARRIL_CERROJO_VIEJO:-1}
: "${DB_URL:?Falta DB_URL}"
mkdir -p "$CARRIL_DIR"

# psql de un tiro contra staging, con quién es en application_name.
q() { PGAPPNAME="e2e-carril · ${CARRIL_YO:-?}" "$PSQL" "$DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
# Las llamadas CORTAS (dueno, reserva) con tope: si staging cae a mitad de una,
# el psql no vuelve nunca y, dentro de asegurar, se quedaba con el flock cogido
# y colgaba el trozo hasta su tope de 3 h (08/12: así se colgaron la #995 y la
# noche de main del 06/12). Con el tope, la llamada falla y asegurar dice
# «staging no contesta» (2), como cuando no conecta.
Q_MAX_S=${CARRIL_Q_MAX_S:-60}
qc() { timeout --kill-after=5 "$Q_MAX_S" "$PSQL" "$DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

numero() {
  [ -s "$CARRIL_DIR/numero" ] || { echo "::error::No hay carril cogido (falta $CARRIL_DIR/numero)." >&2; exit 1; }
  cat "$CARRIL_DIR/numero"
}

# El psql que mantiene un cerrojo. Cada guardián tiene sus ficheros con su
# nombre ($CARRIL_DIR/<nombre>.{app,log,pid}): el del carril («guardian») vive
# todo el job; el de la barrera («barrera»), lo que dura un fichero. Escribe
# una línea por cosa que pasa en su .log y se queda durmiendo hasta que lo matan.
guardian() {
  local modo=$1 app nombre=${3:-guardian} espera=${4:-$ESPERA_MIN}
  # Solo ASCII y 63 bytes como mucho: lo que cabe en application_name.
  app=$(printf '%s' "$2" | LC_ALL=C tr -cd '\40-\176' | cut -c1-63)
  echo "$app" > "$CARRIL_DIR/$nombre.app"
  : > "$CARRIL_DIR/$nombre.log"
  # Dos horas de latido en tramos de 20 s (ver guardian_uno.sql).
  [ -s "$CARRIL_DIR/latido.sql" ] || for _ in $(seq 360); do echo 'select pg_sleep(20);'; done > "$CARRIL_DIR/latido.sql"
  PGAPPNAME="$app" stdbuf -oL -eL "$PSQL" "$DB_URL" -X -q -A -t -v ON_ERROR_STOP=1 -v espera="${espera}min" -v max="$MAX" -v quien="$app" -v uno="${CARRIL_UNO:-0}" \
    -f "$SQL/guardian_${modo}.sql" -f "$CARRIL_DIR/latido.sql" > "$CARRIL_DIR/$nombre.log" 2>&1 9>&- < /dev/null &
  echo $! > "$CARRIL_DIR/$nombre.pid"
}

# Espera a que el guardián <nombre> diga «$1 …» (o muera, o pasen <max> s si se
# da). Devuelve la línea.
esperar_linea() {
  local que=$1 nombre=${2:-guardian} max=${3:-0} linea pid t0
  pid=$(cat "$CARRIL_DIR/$nombre.pid")
  t0=$(date +%s)
  while :; do
    linea=$(grep -m1 "^$que" "$CARRIL_DIR/$nombre.log" || true)
    [ -n "$linea" ] && { echo "$linea"; return 0; }
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "::error::El guardián «$nombre» se ha parado sin «$que»:" >&2
      cat "$CARRIL_DIR/$nombre.log" >&2
      return 1
    fi
    if [ "$max" -gt 0 ] && [ $(( $(date +%s) - t0 )) -ge "$max" ]; then
      echo "::warning::El guardián «$nombre» no ha dicho «$que» en $max s." >&2
      return 2
    fi
    sleep 1
  done
}

# Quién tiene (o espera) el cerrojo de migrar: para decir a quién se espera.
quien_hay() {
  reserva quien '' '' '' 2>/dev/null | sed -n 's/^hay //p' | sed 's/^nadie$//' || true
}

# ── La barrera: reservas con latido (barrera.sql) ───────────────────────────
# Una llamada corta a barrera.sql: op id quien modo. Escribe lo que dice
# («estado dentro|espera» y «hay …»). Reintenta un fallo de conexión.
reserva() {
  local i out
  for i in 1 2 3; do
    if out=$(PGAPPNAME="e2e-carril · ${CARRIL_YO:-?}" qc -A -t -v op="$1" -v id="$2" -v quien="$3" -v modo="$4" -v caduca="$CADUCA_S" -f "$SQL/barrera.sql" 2>&1); then
      printf '%s\n' "$out"; return 0
    fi
    [ "$i" -lt 3 ] && sleep "$i"
  done
  printf '%s\n' "$out" >&2; return 1
}

# reservar <nombre> <lee|migra> <quién> <minutos>: espera su turno (como mucho
# <minutos>) y, dentro, deja latiendo su reserva. Escribe en
# $CARRIL_DIR/<nombre>.espera los segundos que ha esperado.
reservar() {
  local nombre=$1 modo=$2 quien=$3 min=$4 id t0 out fallos=0 ultimo=''
  soltar_reserva "$nombre"
  id=$(cat /proc/sys/kernel/random/uuid)
  echo "$id" > "$CARRIL_DIR/$nombre.reserva"
  t0=$(date +%s)
  while :; do
    if out=$(reserva entrar "$id" "$quien" "$modo"); then
      fallos=0
      ultimo=$(printf '%s\n' "$out" | sed -n 's/^hay //p')
      printf '%s\n' "$out" | grep -q '^estado dentro' && break
    else
      fallos=$((fallos + 1))
      [ "$fallos" -ge 5 ] && { echo "::error::No se puede hablar con staging para la barrera (5 veces seguidas)." >&2; echo $(( $(date +%s) - t0 )) > "$CARRIL_DIR/$nombre.espera"; rm -f "$CARRIL_DIR/$nombre.reserva"; return 1; }
    fi
    if [ $(( $(date +%s) - t0 )) -ge $(( min * 60 )) ]; then
      echo $(( $(date +%s) - t0 )) > "$CARRIL_DIR/$nombre.espera"
      reserva salir "$id" '' '' > /dev/null 2>&1 || true
      rm -f "$CARRIL_DIR/$nombre.reserva"
      echo "${ultimo:-nadie}" > "$CARRIL_DIR/$nombre.quien"
      return 1
    fi
    sleep 2
  done
  echo $(( $(date +%s) - t0 )) > "$CARRIL_DIR/$nombre.espera"
  # El latido, aparte: si este proceso muere, la reserva caduca sola.
  ( trap 'exit 0' TERM; while sleep "$LATIDO_S"; do reserva latir "$id" '' '' > /dev/null 2>&1 || true; done ) > /dev/null 2>&1 < /dev/null &
  echo $! > "$CARRIL_DIR/$nombre.latido"
  disown $! 2>/dev/null || true
}

# soltar_reserva <nombre>: para el latido y quita la reserva (si se puede; si
# no, caduca sola).
soltar_reserva() {
  local nombre=$1 id lpid
  if [ -s "$CARRIL_DIR/$nombre.latido" ]; then
    lpid=$(cat "$CARRIL_DIR/$nombre.latido"); kill "$lpid" 2>/dev/null || true; rm -f "$CARRIL_DIR/$nombre.latido"
  fi
  [ -s "$CARRIL_DIR/$nombre.reserva" ] || return 0
  id=$(cat "$CARRIL_DIR/$nombre.reserva")
  reserva salir "$id" '' '' > /dev/null 2>&1 \
    || echo "::warning::No he podido quitar la reserva «$nombre» de la barrera: caduca sola en ${CADUCA_S} s."
  rm -f "$CARRIL_DIR/$nombre.reserva"
}

# Quién tiene los carriles: para decir a quién se espera (lo que vio
# candidatos y, de las ramas sin e2e_carril.dueno, quién tiene el cerrojo).
quien_carriles() {
  local c
  c=$(q -A -t -c "select string_agg(coalesce(nullif(a.application_name, ''), 'proceso ' || l.pid), ' | ' order by l.objid)
                from pg_locks l left join pg_stat_activity a on a.pid = l.pid
               where l.locktype = 'advisory' and l.classid = 4203 and l.objid between 1 and $MAX and l.granted" 2>/dev/null || true)
  { [ -s "$CARRIL_DIR/ocupados" ] && paste -sd'|' "$CARRIL_DIR/ocupados" | sed 's/|/ | /g'; [ -n "$c" ] && echo "cerrojos: $c"; } | paste -sd' ' || true
}

# Suelta el cerrojo del guardián <nombre>: termina en el servidor su proceso
# (si no, con el pooler, su consulta seguiría viva con el cerrojo) y mata el psql.
matar_guardian() {
  local nombre=${1:-guardian} app pid bpid
  [ -s "$CARRIL_DIR/$nombre.pid" ] || return 0
  app=$(cat "$CARRIL_DIR/$nombre.app" 2>/dev/null || true)
  pid=$(cat "$CARRIL_DIR/$nombre.pid")
  bpid=$(grep -m1 '^pid ' "$CARRIL_DIR/$nombre.log" 2>/dev/null | awk '{print $2}' || true)
  if [ -n "$bpid" ]; then
    q -A -t -c "select pg_terminate_backend($bpid) from pg_stat_activity where pid = $bpid and application_name = '$(sed "s/'/''/g" <<< "$app")'" > /dev/null 2>&1 \
      || echo "::warning::No he podido terminar el proceso $bpid del guardián «$nombre» en el servidor: se suelta al acabar su tramo (20 s)."
  fi
  kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
  kill -9 "$pid" 2>/dev/null || true
  rm -f "$CARRIL_DIR/$nombre.pid"
}

# ── El carril: de quién es (dueno.sql) ─────────────────────────────────────
token() { cat "$CARRIL_DIR/token" 2>/dev/null || true; }
# dueno <op> <n> [previo] [bpid]: una llamada corta a dueno.sql.
dueno() {
  PGAPPNAME="e2e-carril · ${CARRIL_YO:-?}" qc -A -t -v op="$1" -v n="$2" -v previo="${3:-}" -v bpid="${4:-}" -v max="$MAX" -v token="$(token)" \
    -v quien="e2e-carril ${CARRIL_YO:-?}" -v trabajo="$(cat "$CARRIL_DIR/trabajo" 2>/dev/null || true)" -f "$SQL/dueno.sql" | sed '/^$/d'
}

# El id de este job en GitHub (el que corre en este runner): con él, los demás
# preguntan si sigue en marcha. Vacío si no se puede saber.
mi_trabajo() {
  [ -n "${GITHUB_REPOSITORY:-}" ] && [ -n "${GITHUB_RUN_ID:-}" ] && [ -n "${RUNNER_NAME:-}" ] || return 0
  "$GH" api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/${GITHUB_RUN_ATTEMPT:-1}/jobs?per_page=100" \
    --jq ".jobs[] | select(.runner_name == \"$RUNNER_NAME\" and .status == \"in_progress\") | .id" 2>/dev/null | head -1 || true
}

# trabajo_vivo <id>: «vivo», «acabado» o «nose».
trabajo_vivo() {
  local st
  if [ "$1" = - ] || [ -z "$1" ] || [ -z "${GITHUB_REPOSITORY:-}" ]; then echo nose; return 0; fi
  st=$("$GH" api "repos/$GITHUB_REPOSITORY/actions/jobs/$1" --jq .status 2>/dev/null) || { echo nose; return 0; }
  case "$st" in completed) echo acabado ;; '') echo nose ;; *) echo vivo ;; esac
}

# Los carriles que se pueden coger, «N previo» por línea (previo: el token de
# la fila de un job acabado, o «-»). Lo ocupado, con quién, en $CARRIL_DIR/ocupados.
candidatos() {
  local estado tipo n tok trabajo seg quien
  estado=$(dueno estado 0) || return 1
  : > "$CARRIL_DIR/ocupados"
  while read -r tipo n tok trabajo seg quien; do
    case "$tipo" in
      libre) echo "$n -" ;;
      fila)
        if [ "$seg" -lt "$CADUCA_CARRIL_S" ]; then
          echo "carril $n: $quien (latido hace $seg s)" >> "$CARRIL_DIR/ocupados"
        else
          case $(trabajo_vivo "$trabajo") in
            acabado) echo "$n $tok" ;;
            vivo) echo "carril $n: $quien (sin latir hace $seg s, pero su job sigue en marcha: no se toca)" >> "$CARRIL_DIR/ocupados" ;;
            *) if [ "$seg" -ge $(( HUERFANO_MIN * 60 )) ]; then echo "$n $tok"
               else echo "carril $n: $quien (sin latir hace $seg s y GitHub no dice si su job sigue: no se toca hasta ${HUERFANO_MIN} min)" >> "$CARRIL_DIR/ocupados"; fi ;;
          esac
        fi ;;
    esac
  done <<< "$estado"
}

coger() {
  # Con 2 carriles y la entera en uno, la cola de los PR pasa de 15 min: se
  # espera el turno en vez de salir en rojo (26/12). El paso del workflow, 60.
  local ESPERA_MIN=${CARRIL_ESPERA_MIN:-55}
  local t0 n previo got lista cola=0
  t0=$(date +%s)
  cat /proc/sys/kernel/random/uuid > "$CARRIL_DIR/token"
  mi_trabajo > "$CARRIL_DIR/trabajo"
  [ -s "$CARRIL_DIR/trabajo" ] || echo "::warning::No sé el id de este job en GitHub: si su latido se para, las demás e2e esperan ${HUERFANO_MIN} min antes de tocar su carril."
  rm -f "$CARRIL_DIR/carril.perdido" "$CARRIL_DIR/sin-contacto"
  while :; do
    if lista=$(candidatos); then
      while read -r n previo; do
        [ -n "$n" ] || continue
        [ "$previo" = - ] && previo=
        # Primero el cerrojo (lo ven las ramas de antes); con él, la fila.
        CARRIL_UNO=$n guardian uno "e2e-carril ${CARRIL_YO:-?}"
        got=$(esperar_linea 'carril ' | awk '{print $2}') || got=0
        if [ "$got" = "$n" ] && [ "$(dueno tomar "$n" "$previo" 2>/dev/null)" = tomado ]; then
          echo "$n" > "$CARRIL_DIR/numero"
          vigilar
          if [ "$cola" = 1 ]; then
            echo "::notice title=Espera al carril::Carril $n cogido tras $(( $(date +%s) - t0 )) s en cola: estaban los $MAX cogidos (${CARRIL_YO:-?})."
          else
            echo "::notice title=Espera al carril::Carril $n cogido en $(( $(date +%s) - t0 )) s (${CARRIL_YO:-?})."
          fi
          return 0
        fi
        matar_guardian
      done <<< "$lista"
    fi
    if [ $(( $(date +%s) - t0 )) -ge $(( ESPERA_MIN * 60 )) ]; then
      echo "::error::Los $MAX carriles siguen cogidos tras ${ESPERA_MIN} min de espera. Los tienen: $(quien_carriles)"
      rm -f "$CARRIL_DIR/token" "$CARRIL_DIR/trabajo"; exit 1
    fi
    cola=1
    sleep "$COLA_S"
  done
}

# perdido <motivo>: apunta que el carril ya no es de este job (lo lee comprobar).
perdido() { echo "$(date -u +%H:%M:%S) UTC · $1" > "$CARRIL_DIR/carril.perdido"; }

# asegurar: ¿sigue siendo mío? 0 sí; 1 perdido (en $CARRIL_DIR/carril.perdido);
# 2 staging no contesta. Si la fila es mía pero el guardián perdió su conexión
# (y con ella el cerrojo), lo rehace; si el cerrojo ya lo tiene otro, perdido.
# Uno cada vez (flock): lo llaman el vigilante y comprobar.
FLOCK_MAX_S=${CARRIL_FLOCK_MAX_S:-300}
asegurar() {
  (
    # Con tope: si otra llamada se quedara dentro, esta no espera para siempre.
    flock -w "$FLOCK_MAX_S" 9 || exit 2
    [ -s "$CARRIL_DIR/carril.perdido" ] && exit 1
    n=$(numero)
    bpid=$(grep -m1 '^pid ' "$CARRIL_DIR/guardian.log" 2>/dev/null | awk '{print $2}' || true)
    { [ -s "$CARRIL_DIR/guardian.pid" ] && kill -0 "$(cat "$CARRIL_DIR/guardian.pid")" 2>/dev/null; } || bpid=
    if ! out=$(dueno latir "$n" '' "$bpid" 2>/dev/null); then
      [ -s "$CARRIL_DIR/sin-contacto" ] || date +%s > "$CARRIL_DIR/sin-contacto"
      exit 2
    fi
    rm -f "$CARRIL_DIR/sin-contacto"
    case "$out" in
      mio) exit 0 ;;
      sin-cerrojo)
        matar_guardian > /dev/null 2>&1 || true
        CARRIL_UNO=$n guardian uno "e2e-carril ${CARRIL_YO:-?}"
        rc=0; linea=$(esperar_linea 'carril ' guardian "$(( Q_MAX_S * 2 ))" 2>/dev/null) || rc=$?
        # Sin respuesta en el plazo: staging no contesta (2), no «perdido».
        if [ "$rc" = 2 ]; then matar_guardian > /dev/null 2>&1 || true; exit 2; fi
        got=$(printf '%s\n' "$linea" | awk '{print $2}'); [ "$rc" = 0 ] && [ -n "$got" ] || got=0
        if [ "$got" = "$n" ]; then
          echo "$(date -u +%H:%M:%S) UTC · el guardián del carril $n había perdido su conexión: rehecho." >> "$CARRIL_DIR/carril.eventos"
          exit 0
        fi
        matar_guardian > /dev/null 2>&1 || true
        if [ "$got" = 0 ]; then perdido "su cerrojo lo ha cogido otro: $(quien_carriles)"; exit 1; fi
        exit 2 ;;
      cerrojo-ajeno*) perdido "su cerrojo lo tiene ${out#cerrojo-ajeno }"; exit 1 ;;
      perdido*) perdido "ahora es de ${out#perdido }"; exit 1 ;;
      *) exit 2 ;;
    esac
  ) 9> "$CARRIL_DIR/carril.flock"
}

# El vigilante: late cada LATIDO_S y rehace el guardián si hace falta. Para
# cuando el carril se pierde (y lo deja apuntado para comprobar).
vigilar() {
  ( trap 'exit 0' TERM
    while sleep "$LATIDO_S"; do
      asegurar || true
      [ -s "$CARRIL_DIR/carril.perdido" ] && exit 0
    done ) > /dev/null 2>&1 < /dev/null &
  echo $! > "$CARRIL_DIR/vigilante.pid"
  disown $! 2>/dev/null || true
}
parar_vigilante() {
  [ -s "$CARRIL_DIR/vigilante.pid" ] || return 0
  kill "$(cat "$CARRIL_DIR/vigilante.pid")" 2>/dev/null || true
  rm -f "$CARRIL_DIR/vigilante.pid"
  # Que no se quede a medias dentro de asegurar.
  ( flock -w "$FLOCK_MAX_S" 9; true ) 9> "$CARRIL_DIR/carril.flock"
}

# comprobar: lo pregunta por-fichero.sh antes de cada fichero. Sin carril
# (fuera del workflow), nada que comprobar.
comprobar() {
  [ -s "$CARRIL_DIR/numero" ] || return 0
  local n r desde
  n=$(numero)
  while :; do
    if asegurar; then r=0; else r=$?; fi
    [ -s "$CARRIL_DIR/carril.eventos" ] && { sed 's/^/Carril: /' "$CARRIL_DIR/carril.eventos"; : > "$CARRIL_DIR/carril.eventos"; }
    case "$r" in
      0) return 0 ;;
      1) echo "::error title=Carril perdido::El carril $n ya no es de este trozo ($(cat "$CARRIL_DIR/carril.perdido")). Paro aquí: con sus cuentas borradas o con otra clave, todo lo que viniera detrás fallaría sin ser culpa del PR. Hay que relanzar la e2e."
         return 1 ;;
    esac
    desde=$(cat "$CARRIL_DIR/sin-contacto" 2>/dev/null || date +%s)
    if [ $(( $(date +%s) - desde )) -ge $(( SIN_CONTACTO_MIN * 60 )) ]; then
      echo "::error title=Staging no contesta::Staging no contesta desde las $(date -u -d "@$desde" +%H:%M:%S) UTC ($(( ($(date +%s) - desde) / 60 )) min): no se puede saber si el carril $n sigue siendo de este trozo. Paro aquí; hay que relanzar la e2e cuando vuelva."
      return 1
    fi
    sleep 10
  done
}

# La barrera, para un fichero de pruebas (o el clon). Escribe en
# $CARRIL_DIR/barrera.espera los segundos que ha esperado.
barrera_yo() { echo "e2e-barrera ${CARRIL_YO:-?}${BARRERA_QUE:+ · $BARRERA_QUE}"; }
barrera_entrar() {
  reservar barrera lee "$(barrera_yo)" "$BARRERA_MIN" || {
    local e; e=$(cat "$CARRIL_DIR/barrera.espera" 2>/dev/null || echo '?')
    echo "::error::Sin la barrera tras ${e} s: se está aplicando algo a staging. La tienen: $(cat "$CARRIL_DIR/barrera.quien" 2>/dev/null || quien_hay)"
    return 1
  }
  local e; e=$(cat "$CARRIL_DIR/barrera.espera")
  if [ "$e" -ge 5 ]; then echo "Barrera cogida tras $e s: se estaba aplicando algo a staging."; fi
}
barrera_salir() { soltar_reserva barrera; }

# Los parámetros, en un fichero: psql sustituye :'variable' en lo que lee de
# un fichero, no en -c. La clave y la semilla no salen nunca por pantalla.
parametros() {
  printf '%s\n' '\o /dev/null' \
    "select set_config('e2e.carril', :'carril', true), set_config('e2e.clave', :'clave', true), set_config('e2e.semilla', :'semilla', true);" \
    '\o' > "$CARRIL_DIR/parametros.sql"
}

# El cerrojo de antes, para el rato del clon (ver LA TRANSICIÓN, arriba).
# Caduca a los 10 min: si el job muere entre coger y soltar, no para a nadie más.
plantilla_yo() { echo "carril $(numero) clonando · ${CARRIL_YO:-?}"; }
plantilla_coger() {
  [ "$VIEJO" = 1 ] || { echo "Cerrojo de antes: apagado (CARRIL_CERROJO_VIEJO=0)."; return 0; }
  local t0; t0=$(date +%s)
  CERROJO_YO=$(plantilla_yo) CERROJO_MINUTOS=10 CERROJO_INTENTOS=$(( ESPERA_MIN * 2 )) CERROJO_PAUSA=${CERROJO_PAUSA:-30} PSQL="$PSQL" \
    "$AQUI/cerrojo.sh" coger || { echo "::error::Una e2e de las de antes lleva ${ESPERA_MIN} min escribiendo en la plantilla."; return 1; }
  echo "Ninguna e2e de antes escribe en la plantilla (esperado $(( $(date +%s) - t0 )) s)."
}
plantilla_soltar() {
  [ "$VIEJO" = 1 ] || return 0
  [ -s "$CARRIL_DIR/numero" ] || return 0
  CERROJO_YO=$(plantilla_yo) PSQL="$PSQL" "$AQUI/cerrojo.sh" soltar || true
}

# Solo quien tiene el carril lo borra o lo clona.
es_mio() {
  [ -s "$CARRIL_DIR/token" ] || return 0
  asegurar && return 0
  echo "::error::El carril $(numero) no es de este trozo: $(cat "$CARRIL_DIR/carril.perdido" 2>/dev/null || echo 'staging no contesta'). No lo toco."
  return 1
}

clonar() {
  local n; n=$(numero)
  es_mio || return 1
  : "${CLAVE_PRUEBAS:?Falta CLAVE_PRUEBAS}"
  local t0; t0=$(date +%s%N)
  parametros
  # Una foto de la plantilla (REPEATABLE READ) y una sola transacción: o el
  # carril entero o nada. La semilla del R02 va dentro, con los ids del carril.
  q -1 -v carril="$n" -v clave="$CLAVE_PRUEBAS" -v semilla="$(cat "$AQUI/../../supabase/seeds/reparto/seed_r02_e2e.sql")" \
    -c 'set transaction isolation level repeatable read' \
    -f "$CARRIL_DIR/parametros.sql" -f "$SQL/comun.sql" -f "$SQL/clonar.sql" -f "$SQL/semilla.sql" \
    -c '\pset footer off' -c "select count(*) || ' tablas, ' || sum(filas) || ' filas' as copiado from _informe" > "$CARRIL_DIR/clonar.log" \
    || { echo "::error::No se ha podido clonar el carril $n (arriba, el error de psql)."; plantilla_soltar; return 1; }
  plantilla_soltar
  echo "Carril $n clonado en $(( ($(date +%s%N) - t0) / 1000000 )) ms: $(grep -E 'tablas, ' "$CARRIL_DIR/clonar.log" | tr -d ' ')."
}

borrar() {
  local n; n=$(numero)
  es_mio || return 1
  local t0; t0=$(date +%s%N)
  parametros
  # Sin -c con variables (ver parametros): clave y semilla vacías, no hacen falta.
  q -1 -A -t -v carril="$n" -v clave= -v semilla= \
    -f "$CARRIL_DIR/parametros.sql" -f "$SQL/comun.sql" -f "$SQL/borrar.sql" \
    -c "select coalesce(sum(filas), 0) || ' filas en ' || count(*) || ' tablas' from _informe where filas > 0" > "$CARRIL_DIR/borrar.log" \
    || { echo "::error::No se ha podido borrar el carril $n (arriba, el error de psql)."; return 1; }
  echo "Carril $n borrado en $(( ($(date +%s%N) - t0) / 1000000 )) ms: $(tail -1 "$CARRIL_DIR/borrar.log")."
}

soltar() {
  plantilla_soltar
  parar_vigilante
  if [ -s "$CARRIL_DIR/numero" ]; then
    local n r; n=$(numero)
    if asegurar; then r=0; else r=$?; fi
    if [ "$r" = 1 ]; then
      # 06/12: el que había perdido el carril lo borraba al acabar… y era ya de otro.
      echo "::warning::El carril $n ya no era de este trozo ($(cat "$CARRIL_DIR/carril.perdido")): no lo borro, es de quien lo tiene."
    elif [ "$r" = 2 ]; then
      echo "::warning::Staging no contesta: no sé si el carril $n sigue siendo de este trozo y no lo borro. Lo borra el próximo que lo coja (cuando GitHub diga que este job ha acabado)."
    else
      # Borrar también escribe en staging: con la barrera, para no hacerlo en
      # mitad de una aplicación (el 26/10, un borrar a las 13:22:39 cayó dentro
      # del ensayo de vuelta atrás y le cambió las cuentas).
      if BARRERA_QUE=borrar barrera_entrar; then
        borrar || echo "::warning::No se ha podido borrar el carril $n: lo borra el próximo que lo coja."
      else
        echo "::warning::Sin la barrera no se borra el carril $n: lo borra el próximo que lo coja."
      fi
      dueno soltar "$n" > /dev/null 2>&1 || echo "::warning::No he podido quitar la fila del carril $n: la quita el próximo, cuando GitHub diga que este job ha acabado."
    fi
  fi
  soltar_reserva barrera
  matar_guardian
  rm -f "$CARRIL_DIR/numero" "$CARRIL_DIR/token" "$CARRIL_DIR/trabajo" "$CARRIL_DIR/carril.perdido" "$CARRIL_DIR/sin-contacto"
  echo "Carril soltado."
}

migrar_coger() {
  local otros; otros=$(quien_hay)
  [ -n "$otros" ] && echo "Esperando a que acaben: $otros"
  reservar migrar migra "e2e-migrar ${CARRIL_YO:-?}" "$MIGRAR_MIN" || {
    echo "::error::Sin el cerrojo de migrar en ${MIGRAR_MIN} min. Lo tienen: $(cat "$CARRIL_DIR/migrar.quien" 2>/dev/null || quien_hay)"; exit 1; }
  echo "::notice title=Espera de la aplicación::Cerrojo de migrar cogido tras $(cat "$CARRIL_DIR/migrar.espera") s: ningún fichero de prueba está corriendo en staging."
}

migrar_soltar() { soltar_reserva migrar; echo "Cerrojo de migrar soltado."; }

ensayo() {
  local n=${1:-4001} t0; t0=$(date +%s%N)
  # Lo mismo que clonar, pero se deshace: begin … rollback, sin -1.
  {
    echo "begin isolation level repeatable read;"
    echo "\\o /dev/null"
    echo "select set_config('e2e.carril', :'carril', true), set_config('e2e.clave', 'ensayo-sin-uso', true), set_config('e2e.semilla', :'semilla', true);"
    echo "\\o"
    echo "\\i $SQL/comun.sql"
    echo "\\i $SQL/clonar.sql"
    echo "\\i $SQL/semilla.sql"
    echo "\\pset footer off"
    echo "select tabla, filas from _informe order by filas desc, tabla;"
    echo "rollback;"
  } > "$CARRIL_DIR/ensayo.sql"
  q -v carril="$n" -v semilla="$(cat "$AQUI/../../supabase/seeds/reparto/seed_r02_e2e.sql")" -f "$CARRIL_DIR/ensayo.sql"
  echo "Ensayo del carril $n (deshecho) en $(( ($(date +%s%N) - t0) / 1000000 )) ms."
}

case "${1:-}" in
  coger) coger ;;
  barrera-entrar) barrera_entrar ;;
  barrera-salir) barrera_salir ;;
  clonar) clonar ;;
  borrar) borrar ;;
  soltar) soltar ;;
  comprobar) comprobar ;;
  plantilla-coger) plantilla_coger ;;
  plantilla-soltar) plantilla_soltar ;;
  migrar-coger) migrar_coger ;;
  migrar-soltar) migrar_soltar ;;
  ensayo) ensayo "${2:-}" ;;
  *) echo "uso: carril.sh coger|barrera-entrar|barrera-salir|clonar|borrar|soltar|comprobar|plantilla-coger|plantilla-soltar|migrar-coger|migrar-soltar|ensayo [N]" >&2; exit 2 ;;
esac
