-- cambia: public.conta_diez_subcuentas(uuid,uuid,jsonb) · prueba: supabase/staging/sql/20261221_hqfmuo_subcuentas_bajo_cuenta_con_hijas_prueba.sql
-- cambia: public.company_account_madre() · prueba: supabase/staging/sql/20261221_hqfmuo_subcuentas_bajo_cuenta_con_hijas_prueba.sql
--
-- supabase/migrations/20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas.sql
--
-- IMPORTAR EMPRESA (Julio, 21/12) · ERP10 usa subcuentas que cuelgan de una cuenta del PGC que tiene hijas oficiales pero no
-- la de ERP10 (55200001–4 bajo la 552, que solo tiene 5523/5524/5525; 28100000 bajo la 281, que solo tiene 2811–2819).
-- conta_diez_subcuentas solo las dejaba colgar de una HOJA del plan y las rechazaba («no cuelga de ninguna cuenta del plan»):
-- los asientos que las usan no entraban (88 de 8.286 en una sociedad real importada el 21/12).
--
-- CAMBIA EN CALIENTE conta_diez_subcuentas (la de producción, md5 de pg_get_functiondef
-- 02f7bb740f13eeae082f99622fb6ed75 medido el 21/12, con respaldo): SOLO cambia el caso en que antes rechazaba por no haber
-- hoja. Ahora, si no hay hoja, cuelga del antecesor más largo del plan (de 3 dígitos o más) aunque tenga hijas, como cuenta
-- PROPIA («own», fuente «migrated»), con el nombre de ERP10 (o el de ese antecesor, pendiente de nombre). Una con hoja, y las
-- que ya estaban, salen igual que antes, byte a byte. Nunca se activa «de serie» una que cuelga de un antecesor con hijas.
-- Sin antecesor de 3 dígitos o más, se sigue rechazando como antes. Nada en el camino del pedido.
--
-- Y CAMBIA EN CALIENTE company_account_madre (disparador de company_account; md5 de pg_get_functiondef
-- faf6426ae940688ba3df2f8a7bcfda5b medido el 21/12, con respaldo): la guarda C02c solo dejaba colgar de una cuenta con hijas la
-- GENÉRICA traída (55200000, 28100000). Julio (regla 1: Sumied es espejo de ERP10, sin asientos fuera): ahora también cuelga
-- cualquier subcuenta TRAÍDA (source = 'migrated') de la cuenta con hijas que sea su madre más larga (55200001–4 bajo la 552).
-- Se mantienen TODAS las demás comprobaciones: una manual o de IA bajo una cuenta con hijas sigue prohibida; si una hoja es
-- prefijo del código, es de ella; el choque con una hoja rellenada; y la madre ha de ser la cuenta con hijas más larga.
-- Solo desaparece la última («no es la genérica…, no se sabe dónde va»).
--
-- Vuelta atrás: supabase/vuelta-atras/20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas.down.sql

select public._respaldar_funcion('public.conta_diez_subcuentas(uuid,uuid,jsonb)', '20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas');
select public._respaldar_funcion('public.company_account_madre()', '20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas');

create or replace function public.company_account_madre()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_sin text; v_relleno text; v_choque text; v_hoja text; v_mas_larga text;
begin
  if exists (select 1 from public.pgc_account p where p.plan = new.plan and p.code = new.template_code and p.is_leaf and p.valid_to is null) then
    return new;
  end if;
  if new.source <> 'migrated' then
    raise exception '% cuelga de la %, que tiene hijas en el plan de %: solo una cuenta traída de otro programa puede.', new.code, new.template_code, new.plan using errcode = '23514';
  end if;
  if not exists (select 1 from public.pgc_account p where p.plan = new.plan and p.code = new.template_code and not p.is_leaf and p.valid_to is null) then
    raise exception '% dice colgar de la %, que no es una cuenta del plan de %.', new.code, new.template_code, new.plan using errcode = '23514';
  end if;
  -- Choque: una hoja hija de la madre que, rellenada, da el mismo número.
  select p.code into v_choque from public.pgc_account p
   where p.plan = new.plan and p.is_leaf and p.valid_to is null and p.code like new.template_code || '%' and rpad(p.code, length(new.code), '0') = new.code
   limit 1;
  if v_choque is not null then
    raise exception '% sería la genérica de la %, pero la % rellenada da el mismo número: no se sabe cuál es cuál.', new.code, new.template_code, v_choque using errcode = '23505';
  end if;
  select p.code into v_hoja from public.pgc_account p
   where p.plan = new.plan and p.is_leaf and p.valid_to is null and new.code like p.code || '%' limit 1;
  if v_hoja is not null then
    raise exception '% empieza por la %, que es hoja: cuelga de ella, no de la %.', new.code, v_hoja, new.template_code using errcode = '23514';
  end if;
  select p.code into v_mas_larga from public.pgc_account p
   where p.plan = new.plan and not p.is_leaf and p.valid_to is null and length(p.code) > length(new.template_code) and new.code like p.code || '%'
   order by length(p.code) desc limit 1;
  if v_mas_larga is not null then
    raise exception 'La madre de % es la %, no la %.', new.code, v_mas_larga, new.template_code using errcode = '23514';
  end if;
  -- 21/12 · Antes, aquí paraba toda traída que no fuera la genérica (relleno de ceros) de su madre. Ya no para las madres de 3
  -- dígitos o más (ERP10 usa 55200001–4 bajo la 552). Con una madre de 1 o 2 dígitos, la regla de antes, tal cual.
  if length(new.template_code) < 3 then
    v_sin := rtrim(new.code, '0');
    v_relleno := case when length(v_sin) <= length(new.template_code) then new.template_code else v_sin end;
    if v_relleno <> new.template_code and length(v_relleno) > 3 then
      raise exception '% no es la genérica de la % (ni de una cuenta de 3 dígitos que empiece por ella): no se sabe dónde va.', new.code, new.template_code using errcode = '23514';
    end if;
  end if;
  return new;
end $function$;

create or replace function public.conta_diez_subcuentas(p_company uuid, p_run uuid, p_cuentas jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cuenta uuid; v_plan text; v_d int; x jsonb; v_code text; v_hoja text; v_nombre text; v_es_hoja boolean;
  n_nuevas int := 0; n_estaban int := 0; rechazos jsonb := '[]'::jsonb; sin_nombre jsonb := '[]'::jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no existe.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.import_run r where r.id = p_run and r.company_id = p_company and r.status = 'en_curso') then
    raise exception 'Esa lectura no es de esta empresa o ya terminó.' using errcode = '23514';
  end if;
  select case p.chart_kind when 'normal' then 'general' else 'pymes' end, p.account_digits into v_plan, v_d
    from public.company_tax_profile p where p.company_id = p_company;
  if v_plan is null then raise exception 'La empresa no tiene plan contable elegido.' using errcode = '23514'; end if;
  if jsonb_typeof(p_cuentas) <> 'array' then raise exception 'Falta la lista de subcuentas.' using errcode = '22023'; end if;

  for x in select * from jsonb_array_elements(p_cuentas) loop
    v_code := trim(x ->> 'code'); v_nombre := nullif(trim(x ->> 'nombre'), '');
    if exists (select 1 from public.company_account where company_id = p_company and code = v_code) then
      n_estaban := n_estaban + 1; continue;
    end if;
    if v_code !~ ('^[0-9]{' || v_d || '}$') then
      rechazos := rechazos || jsonb_build_object('code', v_code, 'motivo', format('no tiene %s dígitos', v_d)); continue;
    end if;
    -- La hoja: la cuenta sin hijas del plan más larga que empieza el código.
    select a.code into v_hoja from public.pgc_account a
     where a.plan = v_plan and a.is_leaf and a.valid_to is null and v_code like a.code || '%'
     order by length(a.code) desc limit 1;
    v_es_hoja := v_hoja is not null;
    if v_hoja is null then
      -- 21/12 · Sin hoja (ERP10 usa 5520000x bajo la 552, 28100000 bajo la 281): el antecesor más largo del plan, de 3 dígitos
      -- o más, aunque tenga hijas. Cuenta propia; nunca «de serie».
      select a.code into v_hoja from public.pgc_account a
       where a.plan = v_plan and not a.is_leaf and a.valid_to is null and length(a.code) >= 3 and v_code like a.code || '%'
       order by length(a.code) desc limit 1;
    end if;
    if v_hoja is null then
      rechazos := rechazos || jsonb_build_object('code', v_code, 'motivo', 'no cuelga de ninguna cuenta del plan'); continue;
    end if;
    if v_es_hoja and v_code = rpad(v_hoja, v_d, '0') then
      -- Es la de serie de su hoja y no está activada: se activa como de serie.
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name, name_source, import_id, import_run_id)
      select v_cuenta, p_company, v_plan, v_code, a.code, a.name, a.plain_name, 'template', 'serie', 'Diez (traída)', v_nombre, null, p_run
        from public.pgc_account a where a.plan = v_plan and a.code = v_hoja and a.valid_to is null;
    elsif v_nombre is null then
      -- C06: Diez no le da nombre. No se inventa: lleva el de su cuenta del
      -- plan oficial y queda pendiente de que alguien le ponga el suyo.
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name, name_source, import_id, name_pending, import_run_id)
      select v_cuenta, p_company, v_plan, v_code, v_hoja, a.name, 'own', 'migrated', 'Diez (traída)', null, null, true, p_run
        from public.pgc_account a where a.plan = v_plan and a.code = v_hoja and a.valid_to is null;
      sin_nombre := sin_nombre || to_jsonb(v_code);
    else
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name, name_source, import_id, import_run_id)
      values (v_cuenta, p_company, v_plan, v_code, v_hoja, v_nombre, 'own', 'migrated', 'Diez (traída)', v_nombre, null, p_run);
    end if;
    n_nuevas := n_nuevas + 1;
  end loop;
  return jsonb_build_object('nuevas', n_nuevas, 'estaban', n_estaban, 'rechazadas', rechazos, 'sinNombre', sin_nombre);
end $function$;

comment on function public.conta_diez_subcuentas(uuid, uuid, jsonb) is
  'C04b: da de alta las subcuentas que usa Diez y el plan no tiene, colgando de su hoja del PGC; sin hoja (21/12), del antecesor más largo de 3 dígitos o más, como propia. Las que ya están no se tocan.';
