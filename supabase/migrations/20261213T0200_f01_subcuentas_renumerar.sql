-- supabase/migrations/20261213T0200_f01_subcuentas_renumerar.sql
--
-- F01 · Cambiar el número de subcuentas de una empresa, como en ERP10 (Mantenimiento de subcuentas › cambiar código):
-- los apuntes siguen en la misma subcuenta, que pasa a llamarse con otro número. Primero se usa para FRANGO TAKEAWAY
-- (Julio, 07/12 12:22: «ok a tu propuesta, prepara y ejecuta en sumied»): mandan las subcuentas de ERP10 y las de Sumied
-- que chocan cambian al número de ERP10 (la 0201 lo hace).
--
-- Esta tanda solo AÑADE:
--   1. conta_subcuenta_renumerada: el respaldo de cada cambio (la fila de la subcuenta antes y la cadena de huellas de
--      antes de cada asiento que se volvió a encadenar), para saber qué era y poder volver.
--   2. _conta_subcuentas_renumerar(empresa, cambios, motivo, quién): [{de, a, nombre?}]. Todo o nada:
--        · «de» existe en la empresa; «a» tiene las mismas cifras, cuelga de una hoja del plan y no existe, salvo que otra
--          fila del mismo lote la deje libre (se pueden cruzar: 43000001→43000002 y 43000002→43000003);
--        · no se cambia nada que ya haya salido a ERP10 (allí seguiría con el número de antes);
--        · la cadena de huellas de la empresa tiene que estar íntegra antes y quedarlo después. La huella lleva el número
--          de cada subcuenta (journal_entry_canonico), así que desde el primer asiento afectado se vuelve a encadenar
--          con la función de siempre, como hace conta_asiento_modificar (K12): los eslabones y su orden no cambian;
--        · cada cambio queda en company_account_log («subcuenta_renumerada») y en conta_subcuenta_renumerada.
--      Solo la llama una tanda (sin permisos para nadie): la pantalla, si hace falta, en otro encargo.
--
--   3. company_account_log admite «subcuenta_renumerada» (su CHECK solo se amplía).
--
-- cambia: public.company_account_log · prueba: supabase/staging/sql/20261213_f01_subcuentas_renumerar_prueba.sql
--
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261213T0200_f01_subcuentas_renumerar.down.sql

alter table public.company_account_log drop constraint if exists company_account_log_que_check;
alter table public.company_account_log add constraint company_account_log_que_check check (que = any (array[
  'activado', 'subcuenta_creada', 'oculta', 'visible', 'enlace_cambiado', 'longitud_cambiada', 'borrada_duplicada', 'fusionada', 'cerrada',
  'palabras_clave', 'subcuenta_deshecha', 'plan_cambiado', 'enlace_quitado', 'renombrada', 'importado', 'importacion_deshecha',
  'subcuenta_renumerada']));

create table if not exists public.conta_subcuenta_renumerada (
  id            uuid primary key default gen_random_uuid(),
  -- Sin claves ajenas a propósito (como conta_asiento_modificado): no bloquea company ni company_account.
  account_id    uuid not null,
  company_id    uuid not null,
  lote          uuid not null,
  subcuenta_id  uuid not null,
  de            text not null,
  a             text not null,
  fila_antes    jsonb not null,
  cadena_antes  jsonb not null default '[]'::jsonb,
  motivo        text not null,
  quien         text not null,
  at            timestamptz not null default now()
);
comment on table public.conta_subcuenta_renumerada is
  'F01 · Cada subcuenta a la que se le cambió el número (de → a): su fila antes y, en la primera del lote, la cadena de huellas de antes de cada asiento que se volvió a encadenar.';
create index if not exists idx_conta_subcuenta_renumerada_empresa on public.conta_subcuenta_renumerada (company_id, at desc);
alter table public.conta_subcuenta_renumerada enable row level security;
drop policy if exists conta_subcuenta_renumerada_leer on public.conta_subcuenta_renumerada;
create policy conta_subcuenta_renumerada_leer on public.conta_subcuenta_renumerada for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_subcuenta_renumerada from anon, authenticated;
grant select on table public.conta_subcuenta_renumerada to authenticated;

create or replace function public._conta_subcuentas_renumerar(p_company uuid, p_cambios jsonb, p_motivo text, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_lote uuid := gen_random_uuid(); v_plan text; v_d int; x jsonb; r record; v_prev text;
  v_de text; v_a text; v_hoja text; v_ids uuid[] := '{}'; v_desde bigint; v_cadena jsonb := '[]'; v_n int := 0; v_salido int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'F01: no existe la empresa %.', p_company using errcode = 'P0002'; end if;
  if coalesce(btrim(p_motivo), '') = '' or coalesce(btrim(p_quien), '') = '' then raise exception 'F01: falta el motivo o quién.' using errcode = '22023'; end if;
  if jsonb_typeof(p_cambios) <> 'array' or jsonb_array_length(p_cambios) = 0 then raise exception 'F01: no hay cambios.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || p_company, 0));
  if public._conta_cadena_rota(p_company) <> 0 then
    raise exception 'F01: la cadena de huellas de la empresa ya estaba rota: no se cambia nada.' using errcode = '23514';
  end if;
  select plan, length(code) into v_plan, v_d from public.company_account where company_id = p_company limit 1;

  -- Comprobar el lote entero antes de tocar nada.
  if (select count(distinct e->>'de') from jsonb_array_elements(p_cambios) e) <> jsonb_array_length(p_cambios)
     or (select count(distinct e->>'a') from jsonb_array_elements(p_cambios) e) <> jsonb_array_length(p_cambios) then
    raise exception 'F01: un número sale dos veces en el lote.' using errcode = '22023';
  end if;
  for x in select * from jsonb_array_elements(p_cambios) loop
    v_de := btrim(x->>'de'); v_a := btrim(x->>'a');
    select * into r from public.company_account where company_id = p_company and code = v_de;
    if r.id is null then raise exception 'F01: la % no existe en la empresa.', v_de using errcode = 'P0002'; end if;
    if v_a !~ '^[0-9]+$' or length(v_a) <> v_d then raise exception 'F01: el código son % cifras («%» no).', v_d, v_a using errcode = '22023'; end if;
    if exists (select 1 from public.company_account where company_id = p_company and code = v_a)
       and not exists (select 1 from jsonb_array_elements(p_cambios) e where btrim(e->>'de') = v_a) then
      raise exception 'F01: la % ya existe y el lote no la deja libre.', v_a using errcode = '23505';
    end if;
    select p.code into v_hoja from public.pgc_account p
     where p.plan = v_plan and p.is_leaf and p.valid_to is null and length(p.code) < length(v_a) and left(v_a, length(p.code)) = p.code
     order by length(p.code) desc limit 1;
    if v_hoja is null then raise exception 'F01: la % no cuelga de ninguna cuenta del plan.', v_a using errcode = '22023'; end if;
    v_ids := v_ids || r.id;
  end loop;
  select count(*) into v_salido from public.conta_erp10_subcuenta_salida s where s.company_id = p_company and s.codigo = any (select btrim(e->>'de') from jsonb_array_elements(p_cambios) e);
  if v_salido > 0 then raise exception 'F01: % de estas subcuentas ya salieron a ERP10 con su número: allí se cambian primero.', v_salido using errcode = '23514'; end if;
  if exists (select 1 from public.conta_erp10_envio v join public.journal_line l on l.entry_id = v.entry_id
              where v.company_id = p_company and l.company_account_id = any (v_ids)) then
    raise exception 'F01: hay asientos de estas subcuentas que ya salieron a ERP10.' using errcode = '23514';
  end if;

  -- El primer eslabón afectado y la cadena de antes, desde él.
  select min(e.chain_seq) into v_desde from public.journal_entry e
   where e.company_id = p_company and e.chain_seq is not null
     and exists (select 1 from public.journal_line l where l.entry_id = e.id and l.company_account_id = any (v_ids));
  if v_desde is not null then
    select coalesce(jsonb_agg(jsonb_build_object('entry_id', o.id, 'chain_seq', o.chain_seq, 'prev_hash', o.prev_hash, 'hash', o.hash) order by o.chain_seq), '[]')
      into v_cadena from public.journal_entry o where o.company_id = p_company and o.chain_seq >= v_desde;
  end if;

  -- Respaldo y, en dos pasos, el número: primero a uno provisional (deja libres los del lote), luego al definitivo.
  for x in select * from jsonb_array_elements(p_cambios) loop
    select * into r from public.company_account where company_id = p_company and code = btrim(x->>'de');
    insert into public.conta_subcuenta_renumerada (account_id, company_id, lote, subcuenta_id, de, a, fila_antes, cadena_antes, motivo, quien)
    values (v_cuenta, p_company, v_lote, r.id, btrim(x->>'de'), btrim(x->>'a'), to_jsonb(r), case when v_n = 0 then v_cadena else '[]'::jsonb end, btrim(p_motivo), btrim(p_quien));
    v_n := v_n + 1;
    -- Provisional: 12 cifras que empiezan por su madre (los CHECK de company_account) y que ninguna de 8 puede tener.
    update public.company_account set code = r.template_code || '9' || lpad(v_n::text, 11 - length(r.template_code), '0') where id = r.id;
  end loop;
  for x in select * from jsonb_array_elements(p_cambios) loop
    v_a := btrim(x->>'a');
    select p.code into v_hoja from public.pgc_account p
     where p.plan = v_plan and p.is_leaf and p.valid_to is null and length(p.code) < length(v_a) and left(v_a, length(p.code)) = p.code
     order by length(p.code) desc limit 1;
    update public.company_account a set code = v_a, template_code = v_hoja,
           name = coalesce(nullif(btrim(x->>'nombre'), ''), a.name), updated_at = now()
     where a.company_id = p_company and a.id = (select s.subcuenta_id from public.conta_subcuenta_renumerada s where s.lote = v_lote and s.de = btrim(x->>'de'));
    insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by, done_by_name)
    values (v_cuenta, p_company, 'subcuenta_renumerada', v_a, format('La %s pasa a ser la %s. %s', btrim(x->>'de'), v_a, btrim(p_motivo)),
            jsonb_build_object('code', btrim(x->>'de')), jsonb_build_object('code', v_a, 'name', coalesce(nullif(btrim(x->>'nombre'), ''), null)),
            'manual', null, btrim(p_quien));
  end loop;

  -- La cadena: desde el primer asiento afectado, con la función de siempre (como el K12). Candados solo en esta transacción.
  if v_desde is not null then
    set constraints public.trg_journal_entry_valida_con_pdf immediate;
    alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
    select hash into v_prev from public.journal_entry where company_id = p_company and chain_seq is not null and chain_seq < v_desde order by chain_seq desc limit 1;
    for r in select o.id from public.journal_entry o where o.company_id = p_company and o.chain_seq >= v_desde order by o.chain_seq loop
      update public.journal_entry set prev_hash = v_prev where id = r.id;
      update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
    set constraints public.trg_journal_entry_valida_con_pdf deferred;
  end if;
  if public._conta_cadena_rota(p_company) <> 0 then
    raise exception 'F01: después del cambio la cadena de huellas no cuadra: no se cambia nada.' using errcode = '23514';
  end if;
  return jsonb_build_object('lote', v_lote, 'subcuentas', v_n,
                            'reencadenados', (select count(*) from public.journal_entry where company_id = p_company and v_desde is not null and chain_seq >= v_desde));
end $$;
revoke all on function public._conta_subcuentas_renumerar(uuid, jsonb, text, text) from public, anon, authenticated, service_role;
comment on function public._conta_subcuentas_renumerar(uuid, jsonb, text, text) is
  'F01 · Cambiar el número de subcuentas de una empresa (como ERP10): [{de, a, nombre?}], todo o nada, se pueden cruzar; nunca lo que ya salió a ERP10; respaldo en conta_subcuenta_renumerada y company_account_log; la cadena de huellas, vuelta a encadenar desde el primer asiento afectado y comprobada íntegra. Solo desde una tanda.';
