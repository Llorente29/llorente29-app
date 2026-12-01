-- supabase/migrations/20261201T0612_r23u_sin_decision_de_persona.sql
--
-- R23u (Julio, 01/12: «no acepto un "revisada" que nadie revisó») · Las facturas de noviembre de QBO marcadas «Revisada al
-- decidir» se vuelven a mirar con la regla corregida de la 0610: solo cuenta la decisión de una PERSONA, nunca la
-- sincronización de GoCardless ni otro proceso automático. Cambio de datos sobre lo que existe: SOLO con «autorizo». Solo
-- escribe en conta_factura_revision. No habla con Cegid, GoCardless ni Bitrix24; no manda ni emite.
--
-- Cada factura marcada se mira como si esa marca no estuviera (con la revisión que tenía antes, si la tenía):
--   · si ya no viene de una decisión de una persona, la marca se quita (queda sustituida, guardada, con «R23u · sin decisión
--     de una persona») y la factura vuelve a como estaba antes de la marca: sin revisar, o con su «Está bien» de antes;
--   · si viene de una decisión de una persona distinta de la que decía, se escribe la buena;
--   · si dice lo mismo, no se toca.
-- Medido en SOLO LECTURA el 01/12: de las 20 marcadas, 2 lo estaban por la sincronización de GoCardless del 01/12 a las 00:00
-- («unir su GoCardless a la ficha»): la 1/725 (no tiene otra decisión de una persona: queda sin revisar) y la 1/1001 (su ficha
-- se ató al código y se juntó con la otra el 30/11, decisión de QBO vía Julio en la tanda R23n: queda revisada al decidir
-- por eso). Las otras 18 vienen de decisiones de una persona y no se tocan. Para si cambian más de 3.
-- Lo que cambia queda en conta_factura_revision_r23u, para que la vuelta atrás lo deje exactamente como estaba.
-- Sin la empresa de QBO (staging), no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261201T0612_r23u_sin_decision_de_persona.down.sql

create table if not exists public.conta_factura_revision_r23u (
  id                uuid primary key,
  sustituido_por    text,
  sustituido_por_id uuid,
  sustituido_at     timestamptz,
  nueva             boolean not null default false
);
comment on table public.conta_factura_revision_r23u is
  'R23u · 0612 · Lo que la 0612 cambió en conta_factura_revision (cómo estaba cada fila antes y las filas que escribió), para su vuelta atrás exacta. Solo la usan la 0612 y su vuelta atrás.';
alter table public.conta_factura_revision_r23u enable row level security;
revoke all on public.conta_factura_revision_r23u from public, anon, authenticated;

do $sinpersona$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r public.conta_factura_revision; p public.conta_factura_revision; n public.conta_factura_revision;
  v_quita text[] := '{}'; v_cambia text[] := '{}';
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'R23u · 0612: sin la empresa de QBO, nada que hacer.';
    return;
  end if;
  for r in select * from public.conta_factura_revision
            where company_id = v_e and mes = '2026-11-01' and sustituido_at is null and por_decision is not null order by serie, cliente loop
    p := null; n := null;
    select * into p from public.conta_factura_revision
     where company_id = v_e and mes = r.mes and serie = r.serie and cliente = r.cliente and sustituido_por = 'Revisada al decidir' and id <> r.id
     order by sustituido_at desc limit 1;
    insert into public.conta_factura_revision_r23u (id, sustituido_por, sustituido_por_id, sustituido_at) values (r.id, r.sustituido_por, r.sustituido_por_id, r.sustituido_at)
    on conflict (id) do nothing;
    if p.id is not null then
      insert into public.conta_factura_revision_r23u (id, sustituido_por, sustituido_por_id, sustituido_at) values (p.id, p.sustituido_por, p.sustituido_por_id, p.sustituido_at)
      on conflict (id) do nothing;
    end if;
    -- La factura como estaba antes de la marca.
    update public.conta_factura_revision set sustituido_por = 'R23u · sin decisión de una persona', sustituido_por_id = null, sustituido_at = now() where id = r.id;
    if p.id is not null then
      update public.conta_factura_revision set sustituido_por = null, sustituido_por_id = null, sustituido_at = null where id = p.id;
    end if;
    -- Con la regla de la 0610.
    if public._conta_factura_revisar_por_decision(v_e, '2026-11', r.serie, r.cliente) then
      select * into n from public.conta_factura_revision
       where company_id = v_e and mes = r.mes and serie = r.serie and cliente = r.cliente and sustituido_at is null;
      if n.por_decision is not distinct from r.por_decision and n.quien is not distinct from r.quien and n.decision_at is not distinct from r.decision_at and n.total = r.total then
        -- Dice lo mismo: se deja como estaba.
        delete from public.conta_factura_revision where id = n.id;
        update public.conta_factura_revision t set sustituido_por = b.sustituido_por, sustituido_por_id = b.sustituido_por_id, sustituido_at = b.sustituido_at
          from public.conta_factura_revision_r23u b where b.id = t.id and t.id = p.id;
        update public.conta_factura_revision t set sustituido_por = b.sustituido_por, sustituido_por_id = b.sustituido_por_id, sustituido_at = b.sustituido_at
          from public.conta_factura_revision_r23u b where b.id = t.id and t.id = r.id;
        delete from public.conta_factura_revision_r23u where id in (r.id, p.id);
        continue;
      end if;
      insert into public.conta_factura_revision_r23u (id, nueva) values (n.id, true);
      v_cambia := array_append(v_cambia, r.serie || '/' || r.cliente || ' (' || n.por_decision || ')');
    else
      v_quita := array_append(v_quita, r.serie || '/' || r.cliente);
    end if;
  end loop;
  if cardinality(v_quita) + cardinality(v_cambia) > 3 then
    raise exception 'R23u · 0612: cambiarían % facturas (medidas: 2). Algo es distinto de lo medido: PARA.', cardinality(v_quita) + cardinality(v_cambia);
  end if;
  raise notice 'R23u · 0612: sin decisión de una persona, sin la marca: %. Con otra decisión de una persona: %.',
    coalesce(nullif(array_to_string(v_quita, ', '), ''), 'ninguna'), coalesce(nullif(array_to_string(v_cambia, '; '), ''), 'ninguna');
end $sinpersona$;
