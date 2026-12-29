-- supabase/vuelta-atras/20261229T1045_x0jylo_lsr1_laboral_sin_retencion.down.sql
--
-- Vuelta atrás de la 1045 (LSR1): las 15 cuotas con su servicio y su base de antes (del respaldo), y fuera el servicio nuevo y el respaldo.
-- Si alguna cuota ya no cobra lo mismo que al aplicarla, o el servicio nuevo tiene otras cuotas, para sin cambiar nada y el respaldo se queda.
-- sin prueba con datos: staging no tiene a Anny (la tanda para por su guarda sin escribir respaldo) y la vuelta atrás sale sin hacer nada.
set local lock_timeout = '20s';
do $$
declare v_n int; v_servicio uuid;
begin
  if to_regclass('public.conta_lsr1_respaldo') is null then return; end if;
  if exists (select 1 from public.conta_lsr1_respaldo) then
    perform set_config('conta.cuota_tanda', 'LSR1 · vuelta atrás', true);
    select id into v_servicio from public.conta_servicio where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and clave = 'gestion_laboral_sin_retencion';
    select count(*) into v_n from public.conta_linea l
     where l.servicio_id = v_servicio and not exists (select 1 from public.conta_lsr1_respaldo r where r.tabla = 'conta_linea' and r.clave = l.id::text);
    if v_n > 0 then raise exception 'lsr1: hay % cuotas nuevas en el servicio sin retención; no se vuelve atrás sin mirarlas.', v_n; end if;
    create temporary table lsr1_vuelta on commit drop as
      select l.id, public._conta_gc_cargo_esperado(l.id, date '2027-01-01') ->> 'cent' as cent
        from public.conta_lsr1_respaldo r join public.conta_linea l on r.tabla = 'conta_linea' and l.id = r.clave::uuid;
    update public.conta_linea l
       set servicio_id = (r.fila ->> 'servicio_id')::uuid, importe_propio = (r.fila ->> 'importe_propio')::numeric,
           updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
      from public.conta_lsr1_respaldo r where r.tabla = 'conta_linea' and l.id = r.clave::uuid;
    select count(*) into v_n from lsr1_vuelta v where public._conta_gc_cargo_esperado(v.id, date '2027-01-01') ->> 'cent' is distinct from v.cent;
    if v_n > 0 then raise exception 'lsr1: al volver atrás cambiaría lo que se cobra en % cuotas; no se cambia nada.', v_n; end if;
    delete from public.conta_servicio where id = v_servicio;
  end if;
  drop table public.conta_lsr1_respaldo;
end $$;
