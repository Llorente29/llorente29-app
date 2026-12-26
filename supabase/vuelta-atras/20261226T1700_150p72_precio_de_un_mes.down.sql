-- supabase/vuelta-atras/20261226T1700_150p72_precio_de_un_mes.down.sql
-- La vuelta atrás: las dos funciones de antes, de su respaldo, y la vista sin los precios por meses. La tabla se va solo si está
-- vacía: si ya hay algún precio puesto se queda, sin que cuente (lo que se cobra vuelve a ser el precio de siempre).
drop function if exists public.conta_linea_precio_guardar(uuid, uuid, date, date, numeric, text, boolean);
drop function if exists public.conta_linea_precio_quitar(uuid, uuid, boolean);
drop function if exists public._conta_linea_precio_notas(public.conta_linea, date, date, boolean);
drop function if exists public._conta_linea_precio_base(public.conta_linea, date);
drop function if exists public._conta_linea_precio_hueco(uuid, date, date, text);
drop function if exists public._conta_linea_precio_meses(date, date);
select public._restaurar_funcion('public.conta_linea_al_mes(uuid, date)', '20261226T1700_150p72_precio_de_un_mes');
select public._restaurar_funcion('public._conta_cuota_candado()', '20261226T1700_150p72_precio_de_un_mes');
drop view if exists public.conta_consulta_asignacion;
create or replace view public.conta_consulta_asignacion with (security_invoker = true) as
select l.account_id as cuenta_id, l.company_id as empresa_id, l.party_id as cliente_id, 'linea:' || l.id as id, l.tipo, l.servicio_id, l.nivel_id, null::uuid as paquete_id,
       l.detalle, l.empleado_nombre, l.importe_propio, l.periodo, l.desde, l.hasta, l.alta_el, l.baja_el, l.origen, l.suscripcion_gc_id
  from public.conta_linea l
union all
select c.account_id, c.company_id, c.party_id, 'paquete:' || c.id, 'cuota', null, null, c.paquete_id, null, null, null, 'mes', c.desde, c.hasta, c.alta_el, c.baja_el, 'manual', null
  from public.conta_cliente_paquete c;
comment on view public.conta_consulta_asignacion is
  'G04 · Lo que tiene cada cliente con cada empresa: sus líneas (un servicio, un nivel o un trabajador) y sus paquetes, de su mes «desde» a su mes «hasta». Con ellas calcula precio.ts.';
revoke all on public.conta_consulta_asignacion from public, anon, authenticated;
grant select on public.conta_consulta_asignacion to authenticated;
grant all on public.conta_consulta_asignacion to service_role;
do $$ begin
  if to_regclass('public.conta_linea_precio_mes') is not null and not exists (select 1 from public.conta_linea_precio_mes) then
    drop table public.conta_linea_precio_mes;
  end if;
end $$;
