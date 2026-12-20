-- Vuelta atrás de TE1: quita lo nuevo y deja el disparador y la función de C7b3 como estaban (se vuelven a cargar de su migración).
drop trigger if exists conta_recibo_trabajo_extra_pausa on public.conta_recibo;
drop function if exists public._conta_trabajo_extra_pausar_tras_devolucion();
drop function if exists public.conta_trabajo_extra_umbral_guardar(uuid, integer);
drop function if exists public.conta_trabajo_extra_medio_preferido(uuid, uuid, text);
drop function if exists public.conta_trabajo_extra_medios(uuid, uuid);
drop function if exists public.conta_trabajo_extra_reanudar(uuid);
drop function if exists public.conta_trabajo_extra_anular(uuid, text);
drop function if exists public.conta_trabajo_extra_aprobar(uuid, boolean, text);
-- Con plazos pendientes de visto bueno o en pausa, la vuelta atrás los metería en la nota sin aprobar: se niega hasta que se decidan o se quiten.
do $$ begin
  if exists (select 1 from public.conta_cargo_extra where anulado_at is null and (estado_aprobacion = 'pendiente' or pausado_at is not null or medio <> 'domiciliacion')) then
    raise exception 'TE1 vuelta atrás: quedan trabajos extra pendientes, en pausa o por enlace. Apruébalos, recházalos o quítalos antes.';
  end if;
end $$;
-- La anadir de C7b3 llama a la nueva: se repone la original antes de quitar la nueva.
-- La nueva anadir sale; las tres funciones cambiadas vuelven byte a byte de su respaldo.
select public._restaurar_funcion('public.conta_cargo_extra_anadir(uuid,uuid,text,integer,numeric,boolean,text)', '20261220T0900_w3k7pe_te1_trabajo_extra');
select public._restaurar_funcion('public._conta_cargo_extra_tras_borrar()', '20261220T0900_w3k7pe_te1_trabajo_extra');
select public._restaurar_funcion('public._conta_cargo_extra_fusionar()', '20261220T0900_w3k7pe_te1_trabajo_extra');
drop function if exists public.conta_trabajo_extra_anadir(uuid, uuid, uuid, text, integer, text, integer, text, text, text, numeric, boolean);
drop function if exists public._conta_cargo_extra_tocar_nota(uuid, uuid, text, uuid, text, integer, integer, text);
alter table public.conta_cobro_cliente drop column if exists medio_extra;
alter table public.conta_gestoria_ajustes drop column if exists umbral_visto_bueno_cent;
alter table public.conta_cargo_extra drop constraint if exists conta_cargo_extra_te1_ck;
alter table public.conta_cargo_extra drop column if exists servicio_id, drop column if exists trabajo_id, drop column if exists plazo, drop column if exists plazos,
  drop column if exists forma, drop column if exists medio, drop column if exists pedido_por, drop column if exists estado_aprobacion, drop column if exists aprobado_por,
  drop column if exists aprobado_por_name, drop column if exists aprobado_at, drop column if exists aviso_enviado_at, drop column if exists pausado_at, drop column if exists pausado_motivo;
