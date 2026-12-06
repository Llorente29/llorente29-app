-- supabase/migrations/20261212T0105_a32_cobros_solo_en_sumied.sql
--
-- A32 · El emisor de diciembre (Julio, 06/12, 11:13) · 2 de 3: LOS COBROS DE LA SERIE 1 SE APUNTAN SOLO EN SUMIED, Y LO FACTURADO
-- NO SE TOCA.
-- Decisión 1 de Julio: desde diciembre de 2026, Sumied deja de mandar a Cegid los cobros de la serie 1 como incidencias («Añadir N
-- cobros a las facturas»): se apuntan solo en Sumied, como ya hace Contasimple (serie 3). Noviembre y antes, igual que estaban.
-- Cada línea sigue siendo una fila de conta_cegid_incidencia (la que leen la revisión, «Cobros y facturas del mes», el emisor y la
-- salida a ERP10), con todo lo suyo (cobro, cliente, concepto, texto, base), pero SIN incidencia en Cegid:
--   · solo_sumied (nueva, false por defecto): la línea se apuntó solo en Sumied y nunca estuvo en Cegid. La escribe
--     conta-cegid-mandar («mandar» y «mandar_banco») desde diciembre de 2026, ya «mandada» (viva) y sin número de Cegid.
--   · Una línea así no tiene número de incidencia ni está retirada de Cegid (la restricción lo asegura): «retirar», «deshacer»,
--     «leer de Cegid», «corregir en Cegid» y «Cambiar el cliente» no la buscan en Cegid.
-- Decisión 3 de Julio: «Cambiar el cliente» y «Repartir un cobro» se permiten en los cobros aún sin factura aunque el cliente ya
-- tenga factura ese mes; lo ya facturado sigue intocable y LO IMPIDE LA BASE (aquí): una línea cuyo cobro ya está en una factura
-- emitida (conta_gc_cobro_factura) no cambia de cliente, serie, concepto, texto, importe, cobro ni mes, no se deshace y no se
-- borra. Vale para todos los meses (hasta noviembre, lo facturado ya estaba retirado de Cegid y nada lo cambia).
-- No cambia ninguna fila: las de antes quedan con solo_sumied = false (medido el 06/12: de diciembre, 0 líneas; nada mandado a
-- Cegid). Tabla pequeña: la columna con valor por defecto constante no reescribe la tabla. Candado corto: si no lo coge en 3 s, para.
--
-- cambia: public.conta_cegid_incidencia · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261212T0105_a32_cobros_solo_en_sumied.down.sql (solo si no hay ninguna línea apuntada
-- solo en Sumied: si la hay, para y lo dice; no se borra nada).

set local lock_timeout = '3s';

alter table public.conta_cegid_incidencia add column if not exists solo_sumied boolean not null default false;
alter table public.conta_cegid_incidencia add constraint conta_cegid_incidencia_solo_sumied_ck
  check (not solo_sumied or (incidencia is null and retirada_at is null and retirada_incidencia is null));
comment on column public.conta_cegid_incidencia.solo_sumied is
  'A32 (Julio, 06/12) · La línea se apuntó solo en Sumied: desde diciembre de 2026 los cobros de la serie 1 no se mandan a Cegid. Nunca tuvo incidencia en Cegid (sin número ni retirada).';

-- Lo facturado no se toca: la base lo impide -------------------------------------------------------------------------------------
create or replace function public._conta_qbo_linea_facturada() returns trigger language plpgsql security definer set search_path = public as $$
declare v_num text;
begin
  select i.number_text into v_num from public.conta_gc_cobro_factura cf join public.customer_invoice i on i.id = cf.invoice_id
   where cf.company_id = old.company_id and cf.gc_id = old.gc_cobro_id limit 1;
  if v_num is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Esa línea ya está en una factura emitida (la %): no se borra.', v_num using errcode = '23514';
  end if;
  if (new.company_id, new.gc_cobro_id, new.mes, new.cliente, new.serie, new.concepto, new.texto, new.base, new.total, new.cantidad, new.precio, new.retencion_cent)
     is distinct from (old.company_id, old.gc_cobro_id, old.mes, old.cliente, old.serie, old.concepto, old.texto, old.base, old.total, old.cantidad, old.precio, old.retencion_cent)
     or (new.estado in ('deshecha', 'fallo') and new.estado is distinct from old.estado) then
    raise exception 'Esa línea ya está en una factura emitida (la %): ya no se cambia. Para corregirla, se hace una rectificativa.', v_num using errcode = '23514';
  end if;
  return new;
end $$;
comment on function public._conta_qbo_linea_facturada() is
  'A32 (Julio, 06/12) · Una línea de «Facturar el mes» cuyo cobro ya está en una factura emitida no cambia de cliente, serie, concepto, texto, importe, cobro ni mes, no se deshace y no se borra.';
revoke all on function public._conta_qbo_linea_facturada() from public, anon, authenticated;

create trigger conta_cegid_incidencia_ya_facturada before update or delete on public.conta_cegid_incidencia
  for each row execute function public._conta_qbo_linea_facturada();
