-- supabase/staging/sql/20261223_ms37h7_cobros_en_duda_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1400 (QBO · los cobros en duda que se confundieron con otro de Sumied) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. La 1400 solo actúa en la empresa de QBO; aquí se le ponen envíos y asientos INVENTADOS (T11), sin claves
-- ajenas ni disparadores. Toca public.conta_erp10_envio.
--   1. Solo se vuelven a mirar los que señalan el asiento de otro envío de Sumied y nunca pidieron el alta. El resto se queda en duda.
--   2. Otra vez: no hace nada.
--   3. La vuelta atrás: el que no ha salido vuelve a la duda con su texto; el que ya está en ERP10 no se toca.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ms37h7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';
set local session_replication_role = replica;

create temp table _q on commit drop as
select n, que, ('00000000-0000-4000-8000-00000370' || lpad(n::text, 4, '0'))::uuid as id, empresa, estado, clase, status, alta, duda, doc, ej
  from (values
    -- Los de Sumied que ya están en ERP10: el 3/100 de 2026, y el 3/300 de 2025.
    (1, 'metido 100',              'qbo',  'en_erp10', 'asiento', 'validado', true,  null, 100, '2026'),
    (2, 'metido 300 de 2025',      'qbo',  'en_erp10', 'asiento', 'validado', true,  null, 300, '2025'),
    -- Los que se vuelven a mirar.
    (3, 'suelta uno',              'qbo',  'duda', 'asiento', 'validado', false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":100,"cuantos":1}', null, null),
    (4, 'suelta con más',          'qbo',  'duda', 'asiento', 'validado', false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":100,"cuantos":3}', null, null),
    -- Los que se quedan.
    (5, 'de otra persona',         'qbo',  'duda', 'asiento', 'validado', false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":200,"cuantos":1}', null, null),
    (6, 'mismo número, otro año',  'qbo',  'duda', 'asiento', 'validado', false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":300,"cuantos":1}', null, null),
    (7, 'ya pidió el alta',        'qbo',  'duda', 'asiento', 'validado', true,  '{"que":"asiento","ejercicio":"2026","serie":"3","documento":100,"cuantos":1}', null, null),
    (8, 'una factura',             'qbo',  'duda', 'emitida', 'validado', false, '{"que":"factura","ejercicio":"2026","serie":"3","documento":100,"cuantos":1}', null, null),
    (9, 'anulado en Sumied',       'qbo',  'duda', 'asiento', 'anulado',  false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":100,"cuantos":1}', null, null),
    (10, 'de otra empresa',        'otra', 'duda', 'asiento', 'validado', false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":100,"cuantos":1}', null, null),
    -- Otro día: el 3/500 es de Sumied y sigue bien, pero ese día hay otro suyo en ERP10 que aquí se anuló. Podría ser este, rehecho.
    (11, 'metido 500',             'qbo',  'en_erp10', 'asiento', 'validado', true,  null, 500, '2026'),
    (12, 'metido 501 y anulado',   'qbo',  'en_erp10', 'asiento', 'anulado',  true,  null, 501, '2026'),
    (13, 'puede ser el anulado',   'qbo',  'duda', 'asiento', 'validado', false, '{"que":"asiento","ejercicio":"2026","serie":"3","documento":500,"cuantos":2}', null, null)
  ) v(n, que, empresa, estado, clase, status, alta, duda, doc, ej);

insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, entry_date, series, number, concept, source_type, status, confidence, reason, validated_at, validated_by_name, hash, chain_seq, voided_by_entry_id, voided_at, void_reason)
select id, 'f4e8032d-510a-4e57-914c-4b67732d8655', case empresa when 'qbo' then '58e574ec-012a-4483-9f5b-3501cc023ba4' else '00000000-0000-4000-8000-000003709999' end::uuid,
       '00000000-0000-4000-8000-000003709998', case when n > 10 then date '2026-12-05' else date '2026-12-04' end, 9, 900000 + n, 'Inventado ms37h7', 'manual', status, 'seguro', 'Inventado', now(), 'Prueba ms37h7',
       md5(id::text), 9000000 + n, case when status = 'anulado' then id end, case when status = 'anulado' then now() end, case when status = 'anulado' then 'Inventado' end from _q;
insert into public.conta_erp10_envio (id, account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, motivo, intentos, duda, alta_pedida_en, cambiado_en)
select id, 'f4e8032d-510a-4e57-914c-4b67732d8655', case empresa when 'qbo' then '58e574ec-012a-4483-9f5b-3501cc023ba4' else '00000000-0000-4000-8000-000003709999' end::uuid,
       id, clase, estado, ej, case when doc is not null then '3' end, doc, case when estado = 'duda' then 'Ya está en ERP10 (inventado).' end, 1, duda::jsonb,
       case when alta then now() end, now() from _q;

create temp table _antes on commit drop as select e.* from public.conta_erp10_envio e join _q using (id);

-- 1 · Lo que se vuelve a mirar, y lo que se queda.
\i supabase/migrations/20261223T1400_ms37h7_cobros_en_duda_que_son_nuestros.sql
do $$
declare v text;
begin
  select string_agg(q.que, ', ' order by q.n) into v from _q q join public.conta_erp10_envio e using (id) join _antes a using (id) where to_jsonb(e) is distinct from to_jsonb(a);
  if v is distinct from 'suelta uno, suelta con más' then raise exception 'PRUEBA ms37h7 · 1: ha cambiado: %', v; end if;
  if exists (select 1 from public.conta_erp10_envio e join _q q using (id) where q.n in (3, 4)
              and (e.estado <> 'no_pudo' or e.intentos <> 1 or e.decision is not null or e.duda is null or e.alta_pedida_en is not null or e.cambiado_en > now() - interval '5 minutes')) then
    raise exception 'PRUEBA ms37h7 · 1: los que se vuelven a mirar no han quedado para la cola (o han quedado como «es otro»).';
  end if;
  raise notice 'PRUEBA ms37h7 · 1: se vuelven a mirar los dos que tocan; los otros siete en duda y lo que ya está en ERP10, como estaban.';
end $$;

-- 2 · Otra vez: nada.
create temp table _tras on commit drop as select e.* from public.conta_erp10_envio e join _q using (id);
\i supabase/migrations/20261223T1400_ms37h7_cobros_en_duda_que_son_nuestros.sql
do $$ begin
  if exists (select 1 from public.conta_erp10_envio e join _tras t using (id) where to_jsonb(e) is distinct from to_jsonb(t)) then raise exception 'PRUEBA ms37h7 · 2: la segunda vez ha tocado algo.'; end if;
  raise notice 'PRUEBA ms37h7 · 2: la segunda vez, nada.';
end $$;

-- 3 · La vuelta atrás, con uno ya salido.
update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '3', erp10_documento = 400, motivo = null where id = (select id from _q where n = 3);
\i supabase/vuelta-atras/20261223T1400_ms37h7_cobros_en_duda_que_son_nuestros.down.sql
do $$ begin
  if (select estado || ' ' || erp10_documento from public.conta_erp10_envio where id = (select id from _q where n = 3)) is distinct from 'en_erp10 400' then
    raise exception 'PRUEBA ms37h7 · 3: ha tocado el que ya está en ERP10.';
  end if;
  if (select estado || ' · ' || motivo from public.conta_erp10_envio where id = (select id from _q where n = 4)) is distinct from 'duda · Ya está en ERP10 (asiento 100) y 2 más que encajan.' then
    raise exception 'PRUEBA ms37h7 · 3: el que no ha salido no ha vuelto a la duda con su texto.';
  end if;
  raise notice 'PRUEBA ms37h7 · 3: la vuelta atrás devuelve a la duda el que no ha salido y no toca el que ya está.';
end $$;
rollback;
