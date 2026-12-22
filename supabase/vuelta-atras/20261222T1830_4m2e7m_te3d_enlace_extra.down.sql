-- Vuelta atrás de TE3d: quita lo nuevo y deja las dieciséis funciones cambiadas en caliente byte a byte como estaban (de su respaldo).
-- Con enlaces de pago de notas extra (pagados o no), notas extra por enlace o trabajos «por enlace» vivos, la vuelta atrás se niega: se perdería el rastro de un cobro.
do $$ begin
  if exists (select 1 from public.conta_enlace_pago where extra_nota_id is not null)
     or exists (select 1 from public.conta_extra_nota where medio = 'enlace')
     or exists (select 1 from public.conta_cargo_extra where medio = 'enlace' and anulado_at is null) then
    raise exception 'TE3d vuelta atrás: quedan trabajos extra por enlace de pago. Hay que sacarlos a mano antes (incluso anulados dejan su número y su rastro).';
  end if;
end $$;
select public._restaurar_funcion('public.conta_envio_factura_extra_empezar(uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_trabajo_extra_reanudar(uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public._conta_trabajo_extra_pausar_tras_devolucion()', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_extra_nota_avisada(uuid,integer,date,text,text,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_extra_nota_anular(uuid,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_extra_nota_emitir(uuid,integer)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_extra_nota_preparar(uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public._conta_extra_nota_cargo_quitado()', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_trabajo_extra_anular(uuid,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_cargo_extra_anular(uuid,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_trabajo_extra_aprobar(uuid,boolean,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_trabajo_extra_medios(uuid,uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public._s01_enlace_cobrar(uuid,numeric,text,text,text,date)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_enlace_pago_datos(text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._restaurar_funcion('public.conta_enlace_pago_ver(text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
drop function if exists public.conta_extra_notas_del_dia(uuid);
drop function if exists public._te3d_enlace_extra_cobrado(uuid, numeric, text, text, text, date);
drop function if exists public._conta_extra_nota_facturar_enlace(uuid);
drop function if exists public.conta_enlace_pago_extra(uuid);
drop index if exists public.conta_enlace_pago_extra_abierto;
alter table public.conta_enlace_pago drop constraint if exists conta_enlace_pago_de_que;
alter table public.conta_enlace_pago add constraint conta_enlace_pago_de_que
  check ((invoice_id is null) <> (recibo_id is null) and (recibo_id is null) = (importe_cent is null)) not valid;
alter table public.conta_enlace_pago validate constraint conta_enlace_pago_de_que;
alter table public.conta_enlace_pago drop column if exists extra_nota_id;
alter table public.conta_cargo_extra drop column if exists creado_por;
