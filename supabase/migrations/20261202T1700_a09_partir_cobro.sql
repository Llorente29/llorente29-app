-- supabase/migrations/20261202T1700_a09_partir_cobro.sql
--
-- A09 (Julio, 02/12) · PARTIR UN COBRO DEL BANCO EN VARIAS LÍNEAS, COMO LAS FACTURA CEGID. Un cobro que paga varios servicios del
-- mismo cliente se reparte en «Facturar el mes › Resolver lo pendiente» en líneas, cada una con su concepto, su cantidad, su
-- precio (hasta 4 decimales) y si lleva la retención del 15 % (solo en la empresa que retiene, la autónoma). La factura sale
-- como en Cegid: el importe de cada línea redondeado para enseñarlo, y la base y el IVA sobre la suma sin redondear de las
-- líneas, redondeados al final (2 × 1,6529 + 50,00 + 10,00 → base 63,31, IVA 13,29, retención 7,50, total 69,10). Una
-- factura con todas sus líneas en céntimos exactos sale como hasta hoy (el IVA línea a línea, R23r): ninguna factura que hoy
-- cuadra cambia (lo cuenta scripts/conta/produccion/cuentas/a09-partir-cobro.sql).
--
--   · conta_banco_decision_linea (AÑADE columnas que admiten nulos): cantidad, precio y retencion. Sin ellas, la línea es como
--     antes (el IVA dentro de «cent»).
--   · conta_cegid_incidencia (AÑADE columnas que admiten nulos): cantidad, precio y retencion_cent de una línea mandada partida.
--   · _conta_cifras_como_cegid (AÑADE): las cifras de unas líneas como Cegid; la misma cuenta que
--     supabase/functions/_shared/factura/partirCobro.ts (cifrasDeLineas).
--   · conta_banco_partir (AÑADE): «Sí, como su factura de <mes>» y «Repartir a mano»: guarda la decisión de facturar con sus
--     líneas, si dan exactamente lo cobrado. Solo quien puede en la gestoría.
--   · conta_qbo_emitir (CAMBIA, misma firma, con respaldo; md5 de prosrc en producción el 02/12 = d9c2aaad…, el de la 2210 del
--     A03): una línea puede traer su cantidad y su precio; con alguna partida como Cegid, el IVA de la factura es el 21 % de la
--     suma sin redondear (si no, línea a línea, como siempre).
-- No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261202_a09_partir_cobro_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261202T1700_a09_partir_cobro.down.sql

select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261202T1700_a09_partir_cobro');

-- Las columnas: cantidad (hasta 3 decimales), precio (hasta 4) y si lleva retención; las tres o ninguna.
alter table public.conta_banco_decision_linea add column if not exists cantidad numeric(12,3) check (cantidad is null or cantidad > 0);
alter table public.conta_banco_decision_linea add column if not exists precio numeric(14,4) check (precio is null or precio > 0);
alter table public.conta_banco_decision_linea add column if not exists retencion boolean;
alter table public.conta_banco_decision_linea drop constraint if exists conta_banco_decision_linea_partida_check;
alter table public.conta_banco_decision_linea add constraint conta_banco_decision_linea_partida_check
  check ((cantidad is null) = (precio is null) and (precio is null) = (retencion is null));
comment on column public.conta_banco_decision_linea.cantidad is 'A09 · Una línea partida como Cegid: cuántas (hasta 3 decimales).';
comment on column public.conta_banco_decision_linea.precio is 'A09 · Una línea partida como Cegid: el precio de una, sin IVA, hasta 4 decimales (1,6529). «cent» es su parte de lo cobrado.';
comment on column public.conta_banco_decision_linea.retencion is 'A09 · Una línea partida como Cegid: si lleva la retención del 15 % (solo la empresa que retiene).';

alter table public.conta_cegid_incidencia add column if not exists cantidad numeric(12,3);
alter table public.conta_cegid_incidencia add column if not exists precio numeric(14,4);
alter table public.conta_cegid_incidencia add column if not exists retencion_cent bigint check (retencion_cent is null or retencion_cent >= 0);
alter table public.conta_cegid_incidencia drop constraint if exists conta_cegid_incidencia_partida_check;
alter table public.conta_cegid_incidencia add constraint conta_cegid_incidencia_partida_check
  check ((cantidad is null) = (precio is null) and (precio is null) = (retencion_cent is null));
comment on column public.conta_cegid_incidencia.precio is 'A09 · Una línea partida como Cegid: su precio (hasta 4 decimales); base = cantidad × precio redondeado.';
comment on column public.conta_cegid_incidencia.retencion_cent is 'A09 · Una línea partida como Cegid: su retención, en céntimos (total = base + su parte del IVA − retención).';

-- Las cifras de unas líneas como Cegid. Cada línea: {cantidad, precio, retencion}. Devuelve base, IVA, retención y total en
-- céntimos, si va como Cegid (alguna línea sin céntimos exactos) y, por línea, su importe, su parte del IVA, su retención y su
-- total. Igual que cifrasDeLineas (partirCobro.ts): el céntimo que falte o sobre del IVA, a la línea más grande.
create or replace function public._conta_cifras_como_cegid(p_lineas jsonb)
returns jsonb language plpgsql immutable set search_path = public as $cifras$
declare
  v_ex numeric[] := '{}'; v_imp bigint[] := '{}'; v_iva bigint[] := '{}'; v_ret bigint[] := '{}'; v_rt boolean[] := '{}';
  v_x jsonb; v_n int; v_k int; v_como boolean := false; v_suma numeric := 0; v_base bigint; v_iva_f bigint; v_falta bigint; v_sum_imp bigint := 0;
  v_sum_ret bigint := 0; v_orden int[]; v_l jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'Falta al menos una línea.' using errcode = '22023'; end if;
  for v_x in select * from jsonb_array_elements(p_lineas) loop
    if coalesce((v_x->>'cantidad')::numeric, 0) <= 0 or coalesce((v_x->>'precio')::numeric, 0) <= 0
       or (v_x->>'precio')::numeric <> round((v_x->>'precio')::numeric, 4) or (v_x->>'cantidad')::numeric <> round((v_x->>'cantidad')::numeric, 3) then
      raise exception 'La línea %: la cantidad y el precio tienen que ser más de 0 (el precio, con 4 decimales como mucho; la cantidad, con 3).', coalesce(array_length(v_ex, 1), 0) + 1 using errcode = '22023';
    end if;
    v_ex := v_ex || ((v_x->>'cantidad')::numeric * (v_x->>'precio')::numeric);
    v_imp := v_imp || round((v_x->>'cantidad')::numeric * (v_x->>'precio')::numeric * 100)::bigint;
    v_rt := v_rt || coalesce((v_x->>'retencion')::boolean, false);
  end loop;
  v_n := array_length(v_ex, 1);
  for v_k in 1..v_n loop
    v_suma := v_suma + v_ex[v_k]; v_sum_imp := v_sum_imp + v_imp[v_k];
    if v_ex[v_k] * 100 <> trunc(v_ex[v_k] * 100) then v_como := true; end if;
  end loop;
  v_base := round(v_suma * 100)::bigint;
  if v_base <> v_sum_imp then
    raise exception 'Las líneas, redondeadas, suman % € y la base sin redondear da % €: cambia un precio para que coincidan.',
      public._conta_qbo_eur(v_sum_imp), public._conta_qbo_eur(v_base) using errcode = '23514';
  end if;
  -- El IVA: como Cegid (sobre la suma sin redondear) si alguna línea no es de céntimos exactos; si no, línea a línea (R23r).
  v_iva_f := 0;
  for v_k in 1..v_n loop
    v_iva := v_iva || case when v_como then round(v_ex[v_k] * 21)::bigint else round(v_imp[v_k] * 0.21)::bigint end;
    v_iva_f := v_iva_f + v_iva[v_k];
  end loop;
  if v_como then
    v_falta := round(v_suma * 21)::bigint - v_iva_f;
    v_iva_f := round(v_suma * 21)::bigint;
    -- El céntimo que falta o sobra, a la línea más grande (y así).
    select array_agg(k order by v_ex[k] desc, k) into v_orden from generate_series(1, v_n) k;
    v_k := 0;
    while v_falta <> 0 and v_k < 100 loop
      v_iva[v_orden[(v_k % v_n) + 1]] := v_iva[v_orden[(v_k % v_n) + 1]] + sign(v_falta)::bigint;
      v_falta := v_falta - sign(v_falta)::bigint;
      v_k := v_k + 1;
    end loop;
  end if;
  -- La retención de cada línea que la lleva: el 15 % de su importe, redondeado en la línea (como _conta_venta_cifras).
  for v_k in 1..v_n loop
    v_ret := v_ret || case when v_rt[v_k] then round(v_imp[v_k] * 0.15)::bigint else 0::bigint end;
    v_sum_ret := v_sum_ret + v_ret[v_k];
    v_l := v_l || jsonb_build_array(jsonb_build_object('importe_cent', v_imp[v_k], 'iva_cent', v_iva[v_k], 'ret_cent', v_ret[v_k], 'total_cent', v_imp[v_k] + v_iva[v_k] - v_ret[v_k]));
  end loop;
  return jsonb_build_object('base_cent', v_base, 'iva_cent', v_iva_f, 'ret_cent', v_sum_ret, 'total_cent', v_base + v_iva_f - v_sum_ret, 'como_cegid', v_como, 'lineas', v_l);
end $cifras$;
comment on function public._conta_cifras_como_cegid(jsonb) is
  'A09 · Interna: las cifras de unas líneas {cantidad, precio, retencion} como Cegid (base e IVA sobre la suma sin redondear si alguna no es de céntimos exactos; si no, el IVA línea a línea). La misma cuenta que cifrasDeLineas de _shared/factura/partirCobro.ts.';
revoke all on function public._conta_cifras_como_cegid(jsonb) from public, anon, authenticated;

-- «Sí, como su factura de <mes>» y «Repartir a mano»: la decisión de facturar un cobro del banco o con tarjeta en varias líneas.
create or replace function public.conta_banco_partir(p_company uuid, p_clave text, p_cliente int, p_lineas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $partir$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_cobro bigint; v_partes bigint; v_c jsonb; v_x jsonb; v_n int := 0; v_antes jsonb; v_d public.conta_banco_decision; v_quien text := public.conta_nombre_actor();
  v_retiene boolean := public._conta_qbo_empresa_retiene(p_company);
begin
  if p_clave ~ '^mov:' then
    select round(importe * 100)::bigint into v_cobro from public.conta_banco_cobro where company_id = p_company and movement_id::text = substr(p_clave, 5);
    if v_cobro is null then raise exception 'Ese movimiento no es un cobro del banco de esta empresa.' using errcode = 'P0002'; end if;
  elsif p_clave ~ '^tpv:' then
    select round(importe * 100)::bigint into v_cobro from public.conta_banco_cobro_tarjeta where company_id = p_company
       and pagado_en = split_part(substr(p_clave, 5), '|', 1)::timestamptz and importe = split_part(p_clave, '|', 2)::numeric;
    if v_cobro is null then raise exception 'Ese pago con tarjeta no es de esta empresa.' using errcode = 'P0002'; end if;
  else
    raise exception 'La clave de un cobro empieza por mov: o tpv:.' using errcode = '22023';
  end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Para facturar hace falta el cliente.' using errcode = '22023'; end if;
  if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) not between 1 and 9 then
    raise exception 'Entre 1 y 9 líneas.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = p_company and origen_clave = p_clave and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'Este cobro ya está en las facturas del mes: no se vuelve a repartir.' using errcode = '55000';
  end if;
  select * into v_d from public.conta_banco_decision where company_id = p_company and clave = p_clave;
  if v_d.decision in ('suplido_recibido', 'simplificada') then
    raise exception 'Este cobro está apuntado como %: deshazlo antes de repartirlo.', case v_d.decision when 'suplido_recibido' then 'suplido recibido' else 'factura simplificada' end using errcode = '55000';
  end if;
  for v_x in select * from jsonb_array_elements(p_lineas) loop
    v_n := v_n + 1;
    if upper(btrim(coalesce(v_x->>'concepto', ''))) !~ '^[0-9A-Z]{1,5}$' then raise exception 'La línea %: elige su concepto.', v_n using errcode = '22023'; end if;
    if length(btrim(coalesce(v_x->>'texto', ''))) > 250 then raise exception 'La línea %: el texto, 250 letras como mucho.', v_n using errcode = '22023'; end if;
    if coalesce((v_x->>'retencion')::boolean, false) and not v_retiene then
      raise exception 'La línea % lleva retención y esta empresa no factura con retención.', v_n using errcode = '22023';
    end if;
  end loop;
  -- Lo que queda por facturar: lo cobrado menos lo que ya paga facturas que existen (R23l), si lo hay.
  select coalesce(sum(cent), 0) into v_partes from public.conta_banco_decision_parte where company_id = p_company and clave = p_clave;
  v_c := public._conta_cifras_como_cegid(p_lineas);
  if (v_c->>'total_cent')::bigint <> v_cobro - v_partes then
    raise exception 'Las líneas dan % € (base % € + IVA % €%) y %: no cuadra al céntimo.', public._conta_qbo_eur((v_c->>'total_cent')::bigint),
      public._conta_qbo_eur((v_c->>'base_cent')::bigint), public._conta_qbo_eur((v_c->>'iva_cent')::bigint),
      case when (v_c->>'ret_cent')::bigint > 0 then ' − retención ' || public._conta_qbo_eur((v_c->>'ret_cent')::bigint) || ' €' else '' end,
      case when v_partes > 0 then 'lo que queda por facturar es ' || public._conta_qbo_eur(v_cobro - v_partes) || ' €' else 'se cobraron ' || public._conta_qbo_eur(v_cobro) || ' €' end
      using errcode = '23514';
  end if;
  v_antes := case when v_d.clave is null then null else to_jsonb(v_d) - 'company_id' - 'account_id' - 'clave'
    || jsonb_build_object('lineas', (select jsonb_agg(to_jsonb(l) - 'company_id' - 'account_id' order by l.n) from public.conta_banco_decision_linea l where l.company_id = p_company and l.clave = p_clave)) end;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  values (p_company, v_cuenta, p_clave, 'facturar', upper(btrim(p_lineas->0->>'concepto')), p_cliente, nullif(btrim(coalesce(p_lineas->0->>'texto', '')), ''), null, v_quien, v_antes)
  on conflict (company_id, clave) do update set decision = excluded.decision, concepto = excluded.concepto, cliente = excluded.cliente,
    texto = excluded.texto, factura = null, quien = excluded.quien, at = now(), antes = excluded.antes;
  delete from public.conta_banco_decision_linea where company_id = p_company and clave = p_clave;
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien, cantidad, precio, retencion)
  select p_company, p_clave, x.n::smallint, upper(btrim(x.l->>'concepto')), nullif(btrim(coalesce(x.l->>'texto', '')), ''), (v_c->'lineas'->(x.n::int - 1)->>'total_cent')::bigint,
         v_cuenta, v_quien, (x.l->>'cantidad')::numeric, (x.l->>'precio')::numeric, coalesce((x.l->>'retencion')::boolean, false)
    from jsonb_array_elements(p_lineas) with ordinality x(l, n);
  return jsonb_build_object('cifras', v_c, 'frase', format('Apuntado: se factura al cliente %s en %s %s: base %s € + IVA %s €%s = %s €, lo cobrado.', p_cliente, v_n,
    case when v_n = 1 then 'línea' else 'líneas' end, public._conta_qbo_eur((v_c->>'base_cent')::bigint), public._conta_qbo_eur((v_c->>'iva_cent')::bigint),
    case when (v_c->>'ret_cent')::bigint > 0 then ' − retención ' || public._conta_qbo_eur((v_c->>'ret_cent')::bigint) || ' €' else '' end,
    public._conta_qbo_eur((v_c->>'total_cent')::bigint)));
end $partir$;
comment on function public.conta_banco_partir(uuid, text, int, jsonb) is
  'A09 · «Sí, como su factura de <mes>» y «Repartir a mano»: un cobro del banco o con tarjeta, a facturar en varias líneas {concepto, texto, cantidad, precio, retencion}, si dan lo cobrado al céntimo como las calcula Cegid. Solo quien puede en la gestoría.';
revoke all on function public.conta_banco_partir(uuid, text, int, jsonb) from public, anon;
grant execute on function public.conta_banco_partir(uuid, text, int, jsonb) to authenticated;

-- conta_qbo_emitir: la de la 2210 (A03), con las líneas partidas como Cegid (A09).
create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_k jsonb;
  v_sup bigint; v_s jsonb; v_cta521 uuid; v_pos int; v_pdf jsonb; v_pdf_base bigint; v_pdf_sup bigint;
  v_seco boolean := coalesce(current_setting('conta.qbo_en_seco', true), '') = 'si'; v_mes_serv date; v_nota text;
  v_trabajo uuid := nullif(current_setting('conta.qbo_trabajo', true), '')::uuid; v_job public.conta_qbo_emision; v_plan jsonb;
  v_ret bigint; v_retiene boolean; v_ret15 uuid;
  -- A09 · Las líneas partidas como Cegid (cantidad × precio de 4 decimales): su suma sin redondear y si la factura lleva alguna.
  v_exacta numeric; v_hay_partida boolean; v_linea_ok boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  if p_prueba and jsonb_array_length(p_facturas) <> 1 then raise exception 'La prueba es con una sola factura.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  -- R23g · El año de la numeración (respuesta 6, punto 13): el de hoy, que tiene que ser el del mes que se factura. Si no, no se
  -- sabe con qué numeración va (QBO lo dice) y no se emite.
  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;
  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;
  -- A03 · La empresa que factura con retención (la autónoma, persona física): sus líneas pueden llevar la del 15 %.
  v_retiene := public._conta_qbo_empresa_retiene(p_company);
  select id into v_ret15 from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;
  if v_retiene and v_ret15 is null then raise exception 'No encuentro la retención del 15 %% de profesionales.' using errcode = '23514'; end if;
  -- El visto bueno de QBO de esa serie y mes.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  -- R23g (Julio, 30/11) · No se emite una factura suelta: fuera de la comprobación en seco, solo emite el trabajo de emitir el mes
  -- entero (conta_qbo_emision_pedir, con su confirmación en pantalla). Ni «la de prueba» ni una llamada directa.
  if not v_seco and v_trabajo is null then
    raise exception 'No se emite una factura suelta: el mes se emite de una vez, con «Emitir» y su confirmación.' using errcode = '23514', hint = 'suelta';
  end if;
  -- R23g · La numeración, justo antes de numerar: con el cerrojo de la serie, Cegid releído (lo mayor de lo leído) y sin huecos.
  perform public._conta_qbo_numeracion_ok(p_company, p_serie, v_anio);
  -- R23g · En el trabajo de emitir, el lote es el que se pidió y comprobó entero al empezar, con el mismo visto bueno.
  if v_trabajo is not null then
    select * into v_job from public.conta_qbo_emision where id = v_trabajo and company_id = p_company and mes = p_mes;
    select s into v_plan from jsonb_array_elements(v_job.plan->'series') s where s->>'serie' = p_serie;
    if v_job.id is null or v_job.estado <> 'pedido' or v_job.comprobado is null or v_plan is null then
      raise exception 'Este lote no es el que se pidió y se comprobó: no se emite.' using errcode = '23514';
    end if;
    if (v_plan->>'vb_id')::uuid <> v_vb.id then
      raise exception 'El visto bueno de QBO de la serie % ha cambiado desde que se pidió emitir: vuelve a darlo y pide emitir otra vez.', p_serie using errcode = '23514', hint = 'visto_bueno';
    end if;
    if exists (select 1 from jsonb_array_elements(p_facturas) x
                where not exists (select 1 from jsonb_array_elements(v_plan->'facturas') y where y = x)) then
      raise exception 'Una factura de esta tanda no está en el lote que se pidió: no se emite.' using errcode = '23514';
    end if;
  end if;

  -- Cada factura, comprobada antes de escribir nada.
  v_n := 0; v_cent := 0;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    -- A03 · Una línea con retención solo en la empresa que factura con retención (la autónoma); en otra (QBO), nunca.
    if not v_retiene and exists (select 1 from jsonb_array_elements(coalesce(v_x->'lineas', '[]'::jsonb)) l where coalesce((l->>'retencion_cent')::bigint, 0) <> 0) then
      raise exception 'Una línea de la factura del cliente % lleva retención y esta empresa no factura con retención: no se emite.', v_cli using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;
    select array_agg(value) into v_cobros from jsonb_array_elements_text(v_x->'cobros');
    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;
    -- Sus cobros: líneas retiradas de Cegid de ese mes, cliente y serie o, en la serie 3, cobros de Contasimple de ese cliente; y
    -- aún sin factura.
    select c.n, c.cent into v_n_ya, v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, v_cobros, v_seco) c;
    if v_n_ya <> array_length(v_cobros, 1) then
      raise exception 'Algún cobro de la factura del cliente % no es %: no se emite.', v_cli,
        format('una línea retirada de Cegid de %s, de ese cliente y de la serie %s', p_mes, p_serie)
        || case when p_serie = '3' then ', ni un cobro de Contasimple de ese cliente' else '' end using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and gc_id = any (v_cobros)) then
      raise exception 'Algún cobro de la factura del cliente % ya tiene factura.', v_cli using errcode = '23505';
    end if;
    -- Sus líneas: base + IVA al 21 % línea a línea, que dan exactamente lo cobrado.
    v_base := 0; v_iva := 0; v_ret := 0; v_exacta := 0; v_hay_partida := false; v_linea_ok := true;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      -- A09 · Una línea partida como Cegid: su base es su cantidad por su precio (hasta 4 decimales), redondeada.
      if nullif(v_l->>'precio', '') is not null then
        if coalesce((v_l->>'cantidad')::numeric, 0) <= 0 or (v_l->>'precio')::numeric <= 0
           or (v_l->>'precio')::numeric <> round((v_l->>'precio')::numeric, 4) or (v_l->>'cantidad')::numeric <> round((v_l->>'cantidad')::numeric, 3) then
          raise exception 'Una línea de la factura del cliente % lleva una cantidad o un precio que no valen (más de 0; el precio, con 4 decimales como mucho).', v_cli using errcode = '22023';
        end if;
        if round((v_l->>'cantidad')::numeric * (v_l->>'precio')::numeric * 100) <> (v_l->>'base_cent')::bigint then
          raise exception 'Una línea de la factura del cliente % no es su cantidad por su precio: no se emite.', v_cli using errcode = '23514';
        end if;
        v_exacta := v_exacta + (v_l->>'cantidad')::numeric * (v_l->>'precio')::numeric;
        if (v_l->>'cantidad')::numeric * (v_l->>'precio')::numeric * 100 <> (v_l->>'base_cent')::bigint then v_hay_partida := true; end if;
      else
        v_exacta := v_exacta + (v_l->>'base_cent')::numeric / 100;
      end if;
      -- R23r · El IVA línea a línea (decisión de Julio, 30/11): la cuota de cada línea es su base al 21 %, redondeada, sin
      -- ningún céntimo de margen; la de la factura (y la 477 del asiento), su suma. A09 · Con alguna línea partida como Cegid
      -- (sin céntimos exactos), la de la factura va sobre la suma sin redondear (abajo); cada línea, ni negativa.
      if (v_l->>'iva_cent')::bigint < 0 then
        raise exception 'Una línea de la factura del cliente % lleva un IVA negativo: no se emite.', v_cli using errcode = '23514';
      end if;
      if (v_l->>'iva_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.21) then v_linea_ok := false; end if;
      -- A03 · La retención de la línea: solo en la empresa que retiene, y el 15 %% de su base redondeado en la línea (como
      -- _conta_venta_cifras). En otra empresa (QBO), ninguna: como siempre.
      if coalesce((v_l->>'retencion_cent')::bigint, 0) <> 0 then
        if (v_l->>'retencion_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.15) then
          raise exception 'Una línea de la factura del cliente % no lleva su retención del 15 %% redondeada en la línea: no se emite.', v_cli using errcode = '23514';
        end if;
        v_ret := v_ret + (v_l->>'retencion_cent')::bigint;
      end if;
      v_base := v_base + (v_l->>'base_cent')::bigint; v_iva := v_iva + (v_l->>'iva_cent')::bigint;
    end loop;
    -- A09 · El IVA: con alguna línea partida como Cegid, el 21 % de la suma sin redondear, redondeado al final, y la base, esa suma
    -- redondeada (como Cegid); si no, línea a línea (R23r), como siempre.
    if v_hay_partida then
      if round(v_exacta * 100) <> v_base then
        raise exception 'Las líneas de la factura del cliente % suman % € redondeadas y % € sin redondear: no se emite.', v_cli, public._conta_qbo_eur(v_base), public._conta_qbo_eur(round(v_exacta * 100)::bigint) using errcode = '23514';
      end if;
      if v_iva <> round(v_exacta * 21) then
        raise exception 'El IVA de la factura del cliente % no es el 21 %% de la suma de sus líneas sin redondear (% €), como en Cegid: no se emite.', v_cli, public._conta_qbo_eur(round(v_exacta * 21)::bigint) using errcode = '23514';
      end if;
    elsif not v_linea_ok then
      raise exception 'Una línea de la factura del cliente % no lleva su IVA al 21 %% redondeado en la línea: no se emite.', v_cli using errcode = '23514';
    end if;
    -- R23d · Sus suplidos: sin IVA y fuera de la base; cada uno con qué es y más de 0 €.
    v_sup := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      if nullif(btrim(v_s->>'frase'), '') is null then raise exception 'Un suplido de la factura del cliente % no dice qué es.', v_cli using errcode = '22023'; end if;
      if coalesce((v_s->>'cent')::bigint, 0) <= 0 then raise exception 'Un suplido de la factura del cliente % es de 0 €.', v_cli using errcode = '22023'; end if;
      v_sup := v_sup + (v_s->>'cent')::bigint;
    end loop;
    -- A03 · Con su retención, si la lleva (la autónoma): base + IVA − retención + suplidos = lo cobrado, al céntimo.
    if v_ret <> 0 and v_sup <> 0 then raise exception 'La factura del cliente % lleva retención y suplidos: aún no se emite así.', v_cli using errcode = '23514'; end if;
    if v_base + v_iva - v_ret + v_sup <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva - v_ret + v_sup), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- R23g · Lo que pinta su PDF: las mismas cifras que sus líneas (las filas suman la base; los suplidos, los suyos).
    v_pdf := v_x->'pdf';
    if v_pdf is null or jsonb_typeof(v_pdf->'filas') <> 'array' or jsonb_array_length(v_pdf->'filas') = 0 then
      raise exception 'Falta cómo sale el PDF de la factura del cliente %: no se emite.', v_cli using errcode = '22023';
    end if;
    select coalesce(sum(case when f->>'tipo' = 'grupo' then (select coalesce(sum((t->>'importeCent')::bigint), 0) from jsonb_array_elements(f->'trabajadores') t)
                             else (f->>'importeCent')::bigint end), 0) into v_pdf_base from jsonb_array_elements(v_pdf->'filas') f;
    select coalesce(sum((s->>'cent')::bigint), 0) into v_pdf_sup from jsonb_array_elements(coalesce(v_pdf->'suplidos', '[]'::jsonb)) s;
    if v_pdf_base <> v_base or v_pdf_sup <> v_sup then
      raise exception 'El PDF de la factura del cliente % no dice lo mismo que sus líneas (% € de base en el PDF y % € en las líneas): no se emite.', v_cli,
        public._conta_qbo_eur(v_pdf_base), public._conta_qbo_eur(v_base) using errcode = '23514';
    end if;
    -- Su ficha: con NIF y dirección (los datos obligatorios del Reglamento de facturación).
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    if v_party is null then raise exception 'El cliente % no tiene ficha en Sumied con ese código: no se emite.', v_cli using errcode = '23514'; end if;
    select p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city into v_fis from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
    if coalesce(btrim(v_fis.tax_id), '') = '' or coalesce(btrim(v_fis.fiscal_street), '') = '' or coalesce(btrim(v_fis.fiscal_postal_code), '') = '' or coalesce(btrim(v_fis.fiscal_city), '') = '' then
      raise exception 'Al cliente % le falta % en su ficha: no se emite.', v_cli,
        case when coalesce(btrim(v_fis.tax_id), '') = '' then 'el NIF' else 'la dirección' end using errcode = '23514';
    end if;
    -- R23d · La 521 de cada suplido: la elegida, o la del cliente que se sabe sin preguntar (o se abrirá una nueva).
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      perform public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, false, v_quien);
    end loop;
    v_n := v_n + 1; v_cent := v_cent + v_suma;
  end loop;

  -- El lote contra el visto bueno de QBO (salvo la prueba y salvo en el trabajo, que lo comprobó entero al empezar): lo emitido,
  -- este lote y lo que queda fuera dan lo mismo.
  if not p_prueba and v_trabajo is null then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya
      from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
     where e.company_id = p_company and e.mes = p_mes and e.serie = p_serie;
    select count(*), coalesce(sum((x->>'total_cent')::bigint), 0) into v_n_fuera, v_cent_fuera from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x;
    if exists (select 1 from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x where nullif(btrim(x->>'porque'), '') is null) then
      raise exception 'Cada factura que queda fuera lleva su porqué.' using errcode = '22023';
    end if;
    if v_n_ya + v_n + v_n_fuera <> v_vb.facturas or v_cent_ya + v_cent + v_cent_fuera <> round(v_vb.total * 100) then
      raise exception 'Lo emitido (% facturas, % €), este lote (%, % €) y lo que queda fuera (%, % €) no dan el visto bueno de QBO de la serie % (% facturas, % €): no se emite.',
        v_n_ya, public._conta_qbo_eur(v_cent_ya), v_n, public._conta_qbo_eur(v_cent), v_n_fuera, public._conta_qbo_eur(v_cent_fuera), p_serie, v_vb.facturas,
        public._conta_qbo_eur(round(v_vb.total * 100)::bigint) using errcode = '23514';
    end if;
  end if;

  -- En seco, aquí se vuelve: todo comprobado y nada escrito.
  if v_seco then return jsonb_build_object('ok', true, 'n', v_n, 'cent', v_cent); end if;

  -- La nota de la factura: el mes del servicio en palabras (QBO cobra a mes vencido: el de antes del de la factura).
  v_mes_serv := ((p_mes || '-01')::date - interval '1 month')::date;
  -- A03 · También la autónoma: su factura es igual que la de QBO (Julio, 01/12, 21:42).
  v_nota := 'Servicios de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from v_mes_serv)::int]
            || ' de ' || extract(year from v_mes_serv)::int || '.';

  -- Emitir, una a una, con las piezas del cobro del G05.
  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    perform public._conta_cobro_cuenta_cliente(p_company, v_party, v_quien);
    v_lin := '[]'::jsonb; v_fact := jsonb_build_object('lineas', '[]'::jsonb);
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      -- A09 · Una línea partida como Cegid, con su cantidad y su precio (2 × 1,6529); si no, 1 × su base.
      v_lin := v_lin || jsonb_build_array(jsonb_build_object('concepto', btrim(v_l->>'concepto'),
        'cantidad', coalesce(nullif(v_l->>'cantidad', '')::numeric, 1), 'precio', coalesce(nullif(v_l->>'precio', '')::numeric, (v_l->>'base_cent')::numeric / 100),
        'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705,
        -- A03 · La retención de la línea, si la lleva.
        'retencion_id', case when coalesce((v_l->>'retencion_cent')::bigint, 0) <> 0 then v_ret15 end));
      v_fact := jsonb_set(v_fact, '{lineas}', (v_fact->'lineas') || jsonb_build_array(jsonb_build_object('ivaCent', (v_l->>'iva_cent')::bigint)));
    end loop;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', p_serie,
      'notas', v_nota), v_lin, v_quien);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- R23d · Los suplidos, cada uno con su 521 (la del cliente o una nueva de la 5210 «Suplidos <cliente>»).
    v_pos := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      v_cta521 := public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, true, v_quien);
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_cuenta, p_company, v_id, v_pos, btrim(v_s->>'frase'), (v_s->>'cent')::numeric / 100, v_cta521);
      v_total := v_total + (v_s->>'cent')::numeric / 100;
    end loop;
    -- Respuesta 6, punto 1: lo cobrado de esa factura, contado como en la primera comprobación (sin las deshechas).
    select c.cent into v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, array(select jsonb_array_elements_text(v_x->'cobros')), false) c;
    if round(v_total * 100) <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite nada.', v_cli, public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Este encargo no envía nada a Hacienda: si la empresa usara Verifactu, para.
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if (v_e->>'total')::numeric <> v_total then
      raise exception 'La factura del cliente % ha salido por % € y tenía que salir por % €: no se emite nada.', v_cli, v_e->>'total', v_total using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    values (p_company, v_cuenta, p_mes, p_serie, v_cli, v_id, p_prueba, v_quien,
            jsonb_build_object('filas', v_x->'pdf'->'filas', 'pago', v_x->'pdf'->'pago', 'pagado', v_x->'pdf'->'pagado', 'codigo', v_cli,
                               'suplidos', coalesce(v_x->'suplidos', '[]'::jsonb), 'mes_servicio', public._conta_qbo_mes_palabras(v_mes_serv)));
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
    select p_company, v_cuenta, c, v_id from jsonb_array_elements_text(v_x->'cobros') c;
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('cliente', v_cli, 'factura', v_id, 'numero', v_numero, 'fecha', v_hoy, 'total_cent', round(v_total * 100)));
  end loop;
  update public.conta_factura_sumied_mes set emitida_at = coalesce(emitida_at, now()), emitida_por = coalesce(emitida_por, v_quien) where company_id = p_company and mes = p_mes;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de la serie %s de %s: de la %s a la %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura' else 'facturas' end, p_serie, p_mes,
      v_hechas->0->>'numero', v_hechas->-1->>'numero', public._conta_qbo_eur(v_cent)));
end $$;
