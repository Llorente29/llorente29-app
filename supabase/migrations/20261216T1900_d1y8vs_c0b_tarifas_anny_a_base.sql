-- supabase/migrations/20261216T1900_d1y8vs_c0b_tarifas_anny_a_base.sql
--
-- C0b · Las tarifas de una empresa de la cuenta de producción, en BASE sin IVA (Julio, 16/12 11:53, opción A).
-- Solo en producción: en una base sin esa empresa no hace nada. Va detrás de la 1300 (C0a), que hace que lo que se
-- cobra salga de la base: base + IVA − la retención de la ficha del cliente (si la empresa es autónoma y el servicio
-- no es «sin retención»). Cuatro cosas, en este orden:
--   1. Cada tarifa y cada importe propio de la empresa pasa de «lo que se cobra» a su base. Todos son exactos: o se
--      cobraban con retención (base × 1,06 = base + 21 % − 15 %) o sin ella (base × 1,21); medido en producción el 16/12:
--      83 tarifas (66 y 17) y 6 importes propios (los 6 con 1,06), ninguno con las dos lecturas. Si alguno no sale
--      exacto con una sola, se para y no cambia nada.
--   2. La empresa, con precios sin IVA (conta_gestoria_ajustes.precios_con_iva = false).
--   3. Sus servicios de vigilancia de notificaciones y Contasimple, «sin retención» (Julio, 16/12 13:04).
--   4. Una cuota y su tarifa que la importación de GoCardless (25/11) dejó en una ficha repetida sin NIF pasan a la
--      ficha buena, la que Julio enlazó a ese cliente de GoCardless el 01/12 (ya marcada con retención).
-- Lo que cambia se guarda entero en conta_c0b_respaldo para la vuelta atrás. No se repite: si la empresa ya tiene
-- precios sin IVA, no hace nada. No manda nada a nadie ni toca GoCardless, recibos, facturas ni asientos.
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T1900_d1y8vs_c0b_tarifas_anny_a_base.down.sql

do $$
declare
  v_cuenta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_ficha_repetida constant uuid := 'b20ea230-274b-42b2-9b77-caf0b1b30cf8';
  v_ficha_buena constant uuid := '4f38c8eb-113c-4093-aacf-ca24e4a45870';
  v_linea_repetida constant uuid := 'bec326d0-2dcf-450b-91d3-717780f3120d';
  v_tarifa_repetida constant uuid := '7bb7d942-1c5e-4959-af22-192b373eb145';
  v_raros int;
  v_n_tarifas int;
  v_n_lineas int;
  v_n_servicios int;
  v_n_ficha int;
begin
  if not exists (select 1 from public.company where id = v_anny and account_id = v_cuenta) then
    raise notice 'C0b: esta base no tiene esa empresa; nada que cambiar.';
    return;
  end if;
  if exists (select 1 from public.conta_gestoria_ajustes where company_id = v_anny and precios_con_iva = false) then
    raise notice 'C0b: la empresa ya tiene los precios sin IVA; no se vuelve a dividir.';
    return;
  end if;

  -- 0 · Lo que se va a cambiar, con su divisor. Un importe 0 es 0 en base con cualquiera de los dos.
  create temporary table c0b_importe on commit drop as
  select 'conta_tarifa'::text as tabla, t.id, t.importe as antes
    from public.conta_tarifa t where t.company_id = v_anny and t.importe <> 0
  union all
  select 'conta_linea', l.id, l.importe_propio
    from public.conta_linea l where l.company_id = v_anny and l.importe_propio is not null and l.importe_propio <> 0;
  alter table c0b_importe add column divisor numeric;
  update c0b_importe set divisor = case  -- sin where: es la tabla temporal de esta tanda, todas sus filas
      when mod(antes * 10000, 106) = 0 and mod(antes * 10000, 121) <> 0 then 1.06
      when mod(antes * 10000, 121) = 0 and mod(antes * 10000, 106) <> 0 then 1.21
    end;
  select count(*) into v_raros from c0b_importe where divisor is null;
  if v_raros > 0 then
    raise exception 'C0b: % importes no salen exactos a base con una sola lectura (con retención 1,06 o sin ella 1,21): se para sin cambiar nada.', v_raros;
  end if;

  -- 1 · El respaldo, entero.
  create table if not exists public.conta_c0b_respaldo (
    tabla text not null, clave text not null, fila jsonb not null, guardado_at timestamptz not null default now(),
    primary key (tabla, clave));
  comment on table public.conta_c0b_respaldo is 'C0b · Las filas de conta_tarifa, conta_linea, conta_servicio y conta_gestoria_ajustes que cambia la 20261216T1900, enteras, para que su vuelta atrás las reponga tal cual. La borra la vuelta atrás.';
  alter table public.conta_c0b_respaldo enable row level security;
  revoke all on public.conta_c0b_respaldo from public, anon, authenticated;

  insert into public.conta_c0b_respaldo (tabla, clave, fila)
  select 'conta_tarifa', t.id::text, to_jsonb(t) from public.conta_tarifa t
   where t.company_id = v_anny and (t.id in (select id from c0b_importe where tabla = 'conta_tarifa') or t.id = v_tarifa_repetida)
  union all
  select 'conta_linea', l.id::text, to_jsonb(l) from public.conta_linea l
   where l.company_id = v_anny and (l.id in (select id from c0b_importe where tabla = 'conta_linea') or l.id = v_linea_repetida)
  union all
  select 'conta_servicio', s.id::text, to_jsonb(s) from public.conta_servicio s
   where s.company_id = v_anny and s.clave ~* '(vigilancia|contasimple)'
  union all
  select 'conta_gestoria_ajustes', a.company_id::text, to_jsonb(a) from public.conta_gestoria_ajustes a
   where a.company_id = v_anny
  on conflict (tabla, clave) do nothing;

  -- 2 · A base. La comprobación: base + IVA − (retención si se cobraba con ella), al céntimo y redondeado como el
  --     cobro (precio.ts, cuotaDeBase), da lo de antes.
  update public.conta_tarifa t set importe = round(c.antes / c.divisor, 2)
    from c0b_importe c where c.tabla = 'conta_tarifa' and c.id = t.id;
  get diagnostics v_n_tarifas = row_count;
  update public.conta_linea l set importe_propio = round(c.antes / c.divisor, 2), updated_at = now(),
         updated_by_name = 'Julio (C0b, tarifas en base; cargado por Claude)'
    from c0b_importe c where c.tabla = 'conta_linea' and c.id = l.id;
  get diagnostics v_n_lineas = row_count;

  select count(*) into v_raros
    from c0b_importe c
    left join public.conta_tarifa t on c.tabla = 'conta_tarifa' and t.id = c.id
    left join public.conta_linea l on c.tabla = 'conta_linea' and l.id = c.id
    cross join lateral (select coalesce(t.importe, l.importe_propio) * 100 as b) x
   where (x.b + round(x.b * 21 / 100) - case when c.divisor = 1.06 then round(x.b * 15 / 100) else 0 end) <> c.antes * 100;
  if v_raros > 0 then
    raise exception 'C0b: % importes en base no vuelven a dar lo que se cobraba: se para.', v_raros;
  end if;

  -- 3 · Precios sin IVA y servicios sin retención.
  update public.conta_gestoria_ajustes set precios_con_iva = false, updated_at = now(),
         updated_by_name = 'Julio (C0b, tarifas en base; cargado por Claude)'
   where company_id = v_anny;
  if not found then
    insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, updated_at, updated_by_name)
    values (v_anny, v_cuenta, false, now(), 'Julio (C0b, tarifas en base; cargado por Claude)');
  end if;
  update public.conta_servicio set sin_retencion = true
   where company_id = v_anny and clave ~* '(vigilancia|contasimple)';
  get diagnostics v_n_servicios = row_count;

  -- 4 · La cuota y la tarifa de la ficha repetida, a la ficha buena (la del enlace de GoCardless del 01/12).
  if exists (select 1 from public.party where id = v_ficha_buena and account_id = v_cuenta)
     and exists (select 1 from public.conta_gc_cliente where company_id = v_anny and party_id = v_ficha_buena) then
    update public.conta_linea set party_id = v_ficha_buena, updated_at = now(),
           updated_by_name = 'Julio (C0b, a su ficha con NIF; cargado por Claude)'
     where id = v_linea_repetida and company_id = v_anny and party_id = v_ficha_repetida;
    get diagnostics v_n_ficha = row_count;
    update public.conta_tarifa set party_id = v_ficha_buena
     where id = v_tarifa_repetida and company_id = v_anny and party_id = v_ficha_repetida;
  end if;

  raise notice 'C0b: % tarifas y % importes propios a base; precios sin IVA; % servicios sin retención; % cuota a su ficha.',
    v_n_tarifas, v_n_lineas, v_n_servicios, coalesce(v_n_ficha, 0);
end $$;
