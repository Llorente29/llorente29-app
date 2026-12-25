-- supabase/migrations/20261225T1410_vq3xsd_qbo_cobros_en_varios_asientos.sql
--
-- QBO · 12 COBROS DEL BANCO QUE ESTÁN EN EL LIBRO EN VARIOS ASIENTOS (del 11/11 al 13/12, 3.365,81 €). Solo la empresa de QBO (58e574ec-…).
-- Encargo de Julio, 25/12: el 4T completo, conciliado y preparado para el cierre.
--
-- Qué hace: ENLAZA cada uno con los suyos (33 asientos en total), con _bank_enlazar_varios de la 1400. No apunta, no cambia y no manda nada: los 33 ya están
-- en el libro y en ERP10, y el saldo no se mueve. No los nombra: los encuentra bank_asientos_juntos (mismo día, mismo banco, mismo cliente y la suma justa).
--
-- PARA, sin tocar nada, si no salen exactamente esos 12, esos 33 y esa suma, si a uno le valen dos grupos o si dos movimientos quieren el mismo.
--
-- autorizo: 20261225T1410_vq3xsd_qbo_cobros_en_varios_asientos.sql (encargo de Julio, 25/12).
-- destruye: update en bank_movement (los 12 pasan a conciliados), con su respaldo (conta_respaldo_vq3xsd_banco). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1410_vq3xsd_qbo_cobros_en_varios_asientos.down.sql

create table if not exists public.conta_respaldo_vq3xsd_banco (
  movement_id uuid primary key,
  antes       jsonb not null,
  asientos    uuid[] not null,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_vq3xsd_banco is
  'QBO · 12 cobros del banco enlazados con varios asientos (25/12): cada uno como estaba antes de la 20261225T1410 y sus asientos. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_vq3xsd_banco enable row level security;
revoke all on public.conta_respaldo_vq3xsd_banco from public, anon, authenticated;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r record; v_n int; v_movs int; v_asientos int; v_suma numeric; v_libro text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · cobros en varios asientos: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_vq3xsd_banco) then raise exception 'QBO · cobros en varios asientos: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  insert into public.conta_respaldo_vq3xsd_banco (movement_id, antes, asientos)
  select b.id, to_jsonb(b), g.entry_ids
    from public.bank_asientos_juntos(v_e, date '2026-11-01', date '2026-12-24') g
    join public.bank_movement b on b.company_id = v_e and b.treasury_account_id = g.treasury_account_id and b.op_date = g.fecha and b.amount = g.importe
   where g.importe > 0 and b.status in ('por_aclarar', 'propuesto');
  -- (Si a un movimiento le valieran dos grupos, la clave primaria del respaldo lo para.)
  select count(*), sum((antes->>'amount')::numeric), sum(cardinality(asientos)) into v_movs, v_suma, v_asientos from public.conta_respaldo_vq3xsd_banco;
  select count(distinct x) into v_n from public.conta_respaldo_vq3xsd_banco, unnest(asientos) x;
  if v_movs <> 12 or v_suma <> 3365.81 or v_asientos <> 33 or v_n <> 33 then
    raise exception 'QBO · cobros en varios asientos: salen % movimientos (%) y % asientos, % distintos; se midieron 12 (3365.81) y 33.', v_movs, v_suma, v_asientos, v_n;
  end if;
  -- Ninguno de esos asientos es de antes del 01/10/2026 ni de otra fecha que la de su cobro (lo dice el grupo); y el libro, como está ahora.
  select count(*) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(max(j.chain_seq), 0) into v_libro
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id where j.company_id = v_e;

  for r in select movement_id, asientos from public.conta_respaldo_vq3xsd_banco order by antes->>'op_date', movement_id loop
    perform public._bank_enlazar_varios(r.movement_id, r.asientos, 'seguro',
      format('Ya estaba apuntado en %s asientos de ese día y ese cliente, que suman justo el importe: se enlazan, no se apunta otra vez.', cardinality(r.asientos)), 'folvy', null);
  end loop;

  select count(distinct m.movement_id), count(distinct m.journal_entry_id), sum(m.amount) into v_movs, v_asientos, v_suma
    from public.conta_respaldo_vq3xsd_banco k join public.bank_movement b on b.id = k.movement_id and b.status = 'casado'
    join public.bank_match m on m.movement_id = k.movement_id and m.status = 'vivo' and m.kind = 'asiento' and not m.entry_created and m.journal_entry_id = any(k.asientos);
  if v_movs <> 12 or v_asientos <> 33 or v_suma <> 3365.81 then raise exception 'QBO · cobros en varios asientos: quedan % enlazados con % asientos (%).', v_movs, v_asientos, v_suma; end if;
  if v_libro <> (select count(*) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(max(j.chain_seq), 0)
                   from public.journal_entry j join public.journal_line l on l.entry_id = j.id where j.company_id = v_e) then
    raise exception 'QBO · cobros en varios asientos: enlazar ha movido el libro.';
  end if;
  raise notice 'QBO · cobros en varios asientos: 12 enlazados con sus 33 asientos (3.365,81 €). Ningún asiento nuevo.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
