-- MUD2 · Las tres empresas de la cuenta «Piri Piri» (códigos 1557, 1558 y 1559) pasan a la cuenta de QBO INTEGRITY, con todo lo suyo. Llama a la función de la 0500.
--
--   · Solo cambia de cuenta: ni un importe, ni una fecha, ni un número. La función lo compara y falla entera si algo no es igual. No se borra ninguna cuenta ni ninguna ficha.
--   · La copia apagada de la 1559 que ya había en QBO cede el N.I.F. a la buena. No se borra.
--   · La política de lectura de los PDF que siguen en la carpeta de la cuenta de origen va al final, para tener cerrada la tabla de ficheros el menor tiempo posible.
--   · Si la cuenta de origen no está o ya no tiene empresas (staging, o una segunda pasada), no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20270102T0510_lmt8x4_mud2_piripiri_a_qbo.down.sql
set local lock_timeout = '5s';
set local statement_timeout = '10min';

do $$
declare v_de uuid := 'a175c0b8-2eaf-4285-9688-53042910a86e'; v_a uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_antes uuid[]; v_despues uuid[];
begin
  if not exists (select 1 from public.company where account_id = v_de) then return; end if;
  if (select array_agg(d.codigo order by d.codigo) from public.company c join public.conta_despacho_empresa d on d.company_id = c.id and d.account_id = v_a where c.account_id = v_de) <> array['1557', '1558', '1559']
     or (select count(*) from public.company where account_id = v_de) <> 3 then raise exception 'MUD2: en la cuenta de origen no están solo la 1557, la 1558 y la 1559.'; end if;
  -- El Directorio del despacho no puede ganar ni perder a nadie: los clientes de un cliente no son suyos (DIR1).
  select array_agg(x::text::uuid order by x::text) into v_antes from public._conta_clientes_del_despacho(v_a) x;
  perform public._conta_cuenta_pasar(v_de, v_a, 'Piripiri a QBO (Julio, 2/01/2027)');
  select array_agg(x::text::uuid order by x::text) into v_despues from public._conta_clientes_del_despacho(v_a) x;
  if v_antes is distinct from v_despues then raise exception 'MUD2: el Directorio del despacho cambia: % antes, % después.', cardinality(v_antes), cardinality(v_despues) using errcode = 'MUD07'; end if;
end $$;

do $$ begin
  if to_regclass('storage.objects') is not null and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_carpeta_mudada_select') then
    create policy conta_carpeta_mudada_select on storage.objects for select to authenticated
      using (bucket_id in ('conta-documentos', 'receipt-uploads') and public._conta_carpeta_mudada((storage.foldername(name))[1]));
  end if;
end $$;
