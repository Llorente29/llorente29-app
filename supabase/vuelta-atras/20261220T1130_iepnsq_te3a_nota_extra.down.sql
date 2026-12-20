-- Vuelta atrás de TE3a: quita lo nuevo y deja las cuatro funciones cambiadas en caliente byte a byte como estaban (de su respaldo).
-- Con notas extra con número (una anulada también: su número no se puede perder de la serie) o cargos «aparte» vivos, la vuelta atrás se niega: se cobrarían (o se perderían) sin su nota. Primero se anulan o se cobran.
do $$ begin
  if exists (select 1 from public.conta_extra_nota where estado not in ('cancelada', 'anulada') or numero is not null)
     or exists (select 1 from public.conta_cargo_extra where forma = 'aparte' and anulado_at is null) then
    raise exception 'TE3a vuelta atrás: quedan trabajos extra «aparte» vivos. Anúlalos o cóbralos antes.';
  end if;
end $$;
drop trigger if exists trg_conta_gc_cobro_factura_te3_nota on public.conta_gc_cobro_factura;
drop function if exists public._conta_te3_cobro_de_nota_extra();
drop trigger if exists conta_cargo_extra_quita_nota on public.conta_cargo_extra;
drop function if exists public._conta_extra_nota_cargo_quitado();
select public._restaurar_funcion('public.conta_trabajo_extra_anular(uuid,text)', '20261220T1130_iepnsq_te3a_nota_extra');
select public._restaurar_funcion('public.conta_cargo_extra_anular(uuid,text)', '20261220T1130_iepnsq_te3a_nota_extra');
-- Las funciones cambiadas vuelven de su respaldo (antes de quitar conta_extra_nota_preparar, que la nueva anadir llama).
select public._restaurar_funcion('public.conta_trabajo_extra_aprobar(uuid,boolean,text)', '20261220T1130_iepnsq_te3a_nota_extra');
select public._restaurar_funcion('public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean)', '20261220T1130_iepnsq_te3a_nota_extra');
select public._restaurar_funcion('public._conta_cargo_extra_tras_borrar()', '20261220T1130_iepnsq_te3a_nota_extra');
select public._restaurar_funcion('public._conta_cargo_extra_fusionar()', '20261220T1130_iepnsq_te3a_nota_extra');
drop function if exists public.conta_extra_notas(uuid, uuid);
drop function if exists public.conta_extra_nota_anular(uuid, text);
drop function if exists public.conta_extra_nota_emitir(uuid, integer);
drop function if exists public.conta_extra_nota_preparar(uuid);
drop function if exists public._conta_extra_cargo_el(date);
drop function if exists public._conta_extra_mandato_vivo(uuid, uuid);
drop function if exists public._conta_extra_nota_evento(uuid, text, text, jsonb, text);
drop trigger if exists conta_extra_nota_fija on public.conta_extra_nota;
drop table if exists public.conta_extra_nota_evento;
drop table if exists public.conta_extra_nota;
drop function if exists public._conta_extra_nota_fija();
