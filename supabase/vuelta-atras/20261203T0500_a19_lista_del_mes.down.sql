-- supabase/vuelta-atras/20261203T0500_a19_lista_del_mes.down.sql
--
-- A19 · Vuelta atrás de la 20261203T0500, en orden inverso:
--   6. diciembre de QBO Integrity como estaba, fila a fila, desde su respaldo: fuera el historial que no estaba, fuera los
--      recibos que no estaban y los demás con sus valores de antes; y fuera los dos respaldos;
--   5. fuera la función que lee la pantalla;
--   4. la función de igualar, la de antes, desde su respaldo (byte a byte);
--   3. fuera el estado en palabras;
--   2. los CHECK del estado, los de antes (PARA si queda algún «anulado»: no se borra nada a ciegas);
--   1. fuera las cinco columnas.
-- PARA si falta el respaldo de diciembre: sin él no se puede dejar como estaba.

do $$ begin
  if to_regclass('public.conta_recibo_control_a19_respaldo') is null or to_regclass('public.conta_recibo_control_evento_a19_respaldo') is null then
    raise exception 'A19 · vuelta atrás: falta el respaldo de diciembre (conta_recibo_control_a19_respaldo). No se toca nada.';
  end if;
end $$;

-- 6 · Diciembre de QBO Integrity, como estaba
delete from public.conta_recibo_control_evento e
  using public.conta_recibo_control r
  where r.id = e.recibo_id and r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12'
    and not exists (select 1 from public.conta_recibo_control_evento_a19_respaldo b where b.id = e.id);
delete from public.conta_recibo_control r
  where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12'
    and not exists (select 1 from public.conta_recibo_control_a19_respaldo b where b.id = r.id);
update public.conta_recibo_control r set
    account_id = b.account_id, party_id = b.party_id, mes = b.mes, estado = b.estado, previsto_cent = b.previsto_cent, mandado_cent = b.mandado_cent,
    cobrado_cent = b.cobrado_cent, devuelto_cent = b.devuelto_cent, sin_cargo = b.sin_cargo, devuelto_el = b.devuelto_el, motivo_devuelto = b.motivo_devuelto,
    lineas = b.lineas, igualado_at = b.igualado_at, cambiado_at = b.cambiado_at
  from public.conta_recibo_control_a19_respaldo b
  where b.id = r.id;
do $$ begin
  if (select count(*) from public.conta_recibo_control where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = '2026-12')
     <> (select count(*) from public.conta_recibo_control_a19_respaldo) then
    raise exception 'A19 · vuelta atrás: diciembre de QBO no ha quedado con los recibos del respaldo.';
  end if;
end $$;
drop table public.conta_recibo_control_evento_a19_respaldo;
drop table public.conta_recibo_control_a19_respaldo;

-- 5 · La lectura de la pantalla
drop function if exists public.conta_lista_del_mes(uuid, text);

-- 4 · Igualar, la de antes
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261203T0500_a19_lista_del_mes');

-- 3 · El estado en palabras
drop function if exists public.conta_recibo_estado_en_palabras(text);

-- 2 · Los CHECK de antes (un «anulado» que quede no se borra a ciegas: PARA y lo dice)
do $$ begin
  if exists (select 1 from public.conta_recibo_control where estado = 'anulado') or exists (select 1 from public.conta_recibo_control_evento where 'anulado' in (a, de)) then
    raise exception 'A19 · vuelta atrás: quedan recibos anulados fuera de diciembre de QBO (los dejó la lectura de GoCardless con la función nueva). Míralos antes de deshacer.';
  end if;
end $$;
alter table public.conta_recibo_control drop constraint if exists conta_recibo_control_estado_check;
alter table public.conta_recibo_control add constraint conta_recibo_control_estado_check
  check (estado in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable'));
alter table public.conta_recibo_control_evento drop constraint if exists conta_recibo_control_evento_a_check;
alter table public.conta_recibo_control_evento add constraint conta_recibo_control_evento_a_check
  check (a in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable'));
alter table public.conta_recibo_control_evento drop constraint if exists conta_recibo_control_evento_de_check;
alter table public.conta_recibo_control_evento add constraint conta_recibo_control_evento_de_check
  check (de is null or de in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable'));

-- 1 · Las columnas
alter table public.conta_recibo_control
  drop column if exists forma_pago,
  drop column if exists arrastrado_cent,
  drop column if exists recargo_cent,
  drop column if exists cobrado_el,
  drop column if exists anulado_motivo;
