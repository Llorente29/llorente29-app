-- supabase/migrations/20261202T2310_x38_salido_por_empresa_erp10.sql
--
-- X38 (02/12) · LO QUE SALE A ERP10 QUEDA ATADO A LA EMPRESA DE ERP10 A LA QUE SALIÓ. Para que la primera escritura de
-- verdad pueda ir a una COPIA de la empresa (el mismo NIF, otro código de empresa de ERP10) y, al poner después el código
-- de la buena en Ajustes, lo de la prueba NO cuente como salido en la buena.
--
--   1. conta_erp10_envio.codigo_erp10 y conta_erp10_salida_lote.codigo_erp10 (columnas que admiten nulos): el código de
--      empresa de ERP10 al que salió. Las rellena solas, al apuntar, _conta_erp10_codigo_al_salir (antes de insertar,
--      con el de conta_erp10_salida_empresa si no viene puesto). Nulo = de antes del X38 (en producción no hay ninguno: las
--      dos tablas estaban vacías el 02/12).
--   2. conta_erp10_salido_en_otra: lo que salió a un código que ya no es el de la empresa, apartado tal cual (la fila
--      entera en jsonb), con cuándo y quién lo apartó. Solo se lee.
--   3. conta_erp10_salida_poner (MISMA firma, con su respaldo): antes no dejaba cambiar el código si ya había salido algo.
--      Ahora sí, y al cambiarlo aparta todo lo que salió al código de antes, en una sola transacción:
--        · sus envíos por la conexión (conta_erp10_envio): a conta_erp10_salido_en_otra y fuera de la tabla;
--        · sus partidas vivas (las de sus lotes): a conta_erp10_salido_en_otra y «retirada» (vuelven a lo que sale);
--        · sus subcuentas ya salidas: a conta_erp10_salido_en_otra y fuera (en la empresa nueva pueden no estar: se
--          vuelven a mirar y, si faltan, se dan de alta).
--      Así la empresa nueva empieza de cero: lo de la copia no cuenta como salido, la primera de cada clase vuelve a salir
--      sola, y la salida sola (conta_erp10_cola) no saca nada hasta que esa primera se compruebe en el paso 3.
--      Si hay un envío a ERP10 en marcha (menos de 3 minutos), no cambia y lo dice.
--   4. conta_erp10_salida_empresa.es_pruebas (columna que admite nulos) y conta_erp10_salida_pruebas (función nueva): la
--      salida se marca «a la empresa de pruebas» de ERP10 (otra empresa del despacho, con otro NIF y sin el plan de la
--      sociedad). Marcada, la conexión no para porque el NIF de la empresa de ERP10 no sea el de la sociedad: lo dice. Lo que
--      sale va atado a su código como todo (punto 1), así que no cuenta para la buena.
--
-- cambia: public.conta_erp10_salida_poner(uuid,boolean,text,integer,date,text) · prueba: supabase/staging/sql/20261202_x38_salido_por_empresa_erp10_prueba.sql
-- cambia: public.conta_erp10_envio · prueba: supabase/staging/sql/20261202_x38_salido_por_empresa_erp10_prueba.sql
-- cambia: public.conta_erp10_salida_lote · prueba: supabase/staging/sql/20261202_x38_salido_por_empresa_erp10_prueba.sql
--
-- Nada en el camino del pedido. No escribe en ninguna fila al aplicarse. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261202T2310_x38_salido_por_empresa_erp10.down.sql

-- 1 · El código al que salió ------------------------------------------------------------------
alter table public.conta_erp10_envio add column if not exists codigo_erp10 text;
alter table public.conta_erp10_salida_lote add column if not exists codigo_erp10 text;
comment on column public.conta_erp10_envio.codigo_erp10 is
  'X38 · El código de empresa de ERP10 al que salió (el de conta_erp10_salida_empresa al cogerlo). Nulo: de antes del X38.';
comment on column public.conta_erp10_salida_lote.codigo_erp10 is
  'X38 · El código de empresa de ERP10 al que salió el lote (el de conta_erp10_salida_empresa al apuntarlo). Nulo: de antes del X38.';

create or replace function public._conta_erp10_codigo_al_salir()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.codigo_erp10 is null then
    select z.codigo_erp10 into new.codigo_erp10
      from public.conta_erp10_salida_empresa z
     where z.company_id = new.company_id and z.account_id = new.account_id;
  end if;
  return new;
end $$;
revoke all on function public._conta_erp10_codigo_al_salir() from public, anon, authenticated;
comment on function public._conta_erp10_codigo_al_salir() is
  'X38 · Al apuntar un envío o un lote de la salida a ERP10, el código de empresa de ERP10 al que sale (si no viene puesto).';

create or replace trigger conta_erp10_envio_codigo before insert on public.conta_erp10_envio
  for each row execute function public._conta_erp10_codigo_al_salir();
create or replace trigger conta_erp10_salida_lote_codigo before insert on public.conta_erp10_salida_lote
  for each row execute function public._conta_erp10_codigo_al_salir();

-- 2 · Lo que salió a otra empresa de ERP10 ---------------------------------------------------
create table if not exists public.conta_erp10_salido_en_otra (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  codigo_erp10 text not null,
  que text not null check (que in ('envio', 'partida', 'subcuenta')),
  entry_id uuid,
  fila jsonb not null,
  apartado_en timestamptz not null default now(),
  apartado_por uuid,
  apartado_por_nombre text
);
create index if not exists conta_erp10_salido_en_otra_empresa_idx on public.conta_erp10_salido_en_otra (company_id, codigo_erp10);
comment on table public.conta_erp10_salido_en_otra is
  'X38 · Lo que salió a ERP10 con un código de empresa que ya no es el de la sociedad (una copia de pruebas, o el de antes): la fila tal cual estaba, apartada al cambiar el código en Ajustes. No cuenta como salido.';
alter table public.conta_erp10_salido_en_otra enable row level security;
drop policy if exists conta_erp10_salido_en_otra_leer on public.conta_erp10_salido_en_otra;
create policy conta_erp10_salido_en_otra_leer on public.conta_erp10_salido_en_otra
  for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_salido_en_otra from public, anon, authenticated;
grant select on table public.conta_erp10_salido_en_otra to authenticated;

-- 3 · Cambiar el código aparta lo de antes -------------------------------------------------------
select public._respaldar_funcion('public.conta_erp10_salida_poner(uuid,boolean,text,integer,date,text)', '20261202T2310_x38_salido_por_empresa_erp10');

create or replace function public.conta_erp10_salida_poner(p_company uuid, p_encender boolean, p_codigo text default null, p_largo integer default null,
  p_desde date default null, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_z public.conta_erp10_salida_empresa;
  v_quien text;
  v_codigo text;
  v_largo integer;
  v_desde date;
  v_lotes integer;
  v_antes text;
  v_envios integer := 0;
  v_partidas integer := 0;
  v_subcuentas integer := 0;
  v_aparte text := '';
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga la salida a ERP10.' using errcode = '42501';
  end if;
  if p_encender is null then raise exception 'Hay que decir si se enciende o se apaga.' using errcode = '22023'; end if;

  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id for update;
  v_codigo := coalesce(nullif(btrim(p_codigo), ''), v_z.codigo_erp10);
  v_largo := coalesce(p_largo, v_z.largo_subcuenta);
  v_desde := coalesce(p_desde, v_z.desde, public.conta_dia_de_inicio(v_c.id), date_trunc('month', current_date)::date);

  if p_encender then
    if exists (select 1 from public.conta_diez_envio_empresa d where d.company_id = v_c.id and d.enviar) then
      raise exception 'Esta empresa ya envía a Diez. Apaga ese envío antes de encender la salida a ERP10.' using errcode = '23514';
    end if;
    if v_codigo is null then
      raise exception 'Falta el código de la empresa en ERP10.' using errcode = '22023';
    end if;
    if v_codigo !~ '^[A-Za-z0-9]{1,10}$' then
      raise exception 'El código de la empresa en ERP10 son letras y números, como mucho 10 («%» no vale).', v_codigo using errcode = '22023';
    end if;
    if v_largo is null then
      raise exception 'Falta cuántas cifras tiene la subcuenta en ERP10.' using errcode = '22023';
    end if;
    if v_largo not between 6 and 12 then
      raise exception 'La subcuenta de ERP10 tiene entre 6 y 12 cifras (has puesto %).', v_largo using errcode = '22023';
    end if;
  end if;

  -- Lo que ya salió se hizo con ese largo: no se cambia.
  select count(*) into v_lotes from public.conta_erp10_salida_lote l where l.company_id = v_c.id;
  if v_lotes > 0 and v_z.company_id is not null and v_largo is distinct from v_z.largo_subcuenta::integer then
    raise exception 'Ya han salido cuentas con % cifras: el largo de la subcuenta no se puede cambiar.', v_z.largo_subcuenta using errcode = '23514';
  end if;

  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');

  -- X38 · Otro código de empresa: lo que salió al de antes se aparta y deja de contar como salido.
  v_antes := v_z.codigo_erp10;
  if v_z.company_id is not null and v_antes is not null and v_codigo is distinct from v_antes then
    if exists (select 1 from public.conta_erp10_envio e where e.company_id = v_c.id and e.account_id = v_c.account_id
                 and e.estado = 'enviando' and e.cambiado_en > now() - interval '3 minutes') then
      raise exception 'Ahora mismo se está metiendo algo en ERP10. Espera un par de minutos y vuelve a cambiar el código.' using errcode = '55006';
    end if;
    -- Los lotes de antes del X38 (sin código) salieron al de antes.
    update public.conta_erp10_salida_lote set codigo_erp10 = v_antes
     where company_id = v_c.id and account_id = v_c.account_id and codigo_erp10 is null;

    with fuera as (
      delete from public.conta_erp10_envio e
       where e.company_id = v_c.id and e.account_id = v_c.account_id and coalesce(e.codigo_erp10, v_antes) = v_antes
      returning e.*
    ), apartado as (
      insert into public.conta_erp10_salido_en_otra (account_id, company_id, codigo_erp10, que, entry_id, fila, apartado_por, apartado_por_nombre)
      select v_c.account_id, v_c.id, v_antes, 'envio', f.entry_id, to_jsonb(f), auth.uid(), v_quien from fuera f
      returning 1
    ) select count(*) into v_envios from apartado;

    with retiradas as (
      update public.conta_erp10_salida_partida p set estado = 'retirada'
        from public.conta_erp10_salida_lote l
       where l.id = p.lote_id and l.company_id = v_c.id and l.codigo_erp10 = v_antes
         and p.company_id = v_c.id and p.account_id = v_c.account_id and p.estado = 'salida'
      returning p.*
    ), apartado as (
      insert into public.conta_erp10_salido_en_otra (account_id, company_id, codigo_erp10, que, entry_id, fila, apartado_por, apartado_por_nombre)
      select v_c.account_id, v_c.id, v_antes, 'partida', r.entry_id, to_jsonb(r) || jsonb_build_object('estado', 'salida'), auth.uid(), v_quien from retiradas r
      returning 1
    ) select count(*) into v_partidas from apartado;

    with fuera as (
      delete from public.conta_erp10_subcuenta_salida s
       using public.conta_erp10_salida_lote l
       where l.id = s.lote_id and l.company_id = v_c.id and l.codigo_erp10 = v_antes
         and s.company_id = v_c.id and s.account_id = v_c.account_id
      returning s.*
    ), apartado as (
      insert into public.conta_erp10_salido_en_otra (account_id, company_id, codigo_erp10, que, entry_id, fila, apartado_por, apartado_por_nombre)
      select v_c.account_id, v_c.id, v_antes, 'subcuenta', null, to_jsonb(f), auth.uid(), v_quien from fuera f
      returning 1
    ) select count(*) into v_subcuentas from apartado;

    if v_envios + v_partidas + v_subcuentas > 0 then
      v_aparte := format(' Lo que había salido a la empresa %s de ERP10 ya no cuenta como salido: vuelve a lo que sale, y la primera de cada clase vuelve a salir sola.', v_antes);
    end if;
  end if;

  if v_z.company_id is null then
    if not p_encender then
      return jsonb_build_object('encendida', false, 'codigo', null, 'largo', null, 'desde', null,
        'texto', 'Apagada: no sale nada a ERP10.');
    end if;
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por, cambiado_por_nombre)
    values (v_c.id, v_c.account_id, true, v_codigo, v_largo, v_desde, auth.uid(), v_quien)
    returning * into v_z;
  elsif v_z.encendida is distinct from p_encender or v_z.codigo_erp10 is distinct from v_codigo
     or v_z.largo_subcuenta is distinct from v_largo::smallint or v_z.desde is distinct from v_desde then
    update public.conta_erp10_salida_empresa
       set encendida = p_encender, codigo_erp10 = v_codigo, largo_subcuenta = v_largo, desde = v_desde,
           cambiado_por = auth.uid(), cambiado_por_nombre = v_quien, cambiado_en = now()
     where company_id = v_c.id
    returning * into v_z;
  end if;

  return jsonb_build_object('encendida', v_z.encendida, 'codigo', v_z.codigo_erp10, 'largo', v_z.largo_subcuenta, 'desde', v_z.desde,
    'apartado', jsonb_build_object('codigo', case when v_envios + v_partidas + v_subcuentas > 0 then v_antes end,
                                   'envios', v_envios, 'partidas', v_partidas, 'subcuentas', v_subcuentas),
    'texto', case when v_z.encendida
      then format('Encendida: sale a ERP10 lo validado desde el %s, con el código de empresa %s y subcuentas de %s cifras.',
                  to_char(v_z.desde, 'DD/MM/YYYY'), v_z.codigo_erp10, v_z.largo_subcuenta)
      else 'Apagada: no sale nada a ERP10. Lo que ya salió queda apuntado.' end || v_aparte);
end $$;

revoke all on function public.conta_erp10_salida_poner(uuid, boolean, text, integer, date, text) from public, anon;
grant execute on function public.conta_erp10_salida_poner(uuid, boolean, text, integer, date, text) to authenticated;

-- 4 · La empresa de pruebas ----------------------------------------------------------------------
alter table public.conta_erp10_salida_empresa add column if not exists es_pruebas boolean;
comment on column public.conta_erp10_salida_empresa.es_pruebas is
  'X38 · El código de ERP10 es el de una empresa de pruebas del despacho (otro NIF, sin el plan de la sociedad): la conexión no para por el NIF, y lo dice. Nulo o falso: la empresa buena.';

create or replace function public.conta_erp10_salida_pruebas(p_company uuid, p_pruebas boolean, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_z public.conta_erp10_salida_empresa;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta cambia la salida a ERP10.' using errcode = '42501';
  end if;
  if p_pruebas is null then raise exception 'Hay que decir si es la empresa de pruebas o no.' using errcode = '22023'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id for update;
  if v_z.company_id is null then
    raise exception 'Primero pon el código de la empresa en ERP10 y guarda la salida.' using errcode = '22023';
  end if;
  if coalesce(v_z.es_pruebas, false) is distinct from p_pruebas then
    update public.conta_erp10_salida_empresa
       set es_pruebas = p_pruebas, cambiado_por = auth.uid(),
           cambiado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), ''), cambiado_en = now()
     where company_id = v_c.id
    returning * into v_z;
  end if;
  return jsonb_build_object('pruebas', coalesce(v_z.es_pruebas, false), 'codigo', v_z.codigo_erp10,
    'texto', case when coalesce(v_z.es_pruebas, false)
      then format('La empresa %s de ERP10 es la de pruebas: su NIF no tiene que ser el de esta sociedad, y lo que salga a ella no cuenta para la buena.', v_z.codigo_erp10)
      else format('La empresa %s de ERP10 es la buena: su NIF tiene que ser el de esta sociedad.', v_z.codigo_erp10) end);
end $$;
revoke all on function public.conta_erp10_salida_pruebas(uuid, boolean, text) from public, anon;
grant execute on function public.conta_erp10_salida_pruebas(uuid, boolean, text) to authenticated;
comment on function public.conta_erp10_salida_pruebas(uuid, boolean, text) is
  'X38 · Marca (o desmarca) que la salida a ERP10 de la sociedad va a la empresa de pruebas del despacho.';
