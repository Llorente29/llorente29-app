-- supabase/migrations/20261231T0130_d5szpu_alt14_asientos_permitidos.sql
-- cambia: public.conta_alta_sociedad_comprobar(uuid,uuid), public.conta_traer_cargar(uuid,text,jsonb,text), public._conta_traer_marcar_descuadre(uuid), public.conta_motivos_para_validar(uuid) · prueba: supabase/staging/sql/20261231_d5szpu_alt14_asientos_permitidos_prueba.sql
--
-- ALT14 · UN ASIENTO MAL HECHO EN ERP10 ENTRA TAL CUAL SI JULIO LO HA DICHO, UNO A UNO. Son de antes de octubre: en ERP10 no se tocan, y sin ellos la sociedad no puede entrar.
--   · La lista (conta_alta_asiento_permitido): sociedad, asiento (serie, documento y fecha) y lo que se le permite, al céntimo. Solo la escribe una migración, con el sí de Julio
--     (31/12 1:02, tarjeta «¿Meto la 1152 y la 1170 con los errores que traen de Cegid?»: «Sí, iguales a Cegid y marcados»).
--   · Descuadrado por más de 0,10 €: entra sin tocar ningún importe, con la marca de siempre («descuadre-de-diez») y el permiso dentro. Si en ERP10 cambia la diferencia, deja de valer.
--   · Con una línea con importe y sin cuenta: esa línea, y solo si es una y por ese importe, va a la cuenta que dice la lista (la 555, partidas pendientes de aplicación).
--     Lo dicen su concepto y la marca del asiento («linea-sin-cuenta-de-diez»).
--   · Todo lo demás sigue parando igual: ni un asiento más, ni otra diferencia.
-- Las cuatro funciones llevan su respaldo y solo cambian en su trozo. No toca ninguna fila que ya hubiera.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0130_d5szpu_alt14_asientos_permitidos.down.sql
set local lock_timeout = '10s';

create table if not exists public.conta_alta_asiento_permitido (
  account_id uuid not null references public.accounts (id) on delete cascade, codigo text not null, serie text not null, documento text not null, fecha date not null,
  descuadre integer, cuenta text, importe integer, permiso text not null, puesto_en timestamptz not null default now(),
  primary key (account_id, codigo, serie, documento, fecha),
  constraint conta_alta_asiento_permitido_que check ((descuadre is not null) <> (cuenta is not null) and (cuenta is null) = (importe is null) and descuadre is distinct from 0 and cuenta ~ '^555[0-9]*$'));
comment on table public.conta_alta_asiento_permitido is
  'ALT14 · Asientos mal hechos en ERP10 que entran tal cual en el alta de una sociedad, uno a uno y con el permiso de quien lo dijo. descuadre: debe menos haber, en céntimos, exacto. cuenta: a dónde va su línea sin cuenta. importe: el de esa línea, debe menos haber, en céntimos, exacto.';
alter table public.conta_alta_asiento_permitido enable row level security;
revoke all on public.conta_alta_asiento_permitido from public, anon, authenticated, service_role;
grant select on public.conta_alta_asiento_permitido to service_role;

insert into public.conta_alta_asiento_permitido (account_id, codigo, serie, documento, fecha, descuadre, cuenta, importe, permiso)
select s.account_id, t.codigo, t.serie, t.documento, t.fecha, t.descuadre, t.cuenta, t.importe, 'Julio, 31/12/2026 1:02: «Sí, iguales a Cegid y marcados»'
  from (values ('1152', '2', '144', date '2025-04-30', null::integer, '55500000', 403), ('1152', '9', '3', date '2025-09-30', null, '55500000', -403),
               ('1170', '2', '1', date '2025-01-01', 2603, null, null), ('1170', '2', '244', date '2025-09-24', -199, null, null),
               ('1170', '2', '208', date '2026-07-14', -312, null, null), ('1170', '2', '210', date '2026-07-14', -538, null, null)) t(codigo, serie, documento, fecha, descuadre, cuenta, importe)
  join public.conta_alta_sociedad s on s.codigo = t.codigo and s.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
on conflict do nothing;
do $$ begin
  if exists (select 1 from public.accounts where id = 'f4e8032d-510a-4e57-914c-4b67732d8655') and (select count(*) from public.conta_alta_asiento_permitido where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655') < 6 then
    raise exception 'ALT14: la lista no tiene los seis asientos.';
  end if;
end $$;

/* ¿Tiene permiso ese asiento, con esa diferencia exacta (en céntimos)? */
create or replace function public._conta_descuadre_permitido(p_account uuid, p_codigo text, p_serie text, p_documento text, p_fecha date, p_centimos numeric) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_alta_asiento_permitido p
                  where p.account_id = p_account and p.codigo = p_codigo and p.serie = p_serie and p.documento = p_documento and p.fecha = p_fecha and p.descuadre = p_centimos)
$$;
/* Lo mismo, desde la empresa que ya tiene en Sumied. */
create or replace function public._conta_descuadre_permitido_de(p_company uuid, p_serie text, p_documento text, p_fecha date, p_centimos numeric) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(bool_or(public._conta_descuadre_permitido(s.account_id, s.codigo, p_serie, p_documento, p_fecha, p_centimos)), false) from public.conta_alta_sociedad s where s.company_id = p_company
$$;
/* La línea con importe y sin cuenta de un asiento de la lista, a su cuenta, en lo leído de ERP10. Solo si es una y por el importe permitido. Se puede pasar dos veces. */
create or replace function public._conta_alta_cuenta_permitida(p_account uuid, p_codigo text, p_asiento jsonb) returns text language sql stable security definer set search_path = public as $$
  select p.cuenta from public.conta_alta_asiento_permitido p
   where p.account_id = p_account and p.codigo = p_codigo and p.cuenta is not null
     and p.serie = p_asiento->>'serie' and p.documento = p_asiento->>'documento' and to_char(p.fecha, 'YYYYMMDD') = p_asiento->>'fecha'
     and (select count(*) = 1 and sum((l->>'debe')::numeric - (l->>'haber')::numeric) = p.importe from jsonb_array_elements(p_asiento->'lineas') l
           where btrim(coalesce(l->>'cuenta', '')) = '' and ((l->>'debe')::numeric <> 0 or (l->>'haber')::numeric <> 0))
$$;
create or replace function public._conta_alta_linea_sin_cuenta(p_item uuid) returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.conta_alta_sociedad_pagina g
     set filas = (select jsonb_agg(case when p.cuenta is null then a.v else jsonb_set(a.v, '{lineas}', (
                    select jsonb_agg(case when btrim(coalesce(l.v->>'cuenta', '')) = '' and ((l.v->>'debe')::numeric <> 0 or (l.v->>'haber')::numeric <> 0)
                                          then l.v || jsonb_build_object('cuenta', p.cuenta, 'concepto', concat_ws(' ', l.v->>'concepto', '(en ERP10, sin cuenta)')) else l.v end order by l.n)
                      from jsonb_array_elements(a.v->'lineas') with ordinality l(v, n))) end order by a.n)
                    from jsonb_array_elements(g.filas) with ordinality a(v, n)
                    cross join lateral (select public._conta_alta_cuenta_permitida(s.account_id, s.codigo, a.v) cuenta) p)
    from public.conta_alta_sociedad s
   where s.id = p_item and g.item_id = s.id and g.que = 'apuntes'
     and exists (select 1 from public.conta_alta_asiento_permitido p where p.account_id = s.account_id and p.codigo = s.codigo and p.cuenta is not null)
     and exists (select 1 from jsonb_array_elements(g.filas) a where public._conta_alta_cuenta_permitida(s.account_id, s.codigo, a) is not null);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public._conta_descuadre_permitido(uuid, text, text, text, date, numeric), public._conta_descuadre_permitido_de(uuid, text, text, date, numeric), public._conta_alta_linea_sin_cuenta(uuid), public._conta_alta_cuenta_permitida(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public._conta_descuadre_permitido(uuid, text, text, text, date, numeric), public._conta_descuadre_permitido_de(uuid, text, text, date, numeric), public._conta_alta_linea_sin_cuenta(uuid), public._conta_alta_cuenta_permitida(uuid, text, jsonb) to service_role;
-- La regla de validar corre como quien valida, y pregunta a la lista (solo contesta sí o no).
grant execute on function public._conta_descuadre_permitido_de(uuid, text, text, date, numeric) to authenticated;

do $$
declare r record; v_def text;
begin
  if to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is null then   -- staging no tiene ALT12 (20261229T1630), y estas funciones cambian lo suyo; su prueba la carga antes
    raise notice 'ALT14: esta base no tiene ALT12: las cuatro funciones se quedan como están.'; return;
  end if;
  for r in select * from (values
    -- La comprobación de lo leído: antes, su línea sin cuenta a la 555; y el que más descuadra, sin contar los de la lista.
    ('public.conta_alta_sociedad_comprobar(uuid,uuid)',
     $a$  with asiento as materialized ($a$,
     $b$  perform public._conta_alta_linea_sin_cuenta(p_item);   -- ALT14
  with asiento as materialized ($b$),
    ('public.conta_alta_sociedad_comprobar(uuid,uuid)',
     $a$'descuadre_mayor', (select coalesce(max(abs(descuadre)), 0) from asiento),$a$,
     $b$'descuadre_mayor', (select coalesce(max(abs(descuadre)), 0) from asiento
                     where descuadre = 0 or not public._conta_descuadre_permitido(v.account_id, v.codigo, serie, documento, to_date(fecha, 'YYYYMMDD'), descuadre)),   -- ALT14$b$),
    -- La carga.
    ('public.conta_traer_cargar(uuid,text,jsonb,text)',
     $a$abs(v_debe - v_haber) <= 10)) or (v_n < 2 and v_debe <> 0) then   -- ALT12: hasta 10 céntimos, tal cual$a$,
     $b$(abs(v_debe - v_haber) <= 10
          or public._conta_descuadre_permitido_de(p_company, a->>'serie', a->>'documento', (a->>'fecha')::date, v_debe - v_haber)))) or (v_n < 2 and v_debe <> 0) then   -- ALT12: hasta 10 céntimos, tal cual. ALT14: o con permiso$b$),
    -- La marca, con el permiso dentro si pasa de 0,10 €.
    ('public._conta_traer_marcar_descuadre(uuid)',
     $a$           'debe', s.debe, 'haber', s.haber, 'diferencia', s.debe - s.haber))$a$,
     $b$           'debe', s.debe, 'haber', s.haber, 'diferencia', s.debe - s.haber) || case when abs(s.debe - s.haber) > 0.10 then '{"permitido": true}'::jsonb else '{}'::jsonb end)   -- ALT14$b$),
    ('public._conta_traer_marcar_descuadre(uuid)',
     $a$ and abs(s.debe - s.haber) <= 0.10$a$,
     $b$ and (abs(s.debe - s.haber) <= 0.10 or public._conta_descuadre_permitido_de(e.company_id, e.external_series, e.external_number, e.entry_date, (s.debe - s.haber) * 100))$b$),
    -- Y la del asiento con una línea sin cuenta en ERP10.
    ('public._conta_traer_marcar_descuadre(uuid)',
     $a$     and not coalesce(e.reasons, '[]'::jsonb) @> '[{"decision": "descuadre-de-diez"}]'::jsonb$a$,
     $b$     and not coalesce(e.reasons, '[]'::jsonb) @> '[{"decision": "descuadre-de-diez"}]'::jsonb;
  update public.journal_entry e   -- ALT14
     set reasons = coalesce(e.reasons, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('decision', 'linea-sin-cuenta-de-diez',
           'porque', format('En ERP10 tiene una línea de %s € sin cuenta; aquí está en la %s', round(abs(p.importe) / 100.0, 2), p.cuenta), 'cuenta', p.cuenta))
    from public.conta_alta_sociedad s join public.conta_alta_asiento_permitido p on p.account_id = s.account_id and p.codigo = s.codigo and p.cuenta is not null
   where e.id = p_asiento and e.source_type = 'migrated' and e.status = 'borrador' and s.company_id = e.company_id
     and p.serie = e.external_series and p.documento = e.external_number and p.fecha = e.entry_date
     and not coalesce(e.reasons, '[]'::jsonb) @> '[{"decision": "linea-sin-cuenta-de-diez"}]'::jsonb$b$),
    -- La regla de validar.
    ('public.conta_motivos_para_validar(uuid)',
     $a$and abs(v_debe - v_haber) <= 0.10   -- ALT12
                                  and coalesce(v_e.reasons, '[]'::jsonb) @> '[{"decision": "descuadre-de-diez"}]'::jsonb) then$a$,
     $b$and coalesce(v_e.reasons, '[]'::jsonb) @> '[{"decision": "descuadre-de-diez"}]'::jsonb   -- ALT12
                                  and (abs(v_debe - v_haber) <= 0.10   -- ALT14: o está en la lista de permitidos, por esa diferencia exacta (la marca sola no vale)
                                       or public._conta_descuadre_permitido_de(v_e.company_id, v_e.external_series, v_e.external_number, v_e.entry_date, (v_debe - v_haber) * 100))) then$b$)) t(firma, antes, despues)
  loop
    perform public._respaldar_funcion(r.firma, '20261231T0130');
    v_def := pg_get_functiondef(r.firma::regprocedure);
    continue when position(r.despues in v_def) > 0;   -- ya puesta
    if (length(v_def) - length(replace(v_def, r.antes, ''))) <> length(r.antes) then raise exception 'ALT14: % no es como se midió.', r.firma; end if;
    execute replace(v_def, r.antes, r.despues);
  end loop;
end $$;
