-- supabase/vuelta-atras/20261231T0130_d5szpu_alt14_asientos_permitidos.down.sql
-- ALT14 · Las cuatro funciones, como estaban, y fuera las cuatro nuevas y la lista. Lo que ya entró con su permiso se queda: es lo que dice ERP10, y su marca lo lleva.
set local lock_timeout = '10s';
do $$ begin
  if exists (select 1 from public.journal_entry e where e.source_type = 'migrated' and e.status = 'borrador' and e.reasons @> '[{"decision": "descuadre-de-diez"}]'::jsonb)
     or exists (select 1 from public.import_run r where r.kind = 'carga' and r.program = 'erp10' and r.status = 'cargando') then
    raise exception 'ALT14: hay una carga de ERP10 a medias. Primero se acaba o se deshace.';
  end if;
  if exists (select 1 from public.conta_alta_sociedad s join public.conta_alta_asiento_permitido p on p.account_id = s.account_id and p.codigo = s.codigo where s.estado in ('pendiente', 'en_curso')) then
    raise exception 'ALT14: una de las sociedades de la lista está entrando. Primero se acaba o se aparta.';
  end if;
end $$;
-- En una base sin ALT12 (staging) no se cambiaron.
select public._restaurar_funcion('public.conta_alta_sociedad_comprobar(uuid,uuid)', '20261231T0130') where to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is not null;
select public._restaurar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261231T0130') where to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is not null;
select public._restaurar_funcion('public._conta_traer_marcar_descuadre(uuid)', '20261231T0130') where to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is not null;
select public._restaurar_funcion('public.conta_motivos_para_validar(uuid)', '20261231T0130') where to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is not null;
drop function if exists public._conta_alta_linea_sin_cuenta(uuid);
drop function if exists public._conta_alta_cuenta_permitida(uuid, text, jsonb);
drop function if exists public._conta_descuadre_permitido_de(uuid, text, text, date, numeric);
drop function if exists public._conta_descuadre_permitido(uuid, text, text, text, date, numeric);
drop table if exists public.conta_alta_asiento_permitido;
