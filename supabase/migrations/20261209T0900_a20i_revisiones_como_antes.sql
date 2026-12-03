-- supabase/migrations/20261209T0900_a20i_revisiones_como_antes.sql
--
-- A20i · Las revisiones del 1008 y del 1266 (serie 1, noviembre), otra vez como estaban antes de la A20g; el visto bueno de la
-- A20g (203 · 24.931,81) se queda. «Emitir las facturas» para (03/12, 21:42): «Falta 1 factura por revisar de las 218», y en
-- «Revisar las facturas» no sale nada que revisar. La pantalla de revisar compara cada revisión con lo MANDADO de su factura
-- (r22/revision.ts, estadoDe: mandadoCent), también lo que «No se factura»: la A20g dejó el 1008 sin revisión y el 1266 con
-- 284,00 (lo que se factura), y la pantalla los ve sin revisar o cambiados. El visto bueno, en cambio, ya es el del lote que
-- se emite (A20g y, en pantalla, A20h #948). Esta tanda deshace SOLO la parte de las revisiones de la A20g:
--   · la revisión del 1008 (60,00) y la del 1266 (1.284,00) que la A20g sustituyó, otra vez vivas, exactamente como estaban;
--   · la del 1266 de 284,00 que puso la A20g, fuera.
-- No toca el visto bueno, ni correcciones, ni lo mandado, ni la serie 3. No manda ni emite.
-- Que las revisiones cuenten lo mandado y el visto bueno lo que se factura es el fallo de fondo, apuntado para arreglarlo en el
-- código (pendientes, punto 35).
--
-- Guarda, antes de escribir nada: el visto bueno vivo de la serie 1 es el de la A20g (203 · 24.931,81); hay exactamente una
-- revisión del 1008 y una del 1266 sustituidas por la A20g, y la viva del 1266 es la de la A20g (284,00); el 1008 no tiene
-- revisión viva; nada emitido de la serie 1 de noviembre. Si algo no es así, PARA sin tocar nada.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11). Nada en el camino del pedido.
--
-- destruye: update y delete sobre conta_factura_revision. Pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0900_a20i_revisiones_como_antes.down.sql

create table if not exists public.conta_respaldo_a20i (
  id     uuid primary key,
  antes  jsonb not null,
  at     timestamptz not null default now()
);
comment on table public.conta_respaldo_a20i is 'A20i · Las 3 revisiones del 1008 y del 1266 que la 0900 cambia (tal como estaban): para la vuelta atrás.';
alter table public.conta_respaldo_a20i enable row level security;
revoke all on public.conta_respaldo_a20i from public, anon, authenticated;

do $rev$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_mes   constant date := date '2026-11-01';
  v_marca constant text := 'Lo que se factura, sin lo que no se factura (tanda A20g)';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20i · 0900: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if (select count(*) from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null
        and facturas = 203 and round(total * 100) = 2493181) <> 1 then
    raise exception 'A20i · 0900: el visto bueno vivo de la serie 1 no es el de la A20g (203 · 24.931,81): PARA.';
  end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_por = v_marca and round(total * 100) = 6000) <> 1
     or (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_por = v_marca and round(total * 100) = 128400) <> 1 then
    raise exception 'A20i · 0900: no están las dos revisiones que sustituyó la A20g (1008 · 60,00 y 1266 · 1.284,00): PARA.';
  end if;
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_at is null) then
    raise exception 'A20i · 0900: el 1008 ya tiene una revisión viva: PARA.';
  end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_at is null) <> 1
     or not exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_at is null
                      and round(total * 100) = 28400 and por_decision like '%(A20g)') then
    raise exception 'A20i · 0900: la revisión viva del 1266 no es la de la A20g (284,00): PARA.';
  end if;
  if exists (select 1 from public.conta_factura_sumied_emitida where company_id = v_e and mes = '2026-11' and serie = '1') then
    raise exception 'A20i · 0900: ya hay facturas emitidas de la serie 1 de noviembre: PARA.';
  end if;

  insert into public.conta_respaldo_a20i (id, antes)
  select r.id, to_jsonb(r) from public.conta_factura_revision r
   where r.company_id = v_e and r.mes = v_mes and r.serie = '1' and r.cliente in (1008, 1266)
     and ((r.sustituido_at is null and r.por_decision like '%(A20g)') or r.sustituido_por = v_marca);
  delete from public.conta_factura_revision
   where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_at is null and por_decision like '%(A20g)';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20i · 0900: % revisiones del 1266 quitadas en vez de 1: PARA.', v_n; end if;
  update public.conta_factura_revision set sustituido_at = null, sustituido_por = null, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '1' and cliente in (1008, 1266) and sustituido_por = v_marca;
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'A20i · 0900: % revisiones devueltas en vez de 2: PARA.', v_n; end if;

  -- Al acabar: 204 revisiones vivas «bien» por 25.991,81 (como antes de la A20g) y el visto bueno, el de la A20g.
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and estado = 'bien') <> 204
     or (select round(sum(total) * 100) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and estado = 'bien') <> 2599181 then
    raise exception 'A20i · 0900: después, las revisiones vivas de la serie 1 no son 204 · 25.991,81: PARA.';
  end if;
  raise notice 'A20i · 0900: las revisiones del 1008 y del 1266, como antes de la A20g; el visto bueno, el de lo que se factura.';
end $rev$;
