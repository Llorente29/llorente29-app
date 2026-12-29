-- supabase/migrations/20261229T2200_9lggu4_qbo_traspaso_suplidos.sql
--
-- QBO · LO QUE HAY DE SUPLIDOS EN LA 521 Y EN LA 438, A LA 555 DE CADA CLIENTE. Solo la empresa de QBO (58e574ec-…). Julio, 29/12: «vamos a usar en lo que queda de año
-- la 555, mueve todo a esas subcuentas». Ni nombres ni NIF aquí (T11): cada cuenta sale de la ficha de su cliente.
--
-- Trece asientos de traspaso, sin IVA y sin tocar el banco ni ningún apunte que ya estuviera:
--   · Lo abierto a 31/10, con fecha 31/10 (7): 67,00 y 889,61 pagados y sin facturar desde 2025; dos provisiones de 1.000,00; el certificado de 27,27 que estaba en la 555 de
--     la socia (55500023) y es de su sociedad; y dos provisiones para suplidos que se apuntaron como anticipos de clientes, 800,00 y 500,00 (sus conceptos dicen «suplido»).
--   · Lo de noviembre, con fecha 30/11 (3): 200,00, 686,40 y 557,96. Lo de diciembre, con fecha 29/12 (3): 250,53, 1.000,00 y 111,70.
-- Lo demás de la 438 se queda: son anticipos de honorarios o cobros sin identificar. Pasan solos a ERP10, con sus subcuentas nuevas.
--
-- Y OCTUBRE A SU FECHA (segundo bloque): ERP10 no deja cambiar la fecha de un asiento (contesta que sí y lo deja igual: probado hoy con el de 0,55, FEC1). Los 25 de octubre
-- que están con fecha 01/11 (los 23 de la 2140 y los dos del Registro Mercantil) se quedan como están, y se apunta su suma, cuenta a cuenta, el 31/10, con su inverso el 01/11.
-- Así el banco a 31/10 da lo que dice el banco, 62.156,96, y desde el 01/11 no cambia nada. Sin IVA. Se retiran las 23 peticiones de fecha.
--
-- PARA, sin tocar nada, si un saldo no es el medido el 29/12. La segunda vez no hace nada. Va detrás de la 2150 (usa sus funciones).
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Se deshace con su contraasiento.

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_quien constant text := 'Claude (suplidos a la 555, Julio 29/12)';
  v_anticipos uuid; r record; v_r jsonb; v_id uuid; v_n int; v_hacia text; v_nombre text; v_concepto text; v_mal text; v_438 numeric; v_438b numeric; v_banco numeric; v_bancob numeric;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · suplidos: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and validated_by_name = v_quien) then raise notice 'QBO · suplidos: ya estaba hecho.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e::text, 0));

  -- «saldo»: el neto (debe menos haber) que hay que sacar de esa cuenta. «tercero»: la ficha del cliente, que da nombre a su 555; sin ella, el de la propia cuenta.
  create temp table _sup (n int primary key, fecha date not null, de text not null, saldo numeric not null, tercero uuid) on commit drop;
  insert into _sup values
    (1,  '2026-10-31', '52100019',    67.00, '6ec6a03e-593c-45e6-9feb-0d1ab34b6a22'),
    (2,  '2026-10-31', '52100072',   889.61, 'cfe676bf-75b2-4bf7-94da-4a7bfd9a58e9'),
    (3,  '2026-10-31', '52100080', -1000.00, 'eef6899b-7d56-4872-9747-abe17f281ca9'),
    (4,  '2026-10-31', '55500023',    27.27, 'eef6899b-7d56-4872-9747-abe17f281ca9'),
    (5,  '2026-10-31', '52100081', -1000.00, 'd8eeb1f1-ccab-4634-87e0-818a5a6824a1'),
    (6,  '2026-10-31', '43800000',  -800.00, '22b1cae0-ee39-4913-a68b-4bb4f7cd3763'),
    (7,  '2026-10-31', '43800000',  -500.00, '3ec86880-e7a1-4855-a1c0-8eaf65110f11'),
    (8,  '2026-11-30', '52100032',   200.00, 'dcb22a74-a8cd-487a-a5ee-ced5f0ed7542'),
    (9,  '2026-11-30', '52100080',   686.40, 'eef6899b-7d56-4872-9747-abe17f281ca9'),
    (10, '2026-11-30', '52100081',   557.96, 'd8eeb1f1-ccab-4634-87e0-818a5a6824a1'),
    (11, '2026-12-29', '52100052',   250.53, null),
    (12, '2026-12-29', '52100060', -1000.00, 'e324be65-4a64-41f2-af12-e445d9eaefb5'),
    (13, '2026-12-29', '52100080',  -111.70, 'eef6899b-7d56-4872-9747-abe17f281ca9');

  -- LA GUARDA: cada cuenta tiene, a cada fecha, justo lo que se va a sacar de ella; y no queda ninguna otra 521 con suplidos abiertos.
  select string_agg(x.de || ' a ' || to_char(x.fecha, 'DD/MM') || ': ' || x.hay || ' y no ' || x.toca, ' · ' order by x.de, x.fecha) into v_mal from (
    select s.de, s.fecha, (select sum(t.saldo) from _sup t where t.de = s.de and t.fecha <= s.fecha) toca,
           (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
             where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = s.de and (j.entry_date <= s.fecha or s.fecha = (select max(t.fecha) from _sup t where t.de = s.de) and s.fecha = date '2026-12-29')) hay
      from _sup s where s.de <> '43800000') x where x.hay is distinct from x.toca;
  if v_mal is not null then raise exception 'QBO · suplidos: %. No se toca nada.', v_mal using errcode = 'OS001'; end if;
  select string_agg(q.code || ' ' || q.s, ' · ' order by q.code) into v_mal from (
    select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
     where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code like '521%' group by a.code having sum(l.debit - l.credit) <> 0) q
   where q.s is distinct from (select sum(t.saldo) from _sup t where t.de = q.code);
  if v_mal is not null then raise exception 'QBO · suplidos: quedan 521 abiertas que no están en la lista: %.', v_mal using errcode = 'OS002'; end if;
  -- Las dos provisiones de la 438: ahí siguen, cada una entera, y dicen que son un suplido.
  select count(*), min(l.party_id::text)::uuid into v_n, v_anticipos from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '43800000' and l.debit = 0 and coalesce(l.concept, j.concept) ilike '%suplido%'
     and ((j.entry_date = date '2026-10-07' and l.credit = 800.00) or (j.entry_date = date '2026-10-21' and l.credit = 500.00));
  if v_n <> 2 then raise exception 'QBO · suplidos: las dos provisiones de la 438 no están como se midieron (% de 2).', v_n using errcode = 'OS003'; end if;
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where j.company_id = v_e and j.status = 'validado' and a.code = '43800000' and l.debit in (800.00, 500.00) and j.entry_date > date '2026-10-07') then
    raise exception 'QBO · suplidos: una de las dos provisiones de la 438 ya se ha aplicado.' using errcode = 'OS004';
  end if;
  select coalesce(sum(l.debit - l.credit) filter (where a.code = '43800000'), 0), coalesce(sum(l.debit - l.credit) filter (where a.code like '572%'), 0) into v_438, v_banco
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id where j.company_id = v_e and j.status in ('validado', 'anulado');

  for r in select s.*, a.name as cuenta from _sup s join public.company_account a on a.company_id = v_e and a.code = s.de order by s.fecha, s.n loop
    -- Su 555: la que ya tiene, o una nueva con su nombre.
    if r.tercero is null then
      v_nombre := btrim(regexp_replace(r.cuenta, '^\s*suplidos?[\s-]*', '', 'i'));
      select count(*), min(a.code) into v_n, v_hacia from public.company_account a where a.company_id = v_e and a.code like '555%' and a.status = 'activa'
         and ' ' || coalesce(public.compras_nombre_norm(a.name), '') || ' ' like '% ' || public.compras_nombre_norm(v_nombre) || ' %';
    else
      select public._conta_suplido_nombre(p.name) into v_nombre from public.party p join public.company c on c.account_id = p.account_id where p.id = r.tercero and c.id = v_e;
      select count(*), min(x.code) into v_n, v_hacia from public._conta_qbo_cuentas_suplido_de(v_e, r.tercero) x;
    end if;
    if v_nombre is null or v_n > 1 then raise exception 'QBO · suplidos: el % no tiene una 555 única (%).', r.n, v_n using errcode = 'OS005'; end if;
    if v_n = 0 then   -- la siguiente 555 libre, como company_account_add (que pide una persona)
      select '555' || lpad((max(substr(a.code, 4)::int) + 1)::text, 5, '0') into v_hacia from public.company_account a where a.company_id = v_e and a.code ~ '^555[0-9]{5}$';
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name)
      select o.account_id, v_e, o.plan, v_hacia, '555', 'Suplidos ' || v_nombre, null, 'own', 'manual', v_quien from public.company_account o where o.company_id = v_e and o.code = r.de;
      insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
      select o.account_id, v_e, 'subcuenta_creada', v_hacia, format('Subcuenta %s · Suplidos %s, bajo la 555.', v_hacia, v_nombre), jsonb_build_object('code', v_hacia, 'name', 'Suplidos ' || v_nombre), 'manual', v_quien
        from public.company_account o where o.company_id = v_e and o.code = r.de;
    end if;
    if v_hacia is null or v_hacia = r.de then raise exception 'QBO · suplidos: el % no tiene a dónde ir.', r.n using errcode = 'OS006'; end if;

    v_concepto := 'Suplidos: de la ' || r.de || ' a la ' || v_hacia;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', v_concepto, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb,
        'porque', 'Una sola cuenta de suplidos por cliente, en la 555, hasta fin de año. Lo decidió Julio el 29/12. No cambia el banco ni el IVA.'),
      jsonb_build_array(jsonb_build_object('cuenta', v_hacia, 'debe', greatest(r.saldo, 0), 'haber', greatest(-r.saldo, 0), 'concepto', v_concepto, 'comun', true),
                        jsonb_build_object('cuenta', r.de, 'debe', greatest(-r.saldo, 0), 'haber', greatest(r.saldo, 0), 'concepto', v_concepto, 'comun', true,
                                           'tercero_id', case when r.de = '43800000' then v_anticipos end)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · suplidos: el % no queda validado en su fecha.', r.n using errcode = 'OS007';
    end if;
  end loop;

  -- Lo que ha salido: ninguna 521 ni la 555 de la socia con saldo, a ninguna de las tres fechas; la 438 baja 1.300,00; el banco no se mueve.
  select string_agg(a.code || ' a ' || to_char(f.d, 'DD/MM') || ': ' || a.s, ' · ') into v_mal from (values (date '2026-10-31'), (date '2026-11-30'), (date '2026-12-31')) f(d)
    cross join lateral (select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
      where j.company_id = v_e and j.status in ('validado', 'anulado') and j.entry_date <= f.d and (a.code like '521%' or a.code = '55500023') group by a.code having sum(l.debit - l.credit) <> 0) a
   where a.code <> '52100082';   -- la 52100082 tuvo 1.000,00 dentro de noviembre y ya está a cero
  if v_mal is not null then raise exception 'QBO · suplidos: no quedan a cero: %.', v_mal using errcode = 'OS008'; end if;
  select coalesce(sum(l.debit - l.credit) filter (where a.code = '43800000'), 0), coalesce(sum(l.debit - l.credit) filter (where a.code like '572%'), 0) into v_438b, v_bancob
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id where j.company_id = v_e and j.status in ('validado', 'anulado');
  if v_438b - v_438 <> 1300.00 or v_bancob <> v_banco then raise exception 'QBO · suplidos: la 438 cambia % y el banco %.', v_438b - v_438, v_bancob - v_banco using errcode = 'OS009'; end if;
  raise notice 'QBO · suplidos: 13 traspasos.';
end $$;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_quien constant text := 'Claude (octubre a su fecha, Julio 29/12)';
  v_porque text := 'Son 25 apuntes de octubre que se registraron con fecha 01/11 porque octubre estaba cerrado. Para que el banco y la contabilidad den lo mismo a 31/10 (Julio, 29/12). No lleva IVA.';
  v_n int; v_lineas jsonb; v_vuelta jsonb; v_r jsonb; v_id uuid; v_31 numeric; v_01 numeric; v_01b numeric; v_mal text; r record;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · octubre: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and validated_by_name = v_quien) then raise notice 'QBO · octubre: ya estaba hecho.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _oct on commit drop as
  select e.id from public.journal_entry e where e.company_id = v_e and e.status = 'validado' and e.entry_date = date '2026-11-01'
     and (e.id in (select f.entry_id from public.conta_erp10_fecha f where f.company_id = v_e and f.estado <> 'hecha')
       or e.id in ('938d2a38-d3d0-47e4-8a0f-f5e3a9219023', 'fba697e5-0b38-4f89-81ba-57a38bfd4571'));
  select count(*) into v_n from _oct;
  if v_n <> 25 then raise exception 'QBO · octubre: son % asientos con fecha 01/11 y no 25.', v_n using errcode = 'OO001'; end if;
  if exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id in (select id from _oct) and a.code like '47%') then
    raise exception 'QBO · octubre: alguno lleva IVA o retención.' using errcode = 'OO002'; end if;

  select jsonb_agg(jsonb_build_object('cuenta', x.code, 'debe', greatest(x.s, 0), 'haber', greatest(-x.s, 0), 'concepto', 'Apuntes de octubre registrados el 01/11', 'comun', true, 'tercero_id', x.party_id) order by x.code),
         jsonb_agg(jsonb_build_object('cuenta', x.code, 'debe', greatest(-x.s, 0), 'haber', greatest(x.s, 0), 'concepto', 'Inverso: apuntes de octubre registrados el 01/11', 'comun', true, 'tercero_id', x.party_id) order by x.code)
    into v_lineas, v_vuelta
    from (select a.code, l.party_id, sum(l.debit - l.credit) s from public.journal_line l join public.company_account a on a.id = l.company_account_id
           where l.entry_id in (select id from _oct) group by a.code, l.party_id having sum(l.debit - l.credit) <> 0) x;
  select coalesce(sum(l.debit - l.credit), 0) into v_01 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-01';

  for r in select * from (values (1, date '2026-10-31', 'Apuntes de octubre registrados el 01/11: su suma, a 31/10', v_lineas), (2, date '2026-11-01', 'Inverso del 31/10: apuntes de octubre registrados el 01/11', v_vuelta)) z(n, d, c, ls) order by n loop
    v_r := public._journal_entry_proponer(v_e, jsonb_build_object('fecha', r.d, 'series', 3, 'concepto', r.c, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'porque', v_porque),
                                          r.ls, '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.d) then raise exception 'QBO · octubre: el del % no queda validado en su fecha.', r.d using errcode = 'OO003'; end if;
  end loop;

  -- Lo que ha salido: el banco a 31/10, el del banco; a 01/11, el de antes; y ninguna cuenta cambia desde el 01/11.
  select coalesce(sum(l.debit - l.credit) filter (where j.entry_date <= date '2026-10-31'), 0), coalesce(sum(l.debit - l.credit), 0) into v_31, v_01b
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-01';
  if v_31 <> 62156.96 or v_01b <> v_01 then raise exception 'QBO · octubre: el banco a 31/10 da % y no 62.156,96; a 01/11, % y no %.', v_31, v_01b, v_01 using errcode = 'OO004'; end if;
  select string_agg(q.code || ' ' || q.s, ' · ') into v_mal from (select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = v_e and j.validated_by_name = v_quien group by a.code having sum(l.debit - l.credit) <> 0) q;
  if v_mal is not null then raise exception 'QBO · octubre: los dos asientos no se compensan: %.', v_mal using errcode = 'OO005'; end if;

  delete from public.conta_erp10_fecha where company_id = v_e and estado <> 'hecha';
  raise notice 'QBO · octubre: banco a 31/10, 62.156,96.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
