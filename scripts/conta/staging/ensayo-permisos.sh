#!/usr/bin/env bash
# scripts/conta/staging/ensayo-permisos.sh
#
# A · Permisos (05/12) · EL ENSAYO DE VERDAD de la puerta en staging-conta, antes del real. La puerta (0220: «alter role
# authenticator set pgrst.db_pre_request») es un punto único de fallo de TODA la API, también de los pedidos de Folvy, y
# un ensayo en ROLLBACK no la prueba nunca: el aviso a la API (notify) solo sale al confirmar. Aquí, con COMMIT:
#   1. la 0200 y la 0210, cada una en su transacción; las políticas acc_limite tabla a tabla
#      («call public._acc_politicas_poner();», como en producción); la 0220, y la API vuelve a leer su configuración;
#   2. peticiones HTTP de verdad a la API de staging: sin sesión (anon), con una persona sin límites (como cualquiera de
#      Folvy hoy) y con una persona con «Solo consulta». La clave de servicio no: sacarla pide SUPABASE_ACCESS_TOKEN,
#      que solo tiene el entorno «despliegue» (solo main, regla W12b). Para la puerta es el mismo camino que anon (sin
#      persona: auth.uid() nulo, sale en su primera línea), y ese sí se prueba;
#   3. pase lo que pase (trap), la vuelta atrás de la 0220 (la puerta fuera), las políticas tabla a tabla
#      («call public._acc_politicas_quitar();») y la de la 0210, y se borran las dos personas de prueba. La 0200 se
#      queda, como la dejaba el W05 (solo añade); su registro en w06_staging se pone al día y el de la 0220 sale.
#   4. Al final, sin puerta y sin políticas, y la API sigue contestando.
#
# Entorno: DB_URL (staging-conta), API (https://<ref>.supabase.co), CLAVE_ANON (la pública de staging). Opcional: PSQL.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
PSQL=${PSQL:-/usr/lib/postgresql/17/bin/psql}
: "${DB_URL:?Falta DB_URL}" "${API:?Falta API}" "${CLAVE_ANON:?Falta CLAVE_ANON}"
RAMA=conta/a-permisos-accesos
M=supabase/migrations
V=supabase/vuelta-atras
CUENTA_D=c01d0000-0000-4000-8000-00000000000d
INFORME=${GITHUB_STEP_SUMMARY:-/dev/stdout}
T="$(mktemp -d)"
q() { "$PSQL" "$DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
qa() { "$PSQL" "$DB_URL" -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }
mal=0
fila() { echo "| $1 | $2 | $3 | $4 |" >> "$INFORME"; }

# Una petición: imprime el código HTTP; el cuerpo queda en $T/cuerpo.
pedir() {  # metodo ruta clave-apikey token [cuerpo]
  local metodo=$1 ruta=$2 apikey=$3 token=$4 cuerpo=${5:-}
  local args=(-s -o "$T/cuerpo" -w '%{http_code}' -X "$metodo" "$API$ruta" -H "apikey: $apikey" -H 'Content-Type: application/json')
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$cuerpo" ] && args+=(--data "$cuerpo")
  curl --max-time 20 "${args[@]}" || echo 000
}
espera() {  # quién qué metodo ruta apikey token esperado [cuerpo] [texto-en-el-cuerpo]
  local quien=$1 que=$2 metodo=$3 ruta=$4 apikey=$5 token=$6 quiero=$7 cuerpo=${8:-} texto=${9:-}
  local t0 t1 c ok
  t0=$(date +%s%N); c=$(pedir "$metodo" "$ruta" "$apikey" "$token" "$cuerpo"); t1=$(date +%s%N)
  ok=bien
  if [ "$c" != "$quiero" ]; then ok="**MAL** (quería $quiero)"; mal=1; fi
  if [ -n "$texto" ] && ! grep -q -- "$texto" "$T/cuerpo"; then ok="**MAL** (sin «$texto»)"; mal=1; fi
  fila "$quien" "$que · \`$metodo ${ruta%%\?*}\`" "$c · $(( (t1 - t0) / 1000000 )) ms" "$ok"
}

USUARIOS=()
limpiar() {
  set +e
  echo; echo "### Vuelta atrás (pase lo que pase)" >> "$INFORME"
  for u in "${USUARIOS[@]}"; do
    q -c "delete from public.conta_acceso where user_id = '$u'; delete from public.user_active_account where user_id = '$u';
          delete from public.user_profiles where user_id = '$u'; delete from auth.identities where user_id = '$u'; delete from auth.users where id = '$u';" >/dev/null 2>&1
  done
  local r=0
  q -1 -f "$V/20261211T0220_a_permisos_puerta.down.sql" >/dev/null || r=1
  q -c "call public._acc_politicas_quitar();" 2>&1 | grep -E 'WARNING|ERROR' ; [ "${PIPESTATUS[0]}" -eq 0 ] || r=1
  if [ "$(qa -c "select to_regproc('public._acc_politica_poner') is not null")" = t ]; then
    q -1 -f "$V/20261211T0210_a_permisos_cierra.down.sql" >/dev/null || r=1
  fi
  # La 0200 se queda (solo añade, como el W05); el registro de w06_staging, al día; la 0220 ya no está de verdad.
  q -v rama="$RAMA" -v md5="$(md5sum "$M/20261211T0200_a_permisos_anade.sql" | cut -d' ' -f1)" <<'SQL' >/dev/null 2>&1 || true
update w06_staging.de_verdad set md5 = :'md5', cuando = now() where rama = :'rama' and fichero = 'supabase/migrations/20261211T0200_a_permisos_anade.sql';
delete from w06_staging.de_verdad where rama = :'rama' and fichero in ('supabase/migrations/20261211T0210_a_permisos_cierra.sql', 'supabase/migrations/20261211T0220_a_permisos_puerta.sql');
SQL
  sleep 3
  local queda
  queda=$(qa -c "select (select count(*) from pg_policies where policyname = 'acc_limite') || ' políticas · puerta ' ||
    case when exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator'
      and array_to_string(s.setconfig, ',') ~ 'db_pre_request') then 'PUESTA' else 'fuera' end")
  local c; c=$(pedir GET '/rest/v1/accounts?select=id&limit=1' "$CLAVE_ANON" '')
  echo "Después: $queda · la API sin sesión contesta $c." >> "$INFORME"
  if [ "$r" -ne 0 ] || [[ "$queda" != "0 políticas · puerta fuera" ]] || [ "$c" != 200 ]; then
    echo "::error title=Ensayo de permisos::La vuelta atrás no deja staging limpio: $queda · API $c."; mal=1
  fi
  rm -rf "$T"
  exit "$mal"
}
trap limpiar EXIT

{
  echo "## Ensayo DE VERDAD de la puerta (A · Permisos) en staging-conta"
  echo
  echo "Commit \`${GITHUB_SHA:-local}\`. Antes: $(qa -c "select case when exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator' and array_to_string(s.setconfig, ',') ~ 'db_pre_request') then 'la puerta estaba puesta' else 'sin puerta' end")."
  echo
} >> "$INFORME"

# 1 · Aplicar, de verdad.
for f in "$M/20261211T0200_a_permisos_anade.sql" "$M/20261211T0210_a_permisos_cierra.sql"; do
  # Un respaldo de un ensayo anterior que no se deshizo no vale (la vuelta atrás lo borra al restaurar).
  [ "$f" = "$M/20261211T0210_a_permisos_cierra.sql" ] && q -c "delete from public.funcion_respaldo where migracion = '20261211T0210_a_permisos_cierra' and to_regproc('public._acc_politica_poner') is null" >/dev/null
  q -1 -f "$f" > "$T/salida" 2>&1 || { cat "$T/salida"; echo "::error::No entra $f."; mal=1; exit 1; }
  echo "- \`$f\`: aplicado." >> "$INFORME"
done
t0=$(date +%s)
q -c "call public._acc_politicas_poner();" > "$T/salida" 2>&1 || { cat "$T/salida"; echo "::error::_acc_politicas_poner falla."; mal=1; exit 1; }
echo "- \`call public._acc_politicas_poner()\`: $(grep -oE 'acc_limite: .*' "$T/salida" | head -1) ($(( $(date +%s) - t0 )) s)." >> "$INFORME"
[ "$(qa -c "select public._acc_politicas_completas()")" = t ] || { echo "::error::Faltan políticas."; mal=1; exit 1; }
q -1 -f "$M/20261211T0220_a_permisos_puerta.sql" >/dev/null || { echo "::error::No entra la 0220."; mal=1; exit 1; }
echo "- \`$M/20261211T0220_a_permisos_puerta.sql\`: aplicado; la API vuelve a leer su configuración." >> "$INFORME"
sleep 5

# 2 · Dos personas de prueba: una sin límites (en otra cuenta, como cualquiera de Folvy) y una con «Solo consulta» en D.
OTRA=$(qa -c "select id from public.accounts where id <> '$CUENTA_D' order by created_at limit 1")
[ -n "$OTRA" ] || { echo "::error::Staging no tiene otra cuenta que D."; mal=1; exit 1; }
persona() {  # correo cuenta → user_id y token en $T/<correo>
  local correo=$1 cuenta=$2 clave id tok
  clave="P-$(openssl rand -hex 16)"
  id=$(qa -c "select gen_random_uuid()")
  USUARIOS+=("$id")
  # Como las semillas (seed_c06b_diez_plan_staging.sql): la persona, su identidad de correo y su perfil, trabajadora.
  q -v id="$id" -v correo="$correo" -v clave="$clave" -v cuenta="$cuenta" <<'SQL' >/dev/null || { echo "::error::No se pudo crear la persona de prueba."; return 1; }
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', :'id', 'authenticated', 'authenticated', :'correo',
  extensions.crypt(:'clave', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
values (:'id', :'id', jsonb_build_object('sub', :'id', 'email', :'correo', 'email_verified', true), 'email', now(), now(), now());
delete from public.user_profiles where user_id = :'id';
insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
values (:'id', :'cuenta', 'worker', true, 'Ensayo permisos', now(), now());
SQL
  tok=$(curl -s --max-time 20 -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $CLAVE_ANON" -H 'Content-Type: application/json' \
        --data "{\"email\":\"$correo\",\"password\":\"$clave\"}" | jq -r '.access_token // empty')
  [ -n "$tok" ] || { echo "::error::La persona de prueba no entra."; return 1; }
  echo "::add-mask::$tok"
  echo "$id" > "$T/$correo.id"; echo "$tok" > "$T/$correo.tok"
}
LIBRE=ensayo.libre.$RANDOM@prueba.sumied.test
LIMITE=ensayo.consulta.$RANDOM@prueba.sumied.test
persona "$LIBRE" "$OTRA" || { mal=1; exit 1; }
persona "$LIMITE" "$CUENTA_D" || { mal=1; exit 1; }
ID_LIMITE=$(cat "$T/$LIMITE.id")
q -c "insert into public.conta_acceso (account_id, user_id, perfil, modulos, apartados, todas_empresas, empresas)
      values ('$CUENTA_D', '$ID_LIMITE', 'consulta', public.conta_acceso_perfil('consulta')->'modulos', '{}', true, '{}');" >/dev/null
TL=$(cat "$T/$LIBRE.tok"); TC=$(cat "$T/$LIMITE.tok")
CERO=00000000-0000-0000-0000-000000000000

# 3 · Las peticiones.
{ echo; echo "| Quién | Qué | Contesta | |"; echo "|---|---|---|---|"; } >> "$INFORME"
espera 'sin sesión (anon)' 'leer cuentas (la RLS: nada)' GET '/rest/v1/accounts?select=id&limit=1' "$CLAVE_ANON" '' 200
espera 'sin sesión (anon)' 'leer empleados (la RLS: nada)' GET '/rest/v1/employees?select=id&limit=1' "$CLAVE_ANON" '' 200
espera 'persona sin límites (Folvy)' 'sus permisos' POST '/rest/v1/rpc/conta_acceso_mio' "$CLAVE_ANON" "$TL" 200 '{}' '"libre": true'
espera 'persona sin límites (Folvy)' 'su perfil' GET '/rest/v1/user_profiles?select=user_id&limit=1' "$CLAVE_ANON" "$TL" 200
espera 'persona sin límites (Folvy)' 'fichajes' GET '/rest/v1/clock_entries?select=id&limit=1' "$CLAVE_ANON" "$TL" 200
espera 'persona sin límites (Folvy)' 'empleados' GET '/rest/v1/employees?select=id&limit=1' "$CLAVE_ANON" "$TL" 200
espera 'Solo consulta' 'sus permisos' POST '/rest/v1/rpc/conta_acceso_mio' "$CLAVE_ANON" "$TC" 200 '{}' '"libre": false'
espera 'Solo consulta' 'leer la empresa (común)' GET '/rest/v1/company?select=id&limit=1' "$CLAVE_ANON" "$TC" 200
espera 'Solo consulta' 'borrar una empresa' DELETE "/rest/v1/company?id=eq.$CERO" "$CLAVE_ANON" "$TC" 403
espera 'Solo consulta' 'cambiar un ejercicio' PATCH "/rest/v1/fiscal_year?id=eq.$CERO" "$CLAVE_ANON" "$TC" 403 '{"code":"x"}'
espera 'Solo consulta' 'leer asientos' GET '/rest/v1/journal_entry?select=id&limit=1' "$CLAVE_ANON" "$TC" 200
espera 'Solo consulta' 'cambiar un asiento' PATCH "/rest/v1/journal_entry?id=eq.$CERO" "$CLAVE_ANON" "$TC" 403 '{"notes":"x"}'
espera 'Solo consulta' 'leer empleados (Folvy, sin clasificar)' GET '/rest/v1/employees?select=id&limit=1' "$CLAVE_ANON" "$TC" 403
espera 'Solo consulta' 'leer fichajes (Folvy, sin clasificar)' GET '/rest/v1/clock_entries?select=id&limit=1' "$CLAVE_ANON" "$TC" 403
espera 'Solo consulta' 'una función de Folvy' POST '/rest/v1/rpc/my_pending_courses' "$CLAVE_ANON" "$TC" 403 '{}'
espera 'Solo consulta' 'ponerse administradora' PATCH "/rest/v1/user_profiles?user_id=eq.$ID_LIMITE" "$CLAVE_ANON" "$TC" 403 '{"role":"admin"}'
espera 'Solo consulta' 'llevarse su perfil a otra cuenta' PATCH "/rest/v1/user_profiles?user_id=eq.$ID_LIMITE" "$CLAVE_ANON" "$TC" 403 "{\"account_id\":\"$OTRA\"}"
[ "$(qa -c "select role from public.user_profiles where user_id = '$ID_LIMITE'")" = worker ] \
  || { echo "::error::El papel de la persona con límites cambió."; mal=1; }
echo >> "$INFORME"
[ "$mal" -eq 0 ] && echo "Todas las peticiones contestan lo que deben." >> "$INFORME"
