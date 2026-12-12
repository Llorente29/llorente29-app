-- supabase/migrations/20261209T0900_a20i_revisiones_como_antes.sql
--
-- A20i · La revisión del 1008 (serie 1, noviembre), otra vez como estaba antes de la A20g; el visto bueno de la A20g (203 ·
-- 24.931,81) se queda. «Emitir las facturas» para (03/12, 21:42): «Falta 1 factura por revisar de las 218», y en «Revisar las
-- facturas» no sale nada que revisar. La pantalla de revisar compara cada revisión con lo MANDADO de su factura (r22/revision.ts,
-- estadoDe: mandadoCent), también lo que «No se factura»: la A20g dejó el 1008 (cuya única línea, 60,00, ya está en la 1/2524)
-- sin revisión, y la pantalla lo cuenta sin revisar aunque no lo enseña. (El 1266 ya lo volvió a dar por bueno Julio a las 21:13,
-- con 1.284,00.) Esta tanda devuelve SOLO la revisión del 1008 que sustituyó la A20g, exactamente como estaba.
-- No toca el visto bueno, ni el 1266, ni correcciones, ni lo mandado, ni la serie 3. No manda ni emite.
-- Que las revisiones cuenten lo mandado y el visto bueno lo que se factura es el fallo de fondo, apuntado para arreglarlo en el
-- código (pendientes, punto 35).
--
-- Guarda, antes de escribir nada: el visto bueno vivo de la serie 1 es el de la A20g (203 · 24.931,81); el 1008 no tiene revisión
-- viva y tiene exactamente una sustituida por la A20g (60,00); nada emitido de la serie 1 de noviembre. Si algo no es así, PARA.
-- Al acabar: 204 revisiones vivas en la serie 1 y la del 1008 de 60,00; si no, PARA.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11). Nada en el camino del pedido.
--
-- destruye: update sobre conta_factura_revision. Pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0900_a20i_revisiones_como_antes.down.sql

create table if not exists public.conta_respaldo_a20i (
  id     uuid primary key,
  antes  jsonb not null,
  at     timestamptz not null default now()
);
comment on table public.conta_respaldo_a20i is 'A20i · La revisión del 1008 que la 0900 devuelve (tal como estaba): para la vuelta atrás.';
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
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_at is null) then
    raise exception 'A20i · 0900: el 1008 ya tiene una revisión viva: PARA.';
  end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_por = v_marca
        and estado = 'bien' and round(total * 100) = 6000) <> 1 then
    raise exception 'A20i · 0900: el 1008 no tiene exactamente una revisión «bien» de 60,00 sustituida por la A20g: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_sumied_emitida where company_id = v_e and mes = '2026-11' and serie = '1') then
    raise exception 'A20i · 0900: ya hay facturas emitidas de la serie 1 de noviembre: PARA.';
  end if;

  insert into public.conta_respaldo_a20i (id, antes)
  select r.id, to_jsonb(r) from public.conta_factura_revision r
   where r.company_id = v_e and r.mes = v_mes and r.serie = '1' and r.cliente = 1008 and r.sustituido_por = v_marca;
  update public.conta_factura_revision set sustituido_at = null, sustituido_por = null, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_por = v_marca;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20i · 0900: % revisiones devueltas en vez de 1: PARA.', v_n; end if;

  -- Al acabar: 204 revisiones vivas en la serie 1 y la del 1008, de 60,00.
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null) <> 204
     or (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_at is null and round(total * 100) = 6000) <> 1 then
    raise exception 'A20i · 0900: después, la serie 1 no tiene 204 revisiones vivas con la del 1008: PARA.';
  end if;
  raise notice 'A20i · 0900: la revisión del 1008, como antes de la A20g; el visto bueno, el de lo que se factura.';
end $rev$;
