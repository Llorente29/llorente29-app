-- scripts/e2e/carril/dueno.sql — de quién es cada carril, apuntado en una
-- tabla con su latido (06/12). Lo corre carril.sh en llamadas cortas (una
-- transacción cada una), como barrera.sql.
--
-- POR QUÉ. Hasta hoy el carril era SOLO un cerrojo consultivo (4203, N) que
-- sujetaba la conexión del guardián. El 06/12, entre las 07:48 y las 08:01,
-- staging dejó de contestar (HTTP 504/520/521): la conexión del guardián del
-- trozo 3/3 de la entera 47623942727 (carril 1) se cayó con ella y el cerrojo
-- se fue sin que nadie se enterase. A las 08:23:30 otra e2e (47627350641) vio
-- el carril 1 libre, lo cogió, borró sus 25.321 filas y le cambió las claves:
-- el trozo siguió 7 minutos más y dio 522 «No se pudo entrar … HTTP 400».
--
-- AHORA. El cerrojo sigue (lo miran las ramas que aún no tienen esto), pero
-- el carril es de quien está en esta tabla: con su token, su latido y el id de
-- su job en GitHub. Una fila que no late NO queda libre por eso: carril.sh
-- pregunta a GitHub si su job sigue en marcha y, si sigue, no la toca.
--
-- Parámetros: :'op' (estado | tomar | latir | soltar), :'n', :'token',
-- :'previo' (tomar: el token que había, vacío si no había fila), :'quien',
-- :'trabajo' (id del job en GitHub, vacío si no se sabe), :'bpid' (latir: el
-- proceso del guardián en el servidor), :'max' (estado).

begin;
select pg_advisory_xact_lock(4203, 0);
-- Guarda: al otro lado no hay producción (producción tiene siempre las dos).
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'public') and to_regclass('public.accounts') is not null
     and exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'Carril ABORTADO: al otro lado hay cuentas de producción (Foodint o Folvy Interno).';
  end if;
end $$;
-- La tabla, la primera vez.
do $$ begin
  if to_regclass('e2e_carril.dueno') is null then
    create schema if not exists e2e_carril;
    create table e2e_carril.dueno (
      n          int primary key,
      token      uuid not null,
      quien      text not null,
      trabajo    bigint,
      desde      timestamptz not null default now(),
      latido_at  timestamptz not null default now()
    );
    comment on table e2e_carril.dueno is
      'SOLO STAGING. De quién es cada carril de las e2e (scripts/e2e/carril/dueno.sql). Una fila que no late solo se quita si su job de GitHub ha acabado.';
  end if;
end $$;

select :'op' = 'estado' as es_estado, :'op' = 'tomar' as es_tomar, :'op' = 'latir' as es_latir, :'op' = 'soltar' as es_soltar \gset

\if :es_estado
-- Una línea por carril: «libre N», o «fila N token trabajo segundos-sin-latir quien».
select case when d.n is null then 'libre ' || c
            else 'fila ' || c || ' ' || d.token || ' ' || coalesce(d.trabajo::text, '-') || ' '
                 || extract(epoch from now() - d.latido_at)::int || ' ' || d.quien end
  from generate_series(1, :'max'::int) c left join e2e_carril.dueno d on d.n = c
 order by c;
\elif :es_tomar
-- Solo si sigue como se vio: sin fila, o con la misma fila (la de un job acabado).
delete from e2e_carril.dueno where n = :'n'::int and token::text = :'previo';
with dentro as (
  insert into e2e_carril.dueno (n, token, quien, trabajo)
  values (:'n'::int, :'token'::uuid, :'quien', nullif(:'trabajo', '')::bigint)
  on conflict (n) do nothing
  returning 1
)
select case when exists (select 1 from dentro) then 'tomado' else 'no' end;
\elif :es_latir
-- «mio» si la fila es de este token y el cerrojo lo tiene su guardián;
-- «sin-cerrojo» si la fila es suya pero nadie tiene el cerrojo (se cayó la
-- conexión del guardián: carril.sh lo rehace); «cerrojo-ajeno …» si lo tiene
-- otro proceso; «perdido …» si la fila ya es de otro (o no está).
update e2e_carril.dueno set latido_at = now() where n = :'n'::int and token = :'token'::uuid;
select case
         when d.token is distinct from :'token'::uuid then 'perdido ' || coalesce(d.quien || ' desde ' || to_char(d.desde at time zone 'UTC', 'HH24:MI:SS') || ' UTC', 'nadie (la fila ya no está)')
         when l.pid is null then 'sin-cerrojo'
         when l.pid::text <> :'bpid' then 'cerrojo-ajeno ' || coalesce(nullif(a.application_name, ''), 'proceso ' || l.pid)
         else 'mio'
       end
  from (select 1) uno
  left join e2e_carril.dueno d on d.n = :'n'::int
  left join pg_locks l on l.locktype = 'advisory' and l.classid = 4203 and l.objid = :'n'::int and l.objsubid = 2 and l.granted
  left join pg_stat_activity a on a.pid = l.pid;
\elif :es_soltar
delete from e2e_carril.dueno where n = :'n'::int and token = :'token'::uuid;
\endif
commit;
