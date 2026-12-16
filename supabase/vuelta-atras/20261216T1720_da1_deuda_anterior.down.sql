-- supabase/vuelta-atras/20261216T1720_da1_deuda_anterior.down.sql
--
-- DA1 · La vuelta atrás de la 1720: las dos funciones vuelven a las de antes desde su respaldo (byte a byte), se rehacen
-- desde diciembre los recibos de las empresas que tenían deuda anterior (para que no quede su línea) y fuera las funciones
-- nuevas, lo cobrado por otra vía de esas deudas («deuda:…») y la tabla.
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261216T1720_da1_deuda_anterior');
select public._restaurar_funcion('public.conta_impagados(uuid,date)', '20261216T1720_da1_deuda_anterior');
do $$
declare r record;
begin
  if to_regclass('public.conta_deuda_anterior') is not null then
    delete from public.conta_gc_cobro_otra_via where gc_id like 'deuda:%';
    for r in select distinct company_id from public.conta_deuda_anterior loop
      perform public._conta_recibos_control_rehacer_desde(r.company_id, date '2026-12-01');
    end loop;
  end if;
end $$;
drop function if exists public.conta_deuda_anterior_lista(uuid);
drop function if exists public.conta_deuda_anterior_guardar(uuid, uuid, text, date, numeric, text, text);
drop function if exists public.conta_deuda_anterior_quitar(uuid, uuid, text);
drop function if exists public.conta_deuda_anterior_cobrada(uuid, uuid, text, date, text);
drop table if exists public.conta_deuda_anterior;
