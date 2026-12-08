#!/usr/bin/env bash
# scripts/e2e/tiempos-a-main.sh <carpeta de tiempos-propuestos> <run>
#
# 08/12 · Los tiempos que mide la e2e de la noche, a main, solos. Hasta hoy el
# artefacto «tiempos-propuestos» había que copiarlo a mano «de una e2e en verde»;
# la noche casi nunca sale entera en verde, nadie lo copiaba, y «sin medir»
# llegó a 60 de 238: tests/unit/e2e/trozos.test.ts (como mucho una cuarta parte
# sin medir) en rojo en main y en todos los PR. La regla no cambia: lo que
# cambia es que lo medido llega solo.
#
# Lo corre el job «tiempos» de e2e-staging-conta.yml, de noche sobre main,
# aunque la noche salga en rojo: inflacion.mjs --nuevos solo propone los ficheros
# que han salido EN VERDE (rojos y «flaky» se quedan sin medir).
#
#   · Solo añade: un fichero de tiempo que ya existe no se toca, y solo de
#     pruebas que existen en main (tests/e2e/<ruta>). Nunca el techo.
#   · Antes de empujar, con los tiempos nuevos dentro, tienen que pasar las
#     unitarias de los trozos y de los tiempos (tests/unit/e2e/trozos.test.ts y
#     tiemposNuevos.test.ts: el techo, los trozos parejos, la mitad del límite
#     del job). Si no pasan, no empuja nada y sale en rojo diciéndolo: subir el
#     techo es una decisión, se hace a mano.
#   · Un commit «Tiempos medidos · e2e <run>» encima de la main más nueva, que
#     solo toca esos ficheros: Vercel no lo construye (saltar-build.mjs) y, con
#     el token del workflow, no lanza otros workflows. Si alguien empuja a la
#     vez, vuelve a empezar desde la nueva (3 veces).
set -euo pipefail
PROP=${1:?carpeta de tiempos-propuestos}
RUN=${2:?run}
[ -d "$PROP" ] || { echo "Sin tiempos propuestos: nada que dejar en main."; exit 0; }

for intento in 1 2 3; do
  git fetch -q origin main
  git checkout -q -B tiempos-a-main origin/main
  nuevos=()
  while IFS= read -r f; do
    rel=${f#"$PROP"/}
    [ -f "tests/e2e/${rel%.json}" ] || continue
    dest="tests/e2e/tiempos/$rel"
    [ -e "$dest" ] && continue
    mkdir -p "$(dirname "$dest")"
    cp "$f" "$dest"
    nuevos+=("$dest")
  done < <(find "$PROP" -type f -name '*.spec.ts.json' | sort)
  if [ ${#nuevos[@]} -eq 0 ]; then
    echo "Nada nuevo que medir: todo lo propuesto ya tiene su tiempo en main (o ya no existe)."; exit 0
  fi
  if ! npx vitest run tests/unit/e2e/trozos.test.ts tests/unit/e2e/tiemposNuevos.test.ts; then
    git checkout -q -- . ; git clean -qfd tests/e2e/tiempos
    echo "::error::Con lo medido esta noche (${#nuevos[@]} tiempos) no pasan las unitarias de los trozos (arriba, cuál): no se deja nada en main. Si es el techo de tests/e2e/tiempos/_techo.json, la suite ha crecido y subirlo es una decisión, a mano, con los tiempos del artefacto «tiempos-propuestos» de este run."
    exit 1
  fi
  git add -- "${nuevos[@]}"
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -q -m "Tiempos medidos · e2e $RUN (${#nuevos[@]})" -m "Los tiempos de las e2e que no lo tenían y han salido en verde en la e2e de la noche $RUN (scripts/e2e/tiempos-a-main.sh)."
  if git push -q origin HEAD:main; then
    echo "En main: ${#nuevos[@]} tiempos medidos."; printf '  %s\n' "${nuevos[@]}"; exit 0
  fi
  echo "Alguien ha empujado a la vez: otra vez desde la main nueva ($intento de 3)."
done
echo "::error::No se han podido dejar los tiempos en main tras 3 intentos."; exit 1
