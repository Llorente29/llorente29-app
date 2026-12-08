-- supabase/migrations/20261216T1130_mfc_marca_varias_subcuentas.sql
--
-- MFC · Una marca puede tener varias subcuentas de ventas y de devoluciones (decisión de Julio, 07–08/12: un nombre
-- comercial ES una marca; sus ventas cuentan dentro de ella en el informe, la analítica y el análisis).
--
-- Hoy cada marca tiene UNA subcuenta de ventas y UNA de devoluciones (conta_ventas_marca, clave empresa+marca+papel):
-- la que usa el motor de ventas para escribir lo que vende cada marca. Las ventas que llegan por otra subcuenta de la
-- misma marca (la de un nombre comercial) quedan «sin marca».
--
-- POR QUÉ UNA TABLA HERMANA Y NO CAMBIAR LA CLAVE DE conta_ventas_marca: el motor de ventas (conta_propuesta_ventas_*,
-- las de la C06b y la S01, y propuestasLibroService.ts en el front) lee conta_ventas_marca como «LA subcuenta de cada
-- marca y papel» (un mapa marca+papel → cuenta). Con varias filas por marca y papel ese mapa deja de ser una función:
-- habría que reescribir esas funciones (cambio en caliente en el camino de las ventas) y el front, y una fila de más
-- duplicaría líneas de las propuestas. Con la tabla hermana, conta_ventas_marca sigue diciendo lo mismo (la principal,
-- la del motor) y la nueva solo dice «esta otra subcuenta también es de esta marca, con este nombre comercial».
--
--   1. conta_marca_subcuenta: las subcuentas ADICIONALES de una marca (las de sus nombres comerciales), por empresa. Una
--      subcuenta es de una sola marca (única por empresa+subcuenta) y no puede ser la principal de ninguna (lo vigila
--      _conta_marca_subcuenta_valida, también en la tabla). Ventas: grupo 70 menos la 708; devoluciones: la 708.
--   2. conta_subcuenta_marca (vista, con la RLS de quien lee): TODAS las subcuentas de marca de cada empresa, la
--      principal (de conta_ventas_marca) y las adicionales, una fila por empresa+subcuenta (la principal manda).
--   3. conta_marca_de_apunte(empresa, subcuenta, marca): LA MARCA DE UN APUNTE. La que lleva; si no lleva, la de su
--      subcuenta; si tampoco, ninguna. Es la función que leen el informe (#1057), la analítica (#1061) y quien venga.
--   4. _conta_informe_apuntes (E6d), misma firma: la marca de cada apunte con esa regla. De ahí la leen
--      conta_informe_cliente (informe y «Análisis»), conta_informe_plataformas (#1057) y conta_analitica_meses (#1061).
--   5. Al validar: _journal_entry_validar (misma firma, respaldo antes) escribe, en los apuntes SIN marca del asiento que
--      se valida, la marca de su subcuenta (_conta_marca_al_validar), antes de numerarlo: el asiento sigue en borrador
--      (los apuntes aún se tocan) y la huella se calcula después, así que la cadena no se rompe. Lo ya validado no se toca: lo
--      resuelve la lectura (punto 3).
--   6. La pantalla: conta_marcas_subcuentas (leer) y conta_marca_subcuenta_poner / _quitar (Definiciones › Analítica ›
--      «Marcas y sus subcuentas de ventas»). Solo un administrador o un encargado de la cuenta.
--
-- No toca ninguna tabla de Folvy ni ningún dato: los datos (70000012/70800012 a la marca de la 70000011) van en la 1131.
-- cambia: public._conta_informe_apuntes · prueba: supabase/staging/sql/20261216_mfc_marca_varias_subcuentas_prueba.sql
-- cambia: public._journal_entry_validar · prueba: supabase/staging/sql/20261216_mfc_marca_varias_subcuentas_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261216T1130_mfc_marca_varias_subcuentas.down.sql

-- 1 · La tabla -------------------------------------------------------------------------------------------------------
create table if not exists public.conta_marca_subcuenta (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null,
  company_id         uuid not null references public.company(id) on delete cascade,
  brand_id           uuid not null,
  papel              text not null check (papel in ('ventas', 'devoluciones')),
  company_account_id uuid not null,
  nombre_comercial   text not null check (btrim(nombre_comercial) <> '' and length(nombre_comercial) <= 120),
  created_at         timestamptz not null default now(),
  created_by_name    text,
  constraint conta_marca_subcuenta_una_marca unique (company_id, company_account_id)
);
create index if not exists conta_marca_subcuenta_marca on public.conta_marca_subcuenta (company_id, brand_id);
comment on table public.conta_marca_subcuenta is
  'MFC: las subcuentas ADICIONALES de una marca (las de sus nombres comerciales), por empresa. La principal, la que usa el motor de ventas, sigue en conta_ventas_marca. Un apunte sin marca en una de estas subcuentas cuenta como de su marca (conta_marca_de_apunte).';
-- Una sola clave ajena, la de la empresa (al eliminarla, conta_empresa_eliminar, se van con ella). La cuenta, la marca y
-- la subcuenta las comprueba el disparador al escribir (misma cuenta, marca de la cuenta, subcuenta de la empresa). Sin
-- más claves ajenas a propósito: quitar una tabla cierra en exclusiva cada tabla madre, y esta la lee el informe junto
-- con ellas; con cuatro madres, la vuelta atrás chocaba en staging con quien leía el informe (deadlocks). Y con la de
-- company_account (restrict) «Eliminar empresa» no podía borrar sus subcuentas, que van antes que la empresa.
comment on column public.conta_marca_subcuenta.nombre_comercial is 'MFC: el nombre comercial con el que se vende por esta subcuenta.';

-- Qué subcuenta vale: de la empresa, abierta, del grupo 70 (devoluciones: la 708) y que no sea la principal de nadie.
create or replace function public._conta_marca_subcuenta_valida(p_company uuid, p_brand uuid, p_cuenta uuid, p_papel text)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_a public.company_account; v_acc uuid; v_m text;
begin
  select account_id into v_acc from public.company where id = p_company;
  select * into v_a from public.company_account where id = p_cuenta;
  if v_a.id is null or v_a.company_id is distinct from p_company then
    raise exception 'Esa subcuenta no es de esta empresa.' using errcode = '22023';
  end if;
  if v_a.status = 'cerrada' then
    raise exception 'La subcuenta % está cerrada.', v_a.code using errcode = '22023';
  end if;
  if p_papel = 'ventas' and not (v_a.code ~ '^70' and v_a.code !~ '^708') then
    raise exception 'La % no es de ventas: una subcuenta de ventas de una marca es del grupo 70 (no la 708).', v_a.code using errcode = '22023';
  end if;
  if p_papel = 'devoluciones' and v_a.code !~ '^708' then
    raise exception 'La % no es de devoluciones: las devoluciones de una marca van a la 708.', v_a.code using errcode = '22023';
  end if;
  if not exists (select 1 from public.brand b where b.id = p_brand and b.account_id = v_acc) then
    raise exception 'Esa marca no es de esta cuenta.' using errcode = '22023';
  end if;
  select b.name into v_m from public.conta_ventas_marca m join public.brand b on b.id = m.brand_id
   where m.company_id = p_company and m.company_account_id = p_cuenta limit 1;
  if v_m is not null then
    raise exception 'La % ya es la subcuenta principal de %: no puede ser además de otra marca.', v_a.code, v_m using errcode = '23505';
  end if;
end $$;
revoke all on function public._conta_marca_subcuenta_valida(uuid, uuid, uuid, text) from public, anon, authenticated;

create or replace function public._tg_conta_marca_subcuenta_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_marca_subcuenta_valida(new.company_id, new.brand_id, new.company_account_id, new.papel);
  return new;
end $$;
revoke all on function public._tg_conta_marca_subcuenta_valida() from public, anon, authenticated;

drop trigger if exists trg_conta_marca_subcuenta_misma_cuenta on public.conta_marca_subcuenta;
create trigger trg_conta_marca_subcuenta_misma_cuenta before insert or update on public.conta_marca_subcuenta
  for each row execute function public.conta_misma_cuenta();
drop trigger if exists trg_conta_marca_subcuenta_valida on public.conta_marca_subcuenta;
create trigger trg_conta_marca_subcuenta_valida before insert or update on public.conta_marca_subcuenta
  for each row execute function public._tg_conta_marca_subcuenta_valida();

alter table public.conta_marca_subcuenta enable row level security;
revoke all on public.conta_marca_subcuenta from public, anon, authenticated;
grant all on public.conta_marca_subcuenta to service_role;
grant select on public.conta_marca_subcuenta to authenticated;
drop policy if exists conta_marca_subcuenta_select on public.conta_marca_subcuenta;
create policy conta_marca_subcuenta_select on public.conta_marca_subcuenta for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
-- Sin políticas de escritura: se escribe con conta_marca_subcuenta_poner / _quitar.

-- 2 · Todas las subcuentas de marca de cada empresa -------------------------------------------------------------------
create or replace view public.conta_subcuenta_marca with (security_invoker = true) as
  select distinct on (x.company_id, x.company_account_id)
         x.company_id, x.account_id, x.company_account_id, x.brand_id, x.papel, x.principal, x.nombre_comercial
    from (
      select m.company_id, m.account_id, m.company_account_id, m.brand_id, m.papel, true as principal, null::text as nombre_comercial
        from public.conta_ventas_marca m
      union all
      select s.company_id, s.account_id, s.company_account_id, s.brand_id, s.papel, false, s.nombre_comercial
        from public.conta_marca_subcuenta s
    ) x
   order by x.company_id, x.company_account_id, x.principal desc;
comment on view public.conta_subcuenta_marca is
  'MFC: todas las subcuentas de marca de cada empresa: la principal (conta_ventas_marca, la del motor de ventas) y las de sus nombres comerciales (conta_marca_subcuenta). Una fila por empresa y subcuenta. Con la RLS de quien lee.';
revoke all on public.conta_subcuenta_marca from public, anon;
grant select on public.conta_subcuenta_marca to authenticated, service_role;

-- 3 · La marca de un apunte -------------------------------------------------------------------------------------------
create or replace function public.conta_marca_de_apunte(p_company uuid, p_company_account uuid, p_brand uuid)
returns uuid language sql stable security invoker set search_path = public as $$
  select coalesce(p_brand, (select s.brand_id from public.conta_subcuenta_marca s
                             where s.company_id = p_company and s.company_account_id = p_company_account))
$$;
comment on function public.conta_marca_de_apunte(uuid, uuid, uuid) is
  'MFC: LA MARCA DE UN APUNTE: la que lleva (journal_line.brand_id); si no lleva, la de su subcuenta (conta_subcuenta_marca: la principal o la de un nombre comercial); si tampoco, null. En consultas grandes, el mismo left join sobre conta_subcuenta_marca (como _conta_informe_apuntes).';
revoke all on function public.conta_marca_de_apunte(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_marca_de_apunte(uuid, uuid, uuid) to authenticated, service_role;

-- 4 · Los apuntes del informe, con la marca de cada apunte -----------------------------------------------------------
select public._respaldar_funcion('public._conta_informe_apuntes(uuid,date,date)', '20261216T1130_mfc_marca_varias_subcuentas');
create or replace function public._conta_informe_apuntes(p_company uuid, p_desde date, p_hasta date)
returns table (company_account_id uuid, code text, name text, tc text, mes date, clase text,
               location_id uuid, brand_id uuid, channel_id uuid, is_common boolean, debe numeric, haber numeric)
language sql stable security invoker set search_path = public as $$
  with e as (
    select e.id, e.entry_date, e.source_type, coalesce(e.concept, '') as concept,
           coalesce(fy.starts_on, make_date(extract(year from e.entry_date)::int, 1, 1))  as ini,
           coalesce(fy.ends_on,   make_date(extract(year from e.entry_date)::int, 12, 31)) as fin
      from public.journal_entry e
      left join public.fiscal_year fy on fy.id = e.fiscal_year_id
     where e.company_id = p_company and e.status in ('validado', 'anulado') and e.entry_date between p_desde and p_hasta
  ), c as (
    select fc.regularization_entry_id as r, fc.closing_entry_id as ci, fc.opening_entry_id as o
      from public.fiscal_year_closing fc where fc.company_id = p_company
  ), fin as (
    -- Los candidatos a regularización o cierre: de cierre, o traídos el último día de su ejercicio.
    select l.entry_id,
           bool_or(coalesce(a.template_code, a.code) like '129%') as t129,
           bool_or(coalesce(a.template_code, a.code) ~ '^[67]')   as t67
      from public.journal_line l
      join e on e.id = l.entry_id
      join public.company_account a on a.id = l.company_account_id
     where e.source_type = 'closing' or (e.source_type = 'migrated' and e.entry_date = e.fin)
     group by l.entry_id
  ), clase as (
    select e.id,
           case
             when e.id in (select o from c where o is not null) or e.source_type = 'opening' then 'apertura'
             when e.id in (select r from c where r is not null) then 'regularizacion'
             when e.id in (select ci from c where ci is not null) then 'cierre'
             when f.entry_id is not null and f.t67 and (f.t129 or e.source_type = 'closing') then 'regularizacion'
             when f.entry_id is not null and not f.t67 and (f.t129 or e.source_type = 'closing' or e.concept ~* 'cierre') then 'cierre'
             when e.source_type = 'migrated' and e.entry_date = e.ini and e.concept ~* '^\s*apertura' then 'apertura'
             else 'normal'
           end as clase
      from e left join fin f on f.entry_id = e.id
  ), sm as (
    -- MFC · La marca de la subcuenta, para el apunte que no lleva marca (la misma regla que conta_marca_de_apunte).
    select s.company_account_id, s.brand_id from public.conta_subcuenta_marca s where s.company_id = p_company
  )
  select l.company_account_id, a.code, a.name, coalesce(a.template_code, a.code) as tc,
         date_trunc('month', e.entry_date)::date as mes, k.clase,
         l.location_id, coalesce(l.brand_id, sm.brand_id) as brand_id, l.channel_id, coalesce(l.is_common, false) as is_common,
         sum(l.debit) as debe, sum(l.credit) as haber
    from public.journal_line l
    join e on e.id = l.entry_id
    join clase k on k.id = e.id
    join public.company_account a on a.id = l.company_account_id
    left join sm on sm.company_account_id = l.company_account_id
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
$$;
comment on function public._conta_informe_apuntes(uuid, date, date) is
  'E6d. Lo validado (y lo anulado, que su contraasiento compensa) de una empresa entre dos fechas, sumado por cuenta, mes, local, marca, canal y común, con la clase del asiento: apertura, regularización, cierre o normal (también la regularización y el cierre traídos de ERP10). MFC: la marca es la del apunte o, si no lleva, la de su subcuenta (conta_marca_de_apunte). Con la RLS de quien lee.';

-- 5 · Al validar: el apunte sin marca toma la de su subcuenta -------------------------------------------------------
-- En _journal_entry_validar (por donde pasa toda validación, salvo lo traído de Diez), justo antes de numerar: el asiento
-- aún está en borrador (los apuntes se tocan) y la huella se calcula después, con la marca ya puesta. Sin disparador en
-- journal_entry: ponerlo y quitarlo cierra la tabla y, con el informe leyéndola a la vez, chocó en staging (deadlocks,
-- runs 48067349139 y 48069456178). Reemplazar la función no cierra ninguna tabla.
create or replace function public._conta_marca_al_validar(p_entry uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.journal_line l
     set brand_id = s.brand_id
    from public.conta_subcuenta_marca s
    join public.company_account a on a.id = s.company_account_id and a.status is distinct from 'cerrada'
   where l.entry_id = p_entry and l.brand_id is null
     and s.company_id = l.company_id and s.company_account_id = l.company_account_id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function public._conta_marca_al_validar(uuid) is
  'MFC: al validar un asiento (desde _journal_entry_validar, antes de numerarlo y de su huella), sus apuntes sin marca en una subcuenta de marca (conta_subcuenta_marca) toman esa marca. Devuelve cuántos.';
revoke all on function public._conta_marca_al_validar(uuid) from public, anon, authenticated;

select public._respaldar_funcion('public._journal_entry_validar(uuid,text)', '20261216T1130_mfc_marca_varias_subcuentas');
CREATE OR REPLACE FUNCTION public._journal_entry_validar(p_entry uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_e public.journal_entry;
  v_numero int; v_seq bigint; v_prev text; v_hash text; v_mal text;
begin
  select * into v_e from public.journal_entry where id = p_entry for update;
  if v_e.id is null then raise exception 'Ese asiento no existe.' using errcode = 'P0002'; end if;
  if v_e.status not in ('propuesto', 'borrador') then
    raise exception 'El asiento ya está %.', v_e.status using errcode = '23514';
  end if;

  -- Reglas 1, 4 y 5 y el envío por aclarar: el primer motivo, con su texto.
  -- La regla vive en conta_motivos_para_validar (M01, 16/10).
  select m.motivo into v_mal from public.conta_motivos_para_validar(p_entry) m order by m.orden limit 1;
  if v_mal is not null then raise exception '%', v_mal using errcode = '23514'; end if;

  -- MFC (20261216T1130): el apunte sin marca en una subcuenta de marca toma esa marca, antes de la huella.
  perform public._conta_marca_al_validar(p_entry);

  -- Regla 2: número siguiente de su serie en el ejercicio, sin huecos. Huella encadenada.
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e.company_id, 0));
  select coalesce(max(number), 0) + 1 into v_numero from public.journal_entry
   where company_id = v_e.company_id and fiscal_year_id = v_e.fiscal_year_id and series = v_e.series and number is not null;
  select chain_seq, hash into v_seq, v_prev from public.journal_entry
   where company_id = v_e.company_id and chain_seq is not null order by chain_seq desc limit 1;
  v_seq := coalesce(v_seq, 0) + 1;

  update public.journal_entry set number = v_numero, status = 'validado', validated_at = now(), validated_by = auth.uid(),
         validated_by_name = coalesce(p_quien_nombre, public.conta_nombre_actor()), chain_seq = v_seq, prev_hash = v_prev,
         hash = 'pendiente'
   where id = p_entry;
  v_hash := public.journal_huella(v_prev, public.journal_entry_canonico(p_entry));
  -- La huella se escribe en la misma transacción: el disparador deja pasar este
  -- cambio porque el asiento acaba de validarse (journal_entry_inalterable, 0100).
  perform set_config('folvy.journal_huella', p_entry::text, true);
  update public.journal_entry set hash = v_hash where id = p_entry;
  perform set_config('folvy.journal_huella', '', true);
  return jsonb_build_object('id', p_entry, 'serie', v_e.series, 'numero', v_numero, 'huella', v_hash);
end $function$;

-- 6 · La pantalla -----------------------------------------------------------------------------------------------------
create or replace function public.conta_marcas_subcuentas(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_ini date; v_marcas jsonb; v_libres jsonb;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_ini := date_trunc('year', current_date)::date;
  with s as (
    select x.* from public.conta_subcuenta_marca x where x.company_id = p_company
  ), uso as (
    -- Lo que pasa por cada subcuenta en el año (validado): cuántos apuntes y cuánto vende (haber − debe).
    select l.company_account_id, count(*) as apuntes, round(sum(l.credit - l.debit), 2) as importe
      from public.journal_line l join public.journal_entry e on e.id = l.entry_id
     where l.company_id = p_company and e.status = 'validado' and e.entry_date >= v_ini
       and l.company_account_id in (select company_account_id from s)
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nombre', b.name, 'activa', b.is_active and b.archived_at is null,
           'subcuentas', (select jsonb_agg(jsonb_build_object('cuenta_id', a.id, 'cuenta', a.code, 'nombre', a.name, 'papel', s.papel,
                                    'principal', s.principal, 'nombre_comercial', s.nombre_comercial,
                                    'apuntes', coalesce(u.apuntes, 0), 'importe', coalesce(u.importe, 0))
                                  order by s.principal desc, s.papel desc, a.code)
                           from s join public.company_account a on a.id = s.company_account_id
                           left join uso u on u.company_account_id = s.company_account_id
                          where s.brand_id = b.id))
         order by b.name), '[]'::jsonb)
    into v_marcas
    from public.brand b
   where b.account_id = v_acc and exists (select 1 from s where s.brand_id = b.id);
  select coalesce(jsonb_agg(jsonb_build_object('cuenta_id', a.id, 'cuenta', a.code, 'nombre', a.name,
           'papel', case when a.code ~ '^708' then 'devoluciones' else 'ventas' end) order by a.code), '[]'::jsonb)
    into v_libres
    from public.company_account a
   where a.company_id = p_company and a.kind <> 'template' and a.status is distinct from 'cerrada' and a.code ~ '^70'
     and not exists (select 1 from public.conta_subcuenta_marca s where s.company_id = p_company and s.company_account_id = a.id)
     -- Las de promociones de un canal no son de ninguna marca.
     and not exists (select 1 from public.conta_ventas_canal_cuenta v where v.company_id = p_company and v.company_account_id = a.id);
  return jsonb_build_object('desde', v_ini, 'marcas', v_marcas, 'libres', v_libres,
           'puede', coalesce(auth.role(), '') = 'service_role' or public.current_user_is_admin_or_manager_of(v_acc));
end $$;
comment on function public.conta_marcas_subcuentas(uuid) is
  'MFC · Las marcas de una empresa con sus subcuentas de ventas y devoluciones (la principal y las de sus nombres comerciales), lo que ha pasado por cada una en el año, las subcuentas del grupo 70 que aún no son de ninguna marca (libres) y si quien lee puede cambiarlas.';
revoke all on function public.conta_marcas_subcuentas(uuid) from public, anon;
grant execute on function public.conta_marcas_subcuentas(uuid) to authenticated, service_role;

create or replace function public.conta_marca_subcuenta_poner(p_company uuid, p_brand uuid, p_cuenta uuid, p_nombre_comercial text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_a public.company_account; v_papel text; v_quien text; v_marca text; v_n int;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia las subcuentas de una marca.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_nombre_comercial), '') = '' then
    raise exception 'Falta el nombre comercial (con el que se vende por esa subcuenta).' using errcode = '22023';
  end if;
  select * into v_a from public.company_account where id = p_cuenta and company_id = p_company;
  if v_a.id is null then raise exception 'Esa subcuenta no es de esta empresa.' using errcode = '22023'; end if;
  v_papel := case when v_a.code ~ '^708' then 'devoluciones' else 'ventas' end;
  select b.name into v_marca from public.conta_marca_subcuenta s join public.brand b on b.id = s.brand_id
   where s.company_id = p_company and s.company_account_id = p_cuenta and s.brand_id <> p_brand;
  if v_marca is not null then
    raise exception 'La % ya es de %: quítala de allí antes.', v_a.code, v_marca using errcode = '23505';
  end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  delete from public.conta_marca_subcuenta where company_id = p_company and company_account_id = p_cuenta;
  insert into public.conta_marca_subcuenta (account_id, company_id, brand_id, papel, company_account_id, nombre_comercial, created_by_name)
  values (v_acc, p_company, p_brand, v_papel, p_cuenta, btrim(p_nombre_comercial), v_quien);
  select b.name into v_marca from public.brand b where b.id = p_brand;
  select count(*) into v_n from public.journal_line l join public.journal_entry e on e.id = l.entry_id
   where l.company_id = p_company and l.company_account_id = p_cuenta and l.brand_id is null and e.status = 'validado';
  return jsonb_build_object('papel', v_papel,
    'texto', format('Guardado: la %s · %s (%s) cuenta ahora como %s de %s.', v_a.code, v_a.name, btrim(p_nombre_comercial),
                    case v_papel when 'ventas' then 'ventas' else 'devoluciones' end, v_marca)
             || case when v_n > 0 then format(' Sus %s apuntes ya validados sin marca salen en %s en el informe y la analítica.', v_n, v_marca) else '' end);
end $$;
comment on function public.conta_marca_subcuenta_poner(uuid, uuid, uuid, text, text) is
  'MFC · Añade a una marca una subcuenta de ventas (grupo 70) o de devoluciones (708) con su nombre comercial. Solo administrador o encargado.';
revoke all on function public.conta_marca_subcuenta_poner(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.conta_marca_subcuenta_poner(uuid, uuid, uuid, text, text) to authenticated;

create or replace function public.conta_marca_subcuenta_quitar(p_company uuid, p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_r record;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia las subcuentas de una marca.' using errcode = '42501';
  end if;
  if exists (select 1 from public.conta_ventas_marca where company_id = p_company and company_account_id = p_cuenta) then
    raise exception 'Es la subcuenta principal de la marca (la que usa el motor de ventas): no se quita aquí.' using errcode = '22023';
  end if;
  delete from public.conta_marca_subcuenta s using public.company_account a, public.brand b
   where s.company_id = p_company and s.company_account_id = p_cuenta and a.id = s.company_account_id and b.id = s.brand_id
  returning a.code, a.name, b.name as marca, s.nombre_comercial into v_r;
  if v_r.code is null then raise exception 'Esa subcuenta no era de ninguna marca.' using errcode = 'P0002'; end if;
  return jsonb_build_object('texto', format('Quitada: la %s (%s) ya no es de %s. Lo que ya se validó con la marca puesta, la conserva; lo que no la lleva vuelve a «Sin marca».',
                                            v_r.code, v_r.nombre_comercial, v_r.marca));
end $$;
comment on function public.conta_marca_subcuenta_quitar(uuid, uuid) is
  'MFC · Quita una subcuenta adicional de su marca (la principal no). Solo administrador o encargado.';
revoke all on function public.conta_marca_subcuenta_quitar(uuid, uuid) from public, anon;
grant execute on function public.conta_marca_subcuenta_quitar(uuid, uuid) to authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'conta_lectura') then
    raise notice 'MFC 1130: no existe el rol conta_lectura (normal en staging): no se da ningún permiso.';
    return;
  end if;
  grant select on table public.conta_marca_subcuenta, public.conta_subcuenta_marca to conta_lectura;
  grant execute on function public.conta_marca_de_apunte(uuid, uuid, uuid) to conta_lectura;
end $$;
