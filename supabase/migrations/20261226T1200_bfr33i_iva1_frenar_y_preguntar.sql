-- supabase/migrations/20261226T1200_bfr33i_iva1_frenar_y_preguntar.sql
-- cambia: public._conta_factura_apuntar(uuid) · prueba: supabase/staging/sql/20261226_bfr33i_iva1_frenar_y_preguntar_prueba.sql
-- cambia: public._conta_estimacion_recibidas_solas(uuid) · prueba: supabase/staging/sql/20261226_bfr33i_iva1_frenar_y_preguntar_prueba.sql
--
-- IVA1 · LAS FACTURAS PARADAS, CON SU MOTIVO DENTRO, Y EL IVA DUDOSO, PREGUNTADO (Julio, 26/12: «ser prácticos, rápidos, pero sin errores»; «ok» a frenar los
-- regalos, los restaurantes y otros gastos con IVA dudoso, y preguntar antes de deducirlo).
--   1. conta_factura_espera(factura): por qué no se contabiliza sola, mirado ahora mismo y no en la última pasada, y si hay que contestar por su IVA. Solo lee.
--   2. _conta_iva_dudoso(factura): lo que el artículo 96 de la Ley del IVA no deja deducir, o solo con condiciones: regalos, comida, bebida y tabaco, espectáculos,
--      joyas, y restaurantes y hoteles. Lo dicen las líneas leídas, el nombre del proveedor o el de su cuenta de gasto. No mira lo que se compra para vender o
--      cocinar (cuenta del grupo 60, consumos de un autónomo o proveedor que entrega mercancía), ni la que no lleva IVA o ya está marcada como no deducible.
--   3. Las dos pasadas del guardado solo no apuntan una así hasta que una persona conteste. Solo frena a la que iba a salir sola: las demás guardan su motivo.
--   4. conta_iva_dudoso_responder: «se deduce» se guarda con quién y cuándo; «no se deduce» la marca con la función de siempre (D07).
-- La respuesta es de esa factura, no del proveedor: el mismo restaurante puede ser una comida de trabajo o una celebración.
--
-- CAMBIA dos funciones, con su respaldo y la misma firma, y crea una tabla y ocho funciones. No escribe en ninguna fila: no apunta, no marca y no deshace nada de lo ya
-- contabilizado. Nada va a clientes ni a Cegid y nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1200_bfr33i_iva1_frenar_y_preguntar.down.sql

create table if not exists public.conta_iva_respuesta (
  invoice_id  uuid primary key references public.supplier_invoice(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  clase       text not null,
  at          timestamptz not null default now(),
  by_name     text
);
comment on table public.conta_iva_respuesta is
  'IVA1 · La recibida con IVA dudoso (un regalo, un restaurante…) de la que una persona ha dicho que su IVA SÍ se deduce, con quién y cuándo. La que no se deduce va en supplier_invoice.vat_non_deductible.';
create index if not exists conta_iva_respuesta_cuenta on public.conta_iva_respuesta (account_id);
alter table public.conta_iva_respuesta enable row level security;
drop policy if exists conta_iva_respuesta_leer on public.conta_iva_respuesta;
create policy conta_iva_respuesta_leer on public.conta_iva_respuesta for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_iva_respuesta from anon, authenticated;
grant select on table public.conta_iva_respuesta to authenticated;

-- 1 · ¿Tiene el IVA dudoso? null: no, o ya está contestado. ──────────────────────────────────────────────────────────────────
create or replace function public._conta_iva_dudoso(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.supplier_invoice; v_prov text; v_cuenta text; v_codigo text; v_lineas text; v_clase text; v_que text; v_ley text;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or coalesce(v.source, '') in ('traida', 'lote', 'liquidacion') or coalesce(v.tax_total, 0) = 0 or coalesce(v.vat_non_deductible, false)
     or coalesce(v.vat_deductible_pct, 100) = 0 then return null; end if;
  if exists (select 1 from public.conta_iva_respuesta r where r.invoice_id = v.id) then return null; end if;
  select a.code, a.name into v_codigo, v_cuenta from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.account_id = v.account_id and k.company_id = v.company_id and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and k.role = 'gasto' limit 1;
  -- Lo que se compra para venderlo o cocinarlo no es una atención ni un regalo.
  if v_codigo ~ '^60' or coalesce(public._conta_entrega_mercancia(v.supplier_id), false) then return null; end if;
  select s.name into v_prov from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id;
  v_prov := public._r14_sin_tildes(concat_ws(' ', v_prov, v.reading -> 'factura' -> 'proveedor' ->> 'nombre'));
  v_cuenta := public._r14_sin_tildes(v_cuenta);
  select public._r14_sin_tildes(string_agg(t, ' | ')) into v_lineas from (
    select l ->> 'raw_text' t from public.goods_receipt_ai_session g
      cross join lateral jsonb_array_elements(case when jsonb_typeof(g.parsed_result -> 'lines') = 'array' then g.parsed_result -> 'lines' else '[]'::jsonb end) l
     where g.id = v.ai_session_id and g.account_id = v.account_id
    union all
    select x.raw_text from public.supplier_invoice_line x where x.supplier_invoice_id = v.id) y where nullif(btrim(t), '') is not null;

  if concat_ws(' | ', v_lineas, v_cuenta) ~ '\m(regalos?|obsequios?|cestas? (de )?navid\w*|lotes? (de )?navid\w*|aguinaldos?|gift ?cards?|loteria|atenciones a (clientes|empleados|terceros))\M' then
    v_clase := 'regalo'; v_que := 'un regalo o un obsequio';
    v_ley := 'En general, el IVA de lo que se regala a clientes o empleados no se deduce.';
  elsif v_lineas ~ '\m(vinos?|cavas?|champan|champagne|whisky|ginebra|licor(es)?|jamon(es)?|turron(es)?|bombon(es)?|tabaco|cigarrillos?)\M' then
    v_clase := 'comida'; v_que := 'comida, bebida o tabaco';
    v_ley := 'Su IVA solo se deduce si se compra para vender o transformar.';
  elsif concat_ws(' | ', v_lineas, v_prov) ~ '\m(teatros?|conciertos?|espectaculos?|palcos?|parque de atracciones)\M' then
    v_clase := 'espectaculo'; v_que := 'un espectáculo o una actividad de ocio';
    v_ley := 'En general, su IVA no se deduce.';
  elsif concat_ws(' | ', v_lineas, v_prov) ~ '\m(joyas?|joyeria|relojeria)\M' then
    v_clase := 'joya'; v_que := 'una joya';
    v_ley := 'En general, su IVA no se deduce.';
  elsif concat_ws(' | ', v_prov, v_cuenta) ~ '\m(restaurantes?|cafeterias?|cervecerias?|asador|marisqueria|pizzeria|hamburgueseria|taberna|meson|hotel(es)?|hostal|parador(es)?|comidas?|manutencion)\M'
     or v_lineas ~ '\m(menu del dia|menus? de grupo|almuerzos?|cenas?|pernoctacion(es)?|alojamiento)\M' then
    v_clase := 'restaurante'; v_que := 'un restaurante o un hotel';
    v_ley := 'Su IVA se deduce si es un gasto de la actividad (una comida de trabajo, un viaje), no si es una celebración o un gasto personal.';
  end if;
  if v_clase is null then return null; end if;
  return jsonb_build_object('clase', v_clase, 'que', v_que, 'iva', v.tax_total,
    'motivo', format('Falta decir si su IVA se deduce: parece %s.', v_que), 'texto', format('Parece %s. %s', v_que, v_ley));
end $$;
revoke all on function public._conta_iva_dudoso(uuid) from public, anon, authenticated;
grant execute on function public._conta_iva_dudoso(uuid) to service_role;
comment on function public._conta_iva_dudoso(uuid) is
  'IVA1 · ¿Hay que preguntar si se deduce el IVA de esta recibida (artículo 96 de la Ley del IVA)? {clase, que, iva, motivo, texto}; null si no, o si ya está contestado. Pura lectura.';

-- 2 · El freno de las dos pasadas: solo para la que iba a salir sola. ───────────────────────────────────────────────────────────
create or replace function public._conta_iva_dudoso_frena(p_invoice uuid, p_s jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d jsonb;
begin
  if not (coalesce((p_s ->> 'seguro')::boolean, false) or coalesce((p_s ->> 'segura')::boolean, false)) then return p_s; end if;
  -- Lo que ya no se va a deducir (un ticket al gasto), y los consumos de un autónomo, no se preguntan.
  if coalesce((p_s ->> 'ticket')::boolean, false) or coalesce((p_s ->> 'no_deducible')::boolean, false) or p_s ->> 'grupo' in ('01', '02', '03') then return p_s; end if;
  d := public._conta_iva_dudoso(p_invoice);
  if d is null then return p_s; end if;
  return jsonb_build_object('seguro', false, 'segura', false, 'clase', 'iva_dudoso', 'motivo', d ->> 'motivo');
end $$;
revoke all on function public._conta_iva_dudoso_frena(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_iva_dudoso_frena(uuid, jsonb) to service_role;

select public._respaldar_funcion('public._conta_factura_apuntar(uuid)', '20261226T1200_bfr33i_iva1_frenar_y_preguntar');
select public._respaldar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261226T1200_bfr33i_iva1_frenar_y_preguntar');
do $$
declare r record; v_def text; v_n int;
begin
  for r in select * from (values
    ('public._conta_factura_apuntar(uuid)', 'coalesce(public._conta_no_es_compra(v.id), public._conta_factura_segura(v.id))',
     'coalesce(public._conta_no_es_compra(v.id), public._conta_iva_dudoso_frena(v.id, public._conta_factura_segura(v.id)) /* IVA1 */)'),
    ('public._conta_estimacion_recibidas_solas(uuid)', 'coalesce(public._conta_no_es_compra(x.id) /* NOC1 */, public._conta_estimacion_recibida_segura(x.id))',
     'coalesce(public._conta_no_es_compra(x.id) /* NOC1 */, public._conta_iva_dudoso_frena(x.id, public._conta_estimacion_recibida_segura(x.id)) /* IVA1 */)')) x(f, antes, ahora) loop
    v_def := pg_get_functiondef(r.f::regprocedure);
    continue when position('IVA1' in v_def) > 0;   -- pasada dos veces
    v_n := (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes);
    if v_n <> 1 then raise exception 'IVA1: % no tiene una sola vez el trozo que se cambia (lo tiene % veces): no se cambia nada.', r.f, v_n; end if;
    execute replace(v_def, r.antes, r.ahora);
  end loop;
end $$;

-- 3 · Por qué espera esta factura, ahora. ──────────────────────────────────────────────────────────────────────────────────
-- Lo que diría la pasada: {seguro o segura, motivo}. null: ya no espera (contabilizada, en los libros o apartada).
create or replace function public._conta_factura_espera(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.supplier_invoice; s jsonb; v_auto public.supplier_invoice_auto;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or v.company_id is null or v.status not in ('en_revision', 'aprobada') or v.discarded_at is not null or v.journal_entry_id is not null
     or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
     or exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status = 'validado') then
    return null;
  end if;
  select * into v_auto from public.supplier_invoice_auto where invoice_id = v.id;
  if v_auto.estado = 'deshecha' then
    return jsonb_build_object('seguro', false, 'motivo', coalesce(v_auto.porque, 'Una persona la devolvió a «Por revisar».') || ' No se contabiliza sola otra vez.');
  end if;
  s := public._conta_no_es_compra(v.id);
  if s is not null then return s; end if;
  return public._conta_iva_dudoso_frena(v.id, case when public._conta_303_estimacion(v.company_id) then public._conta_estimacion_recibida_segura(v.id) else public._conta_factura_segura(v.id) end);
end $$;
revoke all on function public._conta_factura_espera(uuid) from public, anon, authenticated;
grant execute on function public._conta_factura_espera(uuid) to service_role;

create or replace function public.conta_factura_espera(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.supplier_invoice; s jsonb; v_solas boolean;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or not public.belongs_to_account(v.account_id) then raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501'; end if;
  s := public._conta_factura_espera(v.id);
  if s is null then return jsonb_build_object('espera', false); end if;
  v_solas := coalesce((select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = v.company_id), false);
  return jsonb_build_object('espera', true, 'solas', v_solas, 'segura', coalesce((s ->> 'seguro')::boolean, (s ->> 'segura')::boolean, false), 'motivo', s ->> 'motivo',
    'iva', public._conta_iva_dudoso(v.id), 'no_deducible', coalesce(v.vat_non_deductible, false));
end $$;
revoke all on function public.conta_factura_espera(uuid) from public, anon;
grant execute on function public.conta_factura_espera(uuid) to authenticated, service_role;
comment on function public.conta_factura_espera(uuid) is
  'IVA1 · Por qué una recibida no se contabiliza sola, mirado ahora: {espera, solas (el interruptor de la empresa), segura, motivo, iva (la pregunta del IVA dudoso o null), no_deducible}. Pura lectura.';

-- Las de una lista con la pregunta sin contestar: ninguna de ellas está «lista para validar».
create or replace function public.conta_iva_dudoso_de(p_company uuid, p_facturas uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no es tuya.' using errcode = '42501'; end if;
  return coalesce((select jsonb_object_agg(v.id, d ->> 'motivo') from public.supplier_invoice v cross join lateral public._conta_iva_dudoso(v.id) d
    where v.account_id = v_acc and v.id = any (p_facturas) and (v.company_id = p_company or v.company_id is null) and v.status in ('en_revision', 'aprobada', 'pagada') and d is not null), '{}'::jsonb);
end $$;
revoke all on function public.conta_iva_dudoso_de(uuid, uuid[]) from public, anon;
grant execute on function public.conta_iva_dudoso_de(uuid, uuid[]) to authenticated, service_role;
comment on function public.conta_iva_dudoso_de(uuid, uuid[]) is 'IVA1 · De esas recibidas, las que tienen sin contestar si su IVA se deduce: {factura: motivo}. Pura lectura.';

-- El motivo guardado de la lista, puesto al día sin esperar a la pasada: después de guardar la cuenta de un proveedor o de contestar. No contabiliza nada.
create or replace function public._conta_motivo_al_dia(p_invoice uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s jsonb := public._conta_factura_espera(p_invoice);
begin
  if s is null then return; end if;
  update public.supplier_invoice_auto set at = now(), porque = case when coalesce((s ->> 'seguro')::boolean, (s ->> 'segura')::boolean, false)
      then 'Está todo: se contabiliza sola en la próxima media hora.' else s ->> 'motivo' end
   where invoice_id = p_invoice and estado = 'no';
end $$;
revoke all on function public._conta_motivo_al_dia(uuid) from public, anon, authenticated;
grant execute on function public._conta_motivo_al_dia(uuid) to service_role;

create or replace function public.conta_proveedor_motivos_al_dia(p_company uuid, p_supplier uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_acc uuid; x uuid; n int := 0;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no es tuya.' using errcode = '42501'; end if;
  for x in select v.id from public.supplier_invoice v join public.supplier_invoice_auto a on a.invoice_id = v.id and a.estado = 'no'
            where v.account_id = v_acc and v.company_id = p_company and v.supplier_id = p_supplier and v.status in ('en_revision', 'aprobada') and v.discarded_at is null loop
    perform public._conta_motivo_al_dia(x); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.conta_proveedor_motivos_al_dia(uuid, uuid) from public, anon;
grant execute on function public.conta_proveedor_motivos_al_dia(uuid, uuid) to authenticated;
comment on function public.conta_proveedor_motivos_al_dia(uuid, uuid) is
  'IVA1 · Vuelve a mirar por qué esperan las recibidas de un proveedor (tras guardar su cuenta de gasto) y pone al día su motivo. Devuelve cuántas. No contabiliza ninguna.';

-- 4 · La respuesta. ────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_iva_dudoso_responder(p_invoice uuid, p_deduce boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.supplier_invoice; d jsonb; r jsonb; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  if v.id is null or not public.belongs_to_account(v.account_id) then raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501'; end if;
  if p_deduce is null then raise exception 'Di si su IVA se deduce o no.' using errcode = '22023'; end if;
  if v.status not in ('en_revision', 'aprobada', 'pagada') or v.discarded_at is not null or v.journal_entry_id is not null
     or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
     or exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status = 'validado') then
    raise exception 'Ya no está por revisar: su IVA no se cambia desde aquí.' using errcode = '22023';
  end if;
  d := public._conta_iva_dudoso(v.id);
  if d is null then raise exception 'Esta factura no tiene esa pregunta pendiente: vuelve a abrirla.' using errcode = '22023'; end if;
  if not p_deduce then
    r := public.conta_recibida_iva_no_deducible(v.id, true, 'otro', 'es ' || (d ->> 'que'), v_quien);
    perform public._conta_motivo_al_dia(v.id);
    return jsonb_build_object('deduce', false, 'texto', r ->> 'texto');
  end if;
  insert into public.conta_iva_respuesta (invoice_id, account_id, clase, by_name) values (v.id, v.account_id, d ->> 'clase', v_quien)
  on conflict (invoice_id) do update set clase = excluded.clase, by_name = excluded.by_name, at = now();
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  values (v.account_id, v.id, v_quien, 'guardar', jsonb_build_array(jsonb_build_object('campo', 'iva_dudoso', 'antes', null, 'ahora', jsonb_build_object('deduce', true, 'clase', d ->> 'clase'))));
  perform public._conta_motivo_al_dia(v.id);
  return jsonb_build_object('deduce', true, 'texto', 'Guardado: su IVA se deduce. Lo ha dicho ' || v_quien || '.');
end $$;
revoke all on function public.conta_iva_dudoso_responder(uuid, boolean, text) from public, anon;
grant execute on function public.conta_iva_dudoso_responder(uuid, boolean, text) to authenticated;
comment on function public.conta_iva_dudoso_responder(uuid, boolean, text) is
  'IVA1 · Contesta si se deduce el IVA de una recibida con IVA dudoso. Sí: queda en conta_iva_respuesta. No: la marca con conta_recibida_iva_no_deducible. No contabiliza nada.';
