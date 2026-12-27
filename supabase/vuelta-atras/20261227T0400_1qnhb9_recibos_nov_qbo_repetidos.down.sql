-- supabase/vuelta-atras/20261227T0400_1qnhb9_recibos_nov_qbo_repetidos.down.sql
--
-- Vuelta atrás: los catorce recibos, como estaban (del respaldo, fila a fila), con su línea de historia, y fuera el respaldo.
-- sin prueba con datos: staging no tiene a QBO (la tanda para por su guarda sin escribir respaldo) y la vuelta atrás sale sin hacer nada.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_recnov_respaldo') is null then return; end if;
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
    select c.account_id, c.company_id, c.id, c.estado, b.fila ->> 'estado', 'Vuelta atrás: el recibo, como estaba.', null
      from public.conta_recnov_respaldo b join public.conta_recibo_control c on c.id = b.id;
  update public.conta_recibo_control c
     set (estado, igualado_at, cambiado_at, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, arrastrado_cent, recargo_cent, sin_cargo,
          devuelto_el, motivo_devuelto, cobrado_el, lineas, anulado_motivo)
       = (select p.estado, p.igualado_at, p.cambiado_at, p.previsto_cent, p.mandado_cent, p.cobrado_cent, p.devuelto_cent, p.arrastrado_cent, p.recargo_cent, p.sin_cargo,
                 p.devuelto_el, p.motivo_devuelto, p.cobrado_el, p.lineas, p.anulado_motivo
            from jsonb_populate_record(null::public.conta_recibo_control, b.fila) p)
    from public.conta_recnov_respaldo b where c.id = b.id;
  drop table public.conta_recnov_respaldo;
end $$;
