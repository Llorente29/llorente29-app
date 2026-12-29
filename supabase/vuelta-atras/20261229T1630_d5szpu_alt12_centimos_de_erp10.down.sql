-- supabase/vuelta-atras/20261229T1630_d5szpu_alt12_centimos_de_erp10.down.sql
-- ALT12 · Las siete funciones, como estaban, y fuera la nueva. Lo que ya entró con su marca se queda: es lo que dice ERP10.
-- Una carga a medias con un asiento descuadrado no se podría dar por buena después de esto: antes de pasarla, que no haya ninguna.
set local lock_timeout = '10s';
do $$ begin
  if exists (select 1 from public.journal_entry e where e.source_type = 'migrated' and e.status = 'borrador' and e.reasons @> '[{"decision": "descuadre-de-diez"}]'::jsonb)
     or exists (select 1 from public.import_run r where r.kind = 'carga' and r.program = 'erp10' and r.status = 'cargando') then
    raise exception 'ALT12: hay una carga de ERP10 a medias. Primero se acaba o se deshace.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_alta_sociedad_comprobar(uuid,uuid)', '20261229T1630');
select public._restaurar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261229T1630');
select public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261229T1630');
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261229T1630');
select public._restaurar_funcion('public.conta_erp10_cambio_igualar(uuid,text,jsonb,text)', '20261229T1630');
select public._restaurar_funcion('public.journal_entry_inalterable()', '20261229T1630');
select public._restaurar_funcion('public.conta_motivos_para_validar(uuid)', '20261229T1630');
drop function if exists public._conta_traer_marcar_descuadre(uuid);
