-- supabase/vuelta-atras/20261201T0612_r23u_sin_decision_de_persona.down.sql
--
-- Vuelta atrás de la 0612 (R23u): conta_factura_revision exactamente como estaba, con lo que guardó la 0612: fuera las filas
-- que escribió y cada fila que tocó con sus campos de antes (primero las que estaban sustituidas, después las vivas: una sola
-- viva por factura). Después, su tabla fuera.
-- sin prueba con datos: solo actúa sobre la empresa de QBO (58e574ec…), que no está en staging; la pasa el ensayo en
-- producción (la vuelta atrás automática, con la cuenta r23u-serie3-y-revision.sql antes y después).

do $vuelta$ begin
  if to_regclass('public.conta_factura_revision_r23u') is null then return; end if;
  delete from public.conta_factura_revision where id in (select id from public.conta_factura_revision_r23u where nueva);
  update public.conta_factura_revision t set sustituido_por = b.sustituido_por, sustituido_por_id = b.sustituido_por_id, sustituido_at = b.sustituido_at
    from public.conta_factura_revision_r23u b where b.id = t.id and not b.nueva and b.sustituido_at is not null;
  update public.conta_factura_revision t set sustituido_por = b.sustituido_por, sustituido_por_id = b.sustituido_por_id, sustituido_at = b.sustituido_at
    from public.conta_factura_revision_r23u b where b.id = t.id and not b.nueva and b.sustituido_at is null;
end $vuelta$;
drop table if exists public.conta_factura_revision_r23u;
