-- supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql
--
-- SOLO STAGING / LOCAL (con base-local.sh y semillas). «Hoy» cuenta las facturas «para mirar» y «por aclarar» con _conta_hoy_facturas_estado, que repite
-- la regla de estado de conta_documentos_recibidos sin armar la pantalla. Dos varas serían un riesgo (regla 9): esta prueba las compara, empresa por empresa,
-- sobre TODAS las empresas de la cuenta de pruebas. Cualquier diferencia es un error. Dentro de una transacción que acaba en ROLLBACK.
--   psql -d <base> -f supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql

begin;
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);

do $$
declare
  v_acc uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_ini date := (date_trunc('month', (now() at time zone 'Europe/Madrid')::date) - interval '11 months')::date;
  v_fin date := (date_trunc('month', (now() at time zone 'Europe/Madrid')::date) + interval '1 month' - interval '1 day')::date;
  v_n int; v_dif int; v_mirar int; v_aclarar int;
begin
  create temp table viejo on commit drop as
  select c.id, d.mirar, d.aclarar
    from public.company c cross join lateral (
      select (count(*) filter (where x->>'estado' = 'para_mirar'))::int as mirar, (count(*) filter (where x->>'estado' = 'por_aclarar'))::int as aclarar
        from jsonb_array_elements(public.conta_documentos_recibidos(c.id, v_ini, v_fin)->'filas') x where x->>'tipo' = 'factura') d
   where c.account_id = v_acc;
  create temp table nuevo on commit drop as
  select c.id, d.mirar, d.aclarar from public.company c cross join lateral public._conta_hoy_facturas_estado(v_acc, c.id, v_ini, v_fin) d where c.account_id = v_acc;
  select count(*) into v_n from viejo;
  if v_n = 0 then raise exception 'PRUEBA hoy ligera · no hay empresas en la cuenta de pruebas.'; end if;
  select count(*) into v_dif from viejo v full join nuevo n using (id) where v.mirar is distinct from n.mirar or v.aclarar is distinct from n.aclarar;
  if v_dif <> 0 then raise exception 'PRUEBA hoy ligera · % de % empresas dan un número distinto entre conta_documentos_recibidos y la ligera.', v_dif, v_n; end if;
  select sum(mirar), sum(aclarar) into v_mirar, v_aclarar from viejo;
  raise notice 'PRUEBA hoy ligera · % empresas, 0 diferencias (para mirar %, por aclarar %).', v_n, v_mirar, v_aclarar;
end $$;

-- Una empresa que no es de la cuenta o una cuenta que no es del usuario: la misma negativa que conta_documentos_recibidos.
do $$
declare v_e text;
begin
  begin
    perform * from public._conta_hoy_facturas_estado('00000000-0000-4000-8000-0000000000ff', (select id from public.company limit 1), current_date - 30, current_date);
    raise exception 'PRUEBA hoy ligera · no negó una cuenta ajena.';
  exception when sqlstate '42501' then null; end;
end $$;
rollback;
