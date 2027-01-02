-- MUD2 · Las tres empresas de la cuenta «Piri Piri» (códigos 1557, 1558 y 1559) pasan a la cuenta de QBO INTEGRITY, con todo lo suyo. Llama a la función de la 0500.
--
--   · Solo cambia de cuenta: ni un importe, ni una fecha, ni un número. La función lo compara y falla entera si algo no es igual. No se borra ninguna cuenta ni ninguna ficha.
--   · La copia apagada de la 1559 que ya había en QBO cede el N.I.F. a la buena. No se borra.
--   · La política de lectura de los PDF que siguen en la carpeta de la cuenta de origen va al final, para tener cerrada la tabla de ficheros el menor tiempo posible.
--   · Si la cuenta de origen no está o ya no tiene empresas (staging, o una segunda pasada), no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20270102T0510_lmt8x4_mud2_piripiri_a_qbo.down.sql
set local lock_timeout = '5s';
set local statement_timeout = '10min';

/* El cobro de enero de las empresas que cobran por GoCardless en una cuenta: la comprobación de Sumied, ficha a ficha, y las filas de cada tabla de cobros. */
create function pg_temp.mud_cobro(p_cuenta uuid) returns jsonb language plpgsql as $$
declare v_e uuid; t text; v text; r jsonb := '{}'::jsonb;
begin
  for v_e in select g.company_id from public.conta_cobro_gocardless g join public.company c on c.id = g.company_id where c.account_id = p_cuenta order by 1 loop
    r := r || jsonb_build_object(v_e || ' comprobar', (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from jsonb_array_elements(public._conta_cobro_comprobar_filas(v_e, '2027-01', null)) x),
                                 v_e || ' frenan', (select md5(coalesce(string_agg(f::text, '|' order by f::text), '')) from public._conta_cuota_frenan(v_e, '2027-01') f));
    for t in select c.relname::text from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname ~ '^conta_(cobro|cuota|gc|mandato|recobro|cargo_extra|nota_cargo|recargo)'
               and (select count(*) from pg_attribute z where z.attrelid = c.oid and z.attname in ('account_id', 'company_id') and not z.attisdropped) = 2 order by 1 loop
      execute format('select count(*) || %L || md5(coalesce(string_agg(md5(t::text), %L order by md5(t::text)), %L)) from public.%I t where company_id = $1', ' ', '', '', t) into v using v_e;
      r := r || jsonb_build_object(v_e || ' ' || t, v);
    end loop;
  end loop;
  return r;
end $$;

do $$
declare v_de uuid := 'a175c0b8-2eaf-4285-9688-53042910a86e'; v_a uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_antes uuid[]; v_despues uuid[]; v_cobro jsonb; v_cobro_despues jsonb;
begin
  if not exists (select 1 from public.company where account_id = v_de) then return; end if;
  if (select array_agg(d.codigo order by d.codigo) from public.company c join public.conta_despacho_empresa d on d.company_id = c.id and d.account_id = v_a where c.account_id = v_de) <> array['1557', '1558', '1559']
     or (select count(*) from public.company where account_id = v_de) <> 3 then raise exception 'MUD2: en la cuenta de origen no están solo la 1557, la 1558 y la 1559.'; end if;
  -- El Directorio del despacho no puede ganar ni perder a nadie: los clientes de un cliente no son suyos (DIR1).
  select array_agg(x::text::uuid order by x::text) into v_antes from public._conta_clientes_del_despacho(v_a) x;
  -- El cobro de enero (se carga el 4/01) tiene que salir igual: cada ficha con sus importes, su pagador, su mandato y lo que la frena, y todas las filas de los cobros.
  v_cobro := pg_temp.mud_cobro(v_a);
  perform public._conta_cuenta_pasar(v_de, v_a, 'Piripiri a QBO (Julio, 2/01/2027)');
  select array_agg(x::text::uuid order by x::text) into v_despues from public._conta_clientes_del_despacho(v_a) x;
  if v_antes is distinct from v_despues then raise exception 'MUD2: el Directorio del despacho cambia: % antes, % después.', cardinality(v_antes), cardinality(v_despues) using errcode = 'MUD07'; end if;
  v_cobro_despues := pg_temp.mud_cobro(v_a);
  if v_cobro = '{}'::jsonb then raise exception 'MUD2: no se ha podido leer el cobro de enero.' using errcode = 'MUD09'; end if;
  if v_cobro is distinct from v_cobro_despues then
    raise exception 'MUD2: el cobro de enero cambia en %.', (select string_agg(k, ', ') from jsonb_object_keys(v_cobro || v_cobro_despues) k where v_cobro->k is distinct from v_cobro_despues->k) using errcode = 'MUD08';
  end if;
end $$;

do $$ begin
  if to_regclass('storage.objects') is not null and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_carpeta_mudada_select') then
    create policy conta_carpeta_mudada_select on storage.objects for select to authenticated
      using (bucket_id in ('conta-documentos', 'receipt-uploads') and public._conta_carpeta_mudada((storage.foldername(name))[1]));
  end if;
end $$;
