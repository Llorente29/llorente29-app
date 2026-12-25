-- supabase/migrations/20261225T1030_em4x7z_fx25_qbo_direcciones_y_conceptos.sql
--
-- FX25 · QBO: lo que falta para facturar tres cobros de enero de 2027 (Julio, 25/12). No cambia ningún importe.
--   1. Cliente A: su dirección, la que GoCardless tiene de él (comprobada con la factura de su notaría y con el Registro Mercantil).
--   2. Cliente B: su dirección y su correo, los de GoCardless; el piso, de su ficha de Cegid (mismo NIF, misma calle, mismo código postal). Y su
--      número de cliente, el que le toca (_conta_cliente_numerar_uno, lo mismo que hace «Facturar el mes»).
--   3. El concepto de Cegid de dos cargos sueltos del 4 de enero, el de la gestoría mensual. Solo cuenta cuando GoCardless los cobre.
-- Cada dato queda en el historial de la ficha (conta_cliente_dato_cambio). No toca GoCardless ni Cegid, ni recibos, ni facturas; nada va a clientes.
--
-- El repositorio es público: aquí no hay nombres, direcciones, correos ni identificadores de clientes. Cada valor se lee de la base, y cada fila se
-- busca por el md5 de su id.
--
-- LA GUARDA: solo rellena huecos. Si una ficha, un cargo o un dato no está como se midió el 25/12, para sin cambiar nada. Al final comprueba que a
-- las dos fichas no les falta nada para la factura y que enero suma lo mismo en toda la empresa.
-- Lo de antes y lo de después, en conta_fx25_respaldo. Vuelta atrás: supabase/vuelta-atras/20261225T1030_em4x7z_fx25_qbo_direcciones_y_conceptos.down.sql
--
-- cambia: public.customer_fiscal, public.conta_cobro_cliente · prueba: supabase/staging/sql/20261225_em4x7z_fx25_qbo_prueba.sql
create table if not exists public.conta_fx25_respaldo (
  momento text not null check (momento in ('antes', 'despues', 'nueva')), tabla text not null, clave text not null, fila jsonb not null,
  guardado_at timestamptz not null default now(), primary key (momento, tabla, clave));
alter table public.conta_fx25_respaldo enable row level security;
revoke all on table public.conta_fx25_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (25/12, FX25)';
  v_lote constant uuid := gen_random_uuid();
  v_cuenta uuid; v_n int; v_ene numeric; v_num jsonb; a uuid; b uuid;
begin
  select account_id into v_cuenta from public.company where id = v_qbo;
  if v_cuenta is null then raise notice 'fx25: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_fx25_respaldo) then raise notice 'fx25: ya aplicada; no se repite.'; return; end if;

  select id into a from public.party where account_id = v_cuenta and archived_at is null and md5(id::text) = '12a0529a8d8329b790f17e2454feb8f9';
  select id into b from public.party where account_id = v_cuenta and archived_at is null and md5(id::text) = '2668c5c2c5b291b7b7da5860d412eb0f';
  if a is null or b is null then raise exception 'fx25: falta alguna de las dos fichas; no se cambia nada.'; end if;
  -- Las dos fichas, como se midieron: con NIF, sin calle ni ciudad; A con número y correo, B sin ellos y con su código postal.
  perform 1 from public.customer_fiscal where party_id in (a, b) for update;
  if not exists (select 1 from public.customer_fiscal f join public.party p on p.id = f.party_id join public.conta_cobro_cliente k on k.company_id = v_qbo and k.party_id = a
                  where f.party_id = a and p.tax_id is not null and f.email is not null and k.codigo_cliente is not null
                    and num_nonnulls(f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province) = 0)
     or not exists (select 1 from public.customer_fiscal f join public.party p on p.id = f.party_id join public.conta_cobro_cliente k on k.company_id = v_qbo and k.party_id = b
                  where f.party_id = b and p.tax_id is not null and f.fiscal_postal_code is not null and k.codigo_cliente is null
                    and num_nonnulls(f.fiscal_street, f.fiscal_city, f.fiscal_province, f.email) = 0) then
    raise exception 'fx25: las fichas no están como se midieron; no se cambia nada.';
  end if;
  select sum(public.conta_linea_al_mes(id, date '2027-01-01')) into v_ene from public.conta_linea where company_id = v_qbo;

  -- Lo que se pone, leído de la base.
  create temp table _fx25 on commit drop as
    select a party_id, regexp_replace(btrim(d.calle), '\s+', ' ', 'g') calle, btrim(d.cp) cp, btrim(d.ciudad) ciudad, null::text correo, 'GoCardless' fuente
      from public.conta_gc_cliente g join public.conta_gc_cliente_datos d on d.company_id = g.company_id and d.gc_id = g.gc_id
     where g.company_id = v_qbo and g.party_id = a and md5(g.gc_id) = '8a8c4238c54a1f0841d7d4c6500808cc'
    union all
    select b, replace(initcap(btrim(d.calle)), ' De ', ' de ') || ', ' || btrim(regexp_replace(k.direccion, '^.*NUM\D*\d+\s+', '')), btrim(d.cp), btrim(d.ciudad), lower(btrim(g.correo)),
           'GoCardless y Cegid (mismo NIF)'
      from public.conta_gc_cliente g join public.conta_gc_cliente_datos d on d.company_id = g.company_id and d.gc_id = g.gc_id
      join public.party p on p.id = b join public.customer_fiscal f on f.party_id = b
      join public.conta_cegid_cliente k on k.account_id = v_cuenta and public.party_nif(k.nif) = public.party_nif(p.tax_id) and btrim(k.codigo_postal) = btrim(d.cp) and k.direccion ~ 'NUM\D*\d+\s+\S'
     where g.company_id = v_qbo and g.party_id = b and md5(g.gc_id) = '56e15ee3e3daf6f8ff701e4c8693706f' and btrim(d.cp) = btrim(f.fiscal_postal_code)
       -- La misma calle y el mismo número en los dos sitios.
       and btrim(substring(k.direccion from 'NUM\D*(\d+)')) = substring(btrim(d.calle) from '(\d+)$')
       and position(upper(btrim(regexp_replace(d.calle, '^calle\s+(de\s+)?|\s*\d+$', '', 'gi'))) in upper(k.direccion)) > 0;
  select count(*) into v_n from _fx25 where calle ~ '\d' and length(calle) between 9 and 200 and cp ~ '^28\d{3}$' and ciudad ~ '[[:alpha:]]' and (party_id = a or public._conta_correo_ok(correo));
  if v_n <> 2 or (select count(*) from _fx25) <> 2 then raise exception 'fx25: la dirección de GoCardless o de Cegid no está como se midió; no se cambia nada.'; end if;

  insert into public.conta_fx25_respaldo (momento, tabla, clave, fila)
    select 'antes', 'customer_fiscal', x.party_id::text, to_jsonb(x) from public.customer_fiscal x where x.party_id in (a, b);

  -- 1 y 2 · El historial y la ficha.
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por_nombre)
    select v_cuenta, v_qbo, x.party_id, c.campo, c.antes, c.nuevo, x.fuente, 'Le faltaba para poder facturarle (Julio, 25/12).', 'elegido', v_lote, v_quien
      from _fx25 x join public.customer_fiscal f on f.party_id = x.party_id
      cross join lateral (values ('calle', f.fiscal_street, x.calle), ('cp', f.fiscal_postal_code, x.cp), ('ciudad', f.fiscal_city, x.ciudad),
                                 ('provincia', f.fiscal_province, (select provincia from public.conta_provincia_cp where prefijo = left(x.cp, 2))), ('correo', f.email, x.correo)) c (campo, antes, nuevo)
     where c.nuevo is not null and c.nuevo is distinct from c.antes;
  update public.customer_fiscal f
     set fiscal_street = x.calle, fiscal_postal_code = x.cp, fiscal_city = x.ciudad, fiscal_province = (select provincia from public.conta_provincia_cp where prefijo = left(x.cp, 2)),
         email = coalesce(x.correo, f.email), ciudad_confirmada_at = now(), ciudad_confirmada_por = v_quien
    from _fx25 x where f.party_id = x.party_id;
  insert into public.conta_fx25_respaldo (momento, tabla, clave, fila)
    select 'despues', 'customer_fiscal', x.party_id::text, to_jsonb(x) from public.customer_fiscal x where x.party_id in (a, b)
    union all select 'nueva', 'conta_cliente_dato_cambio', x.id::text, jsonb_build_object('lote', v_lote) from public.conta_cliente_dato_cambio x where x.lote = v_lote;

  -- 2 · El número de B.
  v_num := public._conta_cliente_numerar_uno(v_qbo, b, v_lote, v_quien);
  if (v_num ->> 'numerado')::boolean is distinct from true then raise exception 'fx25: a B no se le puede dar número de cliente; no se cambia nada.'; end if;
  insert into public.conta_fx25_respaldo (momento, tabla, clave, fila) values ('nueva', 'conta_cliente_numeracion', v_lote::text, jsonb_build_object('party_id', b, 'codigo', v_num -> 'codigo'));

  -- 3 · Los dos conceptos, por el cargo suelto. La factura dirá el nombre del servicio y su mes; el mes, si no es el que toca, se corrige
  -- en «Facturar el mes» cuando el cargo esté cobrado.
  with d as (
    insert into public.conta_cegid_concepto_elegido (company_id, account_id, que, gc_id, concepto, quien)
    select v_qbo, v_cuenta, 'cobro', c.gc_id, '00001', v_quien
      from (values ('ed6318ce0d015bb29625aa471a4845b1', 72.40), ('d31203bb0a80a009dc24ed22a766026b', 60.50)) x (cobro, importe)
      join public.conta_gc_cobro c on c.company_id = v_qbo and md5(c.gc_id) = x.cobro and c.importe = x.importe and c.fecha = date '2027-01-04' and c.suscripcion_gc_id is null
       and c.estado in ('pending_submission', 'submitted', 'confirmed', 'paid_out') and c.descripcion ilike 'gestoria%'
      -- El camino que sigue la factura: del cargo a su mandato, a su cliente de GoCardless y a una ficha con todo lo que pide la factura.
      join public.conta_gc_mandato m on m.company_id = v_qbo and m.gc_id = c.mandato_gc_id
      join public.conta_cobro_cliente k on k.company_id = v_qbo and k.gc_cliente_id = m.gc_cliente_id
     where public._conta_f3_ficha(v_qbo, k.codigo_cliente) is null
    on conflict (company_id, que, gc_id) do nothing
    returning *)
  insert into public.conta_fx25_respaldo (momento, tabla, clave, fila) select 'nueva', 'conta_cegid_concepto_elegido', d.id::text, to_jsonb(d) from d;
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'fx25: solo % de los 2 cargos están como se midieron y llegan a una ficha completa; no se cambia nada.', v_n; end if;

  -- La comprobación.
  select count(*) into v_n from public.conta_cobro_cliente k join public.customer_fiscal f on f.party_id = k.party_id
   where k.company_id = v_qbo and k.party_id in (a, b) and k.codigo_cliente is not null and f.email is not null and public._conta_f3_ficha(v_qbo, k.codigo_cliente) is null;
  if v_n <> 2 then raise exception 'fx25: solo % de las 2 fichas quedarían listas para facturar; no se cambia nada.', v_n; end if;
  if (select sum(public.conta_linea_al_mes(id, date '2027-01-01')) from public.conta_linea where company_id = v_qbo) is distinct from v_ene then
    raise exception 'fx25: el total de enero de la empresa cambiaría; no se cambia nada.';
  end if;
  raise notice 'fx25: 2 fichas completas y 2 conceptos elegidos.';
end $$;
