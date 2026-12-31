-- supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql
--
-- SOLO STAGING / LOCAL (con base-local.sh y semillas). «Hoy» cuenta las facturas «para mirar» y «por aclarar» con _conta_hoy_facturas_estado, que repite
-- la regla de estado de conta_documentos_recibidos sin armar la pantalla. Dos varas serían un riesgo (regla 9): esta prueba las compara, empresa por empresa,
-- sobre TODAS las empresas de la cuenta de pruebas, DESPUÉS de sembrar dentro de la transacción un caso de cada estado (descartada, con discrepancias, dudosa,
-- sin proveedor, traída «fuera», «ya estaba», con enlace de Diez, con asiento propuesto/borrador, y facturas sin sociedad). Si falta algún estado o no sale
-- ninguna «por aclarar», FALLA (una prueba que pasa en vacío no vigila nada). Y prueba las dos guardas por separado. Todo en ROLLBACK.
--   psql -d <base> -f supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql

begin;
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local session_replication_role = replica;   -- como la prueba del agente del libro: lo que la base no deja hacer por las buenas

-- Siembra: un reparto determinista de estados sobre las facturas de la cuenta de pruebas.
with n as (select id, abs(hashtext(id::text)) h from public.supplier_invoice where account_id = 'c01a0000-0000-4000-8000-00000000000a')
update public.supplier_invoice i set
  supplier_id         = case when n.h % 23 = 0 then null else i.supplier_id end,
  reading_confidence  = case when n.h % 29 = 1 then 'duda' else i.reading_confidence end,
  discarded_at        = case when n.h % 37 = 3 then now() else i.discarded_at end,
  discard_reason      = case when n.h % 37 = 3 then 'prueba' else i.discard_reason end,
  status_before_discard = case when n.h % 37 = 3 then 'borrador' else i.status_before_discard end,
  status              = case when n.h % 37 = 3 then 'descartada' when n.h % 31 = 2 then 'con_discrepancias' when n.h % 41 = 4 then 'anulada' else i.status end,
  before_start_answer = case when n.h % 43 = 5 then 'ya_estaba' else i.before_start_answer end,
  import_mark         = case when n.h % 47 = 6 then 'fuera' else i.import_mark end,
  source              = case when n.h % 47 = 6 then 'traida' when n.h % 53 = 7 or n.h % 3 = 0 then 'ocr' else i.source end,
  company_id          = case when n.h % 211 = 8 then null else i.company_id end,
  reading             = case when n.h % 2 = 0 then jsonb_build_object('factura', jsonb_build_object('destinatario', jsonb_build_object(
                          'nif', case n.h % 8 when 0 then 'B12345678' when 2 then (select x.tax_id from public.company x where x.account_id = i.account_id and x.id <> i.company_id order by x.id limit 1) when 4 then null else (select c.tax_id from public.company c where c.id = i.company_id) end,
                          'nombre', 'X'))) else i.reading end
from n where n.id = i.id;
-- IVA repercutido para que «sin IVA» no se lo coma todo.
insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
select i.account_id, i.id, 21, 100, 21 from public.supplier_invoice i
 where i.account_id = 'c01a0000-0000-4000-8000-00000000000a' and abs(hashtext(i.id::text)) % 6 < 4
   and not exists (select 1 from public.supplier_invoice_tax t where t.supplier_invoice_id = i.id);
-- «¿De quién es?» (_conta_de_quien) necesita la empresa con NIF: se le pone a las que no lo tienen.
update public.company set tax_id = 'B' || lpad((abs(hashtext(id::text)) % 10000000)::text, 7, '0') || '1' where account_id = 'c01a0000-0000-4000-8000-00000000000a' and nullif(btrim(tax_id), '') is null;
-- «En Diez»: facturas sin asiento propio que enlazan con un asiento validado traído de su misma empresa.
update public.supplier_invoice i set journal_entry_id = j.id
  from (select i2.id fid, (select e.id from public.journal_entry e where e.account_id = i2.account_id and e.company_id = i2.company_id and e.status = 'validado'
                              and e.source_type is distinct from 'supplier_invoice' order by e.id limit 1) id
          from public.supplier_invoice i2
         where i2.account_id = 'c01a0000-0000-4000-8000-00000000000a' and i2.company_id is not null and abs(hashtext(i2.id::text)) % 17 = 9
           and not exists (select 1 from public.journal_entry x where x.source_type = 'supplier_invoice' and x.source_id = i2.id)) j
 where i.id = j.fid and j.id is not null;
update public.journal_entry set status = 'propuesto', number = null, confidence = 'seguro', reason = 'prueba'
 where source_type = 'supplier_invoice' and abs(hashtext(id::text)) % 4 = 0 and status = 'validado' and account_id = 'c01a0000-0000-4000-8000-00000000000a';
update public.journal_entry set status = 'borrador', number = null
 where source_type = 'supplier_invoice' and abs(hashtext(id::text)) % 4 = 1 and status = 'validado' and account_id = 'c01a0000-0000-4000-8000-00000000000a';

do $$
declare
  v_acc uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_ini date := (date_trunc('month', (now() at time zone 'Europe/Madrid')::date) - interval '11 months')::date;
  v_fin date := (date_trunc('month', (now() at time zone 'Europe/Madrid')::date) + interval '1 month' - interval '1 day')::date;
  v_n int; v_dif int; v_mirar int; v_aclarar int; v_estados text; v_sin int;
begin
  create temp table viejo on commit drop as
  select c.id, d.mirar, d.aclarar
    from public.company c cross join lateral (
      select (count(*) filter (where x->>'estado' = 'para_mirar'))::int as mirar, (count(*) filter (where x->>'estado' = 'por_aclarar'))::int as aclarar
        from jsonb_array_elements(public.conta_documentos_recibidos(c.id, v_ini, v_fin)->'filas') x where x->>'tipo' = 'factura') d
   where c.account_id = v_acc;
  create temp table estados on commit drop as
  select distinct x->>'estado' estado from public.company c
    cross join lateral jsonb_array_elements(public.conta_documentos_recibidos(c.id, v_ini, v_fin)->'filas') x where c.account_id = v_acc and x->>'tipo' = 'factura';
  create temp table nuevo on commit drop as
  select c.id, d.mirar, d.aclarar from public.company c cross join lateral public._conta_hoy_facturas_estado(v_acc, c.id, v_ini, v_fin) d where c.account_id = v_acc;
  select count(*) into v_n from viejo;
  if v_n = 0 then raise exception 'PRUEBA hoy ligera · no hay empresas en la cuenta de pruebas.'; end if;
  select count(*) into v_dif from viejo v full join nuevo n using (id) where v.mirar is distinct from n.mirar or v.aclarar is distinct from n.aclarar;
  if v_dif <> 0 then raise exception 'PRUEBA hoy ligera · % de % empresas dan un número distinto entre conta_documentos_recibidos y la ligera.', v_dif, v_n; end if;
  select sum(mirar), sum(aclarar) into v_mirar, v_aclarar from viejo;
  -- Que la prueba no pase en vacío: tiene que haber de todo.
  select string_agg(estado, ',' order by estado) into v_estados from estados;
  if coalesce(v_mirar, 0) = 0 or coalesce(v_aclarar, 0) = 0 then raise exception 'PRUEBA hoy ligera · la siembra no deja ninguna «para mirar» (%) o ninguna «por aclarar» (%): no vigila nada.', v_mirar, v_aclarar; end if;
  for v_sin in select 1 from unnest(array['descartada', 'traida_en_prueba', 'ya_contabilizada', 'en_diez', 'apuntada', 'por_aclarar', 'para_mirar']) e where e <> all (string_to_array(v_estados, ',')) loop
    raise exception 'PRUEBA hoy ligera · falta algún estado sembrado; salen: %.', v_estados;
  end loop;
  select count(*) into v_sin from public.supplier_invoice where account_id = v_acc and company_id is null and status <> 'anulada';
  if v_sin = 0 then raise exception 'PRUEBA hoy ligera · la siembra no deja facturas sin sociedad.'; end if;
  raise notice 'PRUEBA hoy ligera · % empresas, 0 diferencias (para mirar %, por aclarar %; estados: %; sin sociedad: %).', v_n, v_mirar, v_aclarar, v_estados, v_sin;
end $$;

-- Y la función que llama la pantalla, _conta_hoy_facturas (la que cambia la migración), da por empresa lo mismo que la vieja: las que la ligera
-- se salta (todas sus recibidas con asiento validado) no tenían ninguna «para mirar» ni «por aclarar».
do $$
declare
  v_acc uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_dif int; v_n int;
begin
  select count(*) into v_n from public._conta_hoy_facturas(v_acc, (select array_agg(id) from public.company where account_id = v_acc), now() - interval '30 days');
  select count(*) into v_dif
    from public._conta_hoy_facturas(v_acc, (select array_agg(id) from public.company where account_id = v_acc), now() - interval '30 days') h
    join viejo v on v.id = h.company_id
   where h.para_mirar is distinct from v.mirar or h.por_aclarar is distinct from v.aclarar;
  if v_n = 0 or v_dif <> 0 then raise exception 'PRUEBA hoy ligera · _conta_hoy_facturas: % empresas, % con un número distinto del de conta_documentos_recibidos.', v_n, v_dif; end if;
  raise notice 'PRUEBA hoy ligera · _conta_hoy_facturas: % empresas, 0 diferencias con conta_documentos_recibidos.', v_n;
end $$;

-- Las dos guardas, por separado: una cuenta ajena con SU empresa, y la mía con una empresa ajena.
do $$
declare
  v_mia uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_otra_cuenta uuid; v_empresa_otra uuid; v_empresa_mia uuid := (select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' limit 1);
  v_ini date := current_date - 30; v_fin date := current_date;
begin
  select account_id, id into v_otra_cuenta, v_empresa_otra from public.company where account_id <> v_mia limit 1;
  if v_otra_cuenta is null then raise exception 'PRUEBA hoy ligera · no hay una segunda cuenta con empresa para probar la guarda.'; end if;
  begin
    perform * from public._conta_hoy_facturas_estado(v_otra_cuenta, v_empresa_otra, v_ini, v_fin);
    raise exception 'PRUEBA hoy ligera · dio números de una cuenta ajena.';
  exception when sqlstate '42501' then null; end;
  begin
    perform * from public._conta_hoy_facturas_estado(v_mia, v_empresa_otra, v_ini, v_fin);
    raise exception 'PRUEBA hoy ligera · dio números de una empresa ajena dentro de mi cuenta.';
  exception when sqlstate '42501' then null; end;
  begin
    perform * from public._conta_hoy_facturas_estado(v_mia, v_empresa_mia, v_fin, v_ini);
    raise exception 'PRUEBA hoy ligera · aceptó un periodo al revés.';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA hoy ligera · guardas: cuenta ajena, empresa ajena y periodo al revés, negados.';
end $$;
rollback;
