-- Vuelta atrás de la 20270102T0510 (MUD2): las tres empresas vuelven a su cuenta, con lo que haya entrado en ellas después, y se quita la política de lectura.
-- sin prueba con datos: solo llama a _conta_cuenta_pasar_deshacer, que se prueba con datos inventados en supabase/staging/sql/20270102_lmt8x4_mud1_pasar_empresas_de_cuenta_prueba.sql, y en producción el ensayo la pasa entera con ROLLBACK.
set local lock_timeout = '5s';
set local statement_timeout = '10min';
do $$
declare v uuid;
begin
  select id into v from public.conta_mudanza where de = 'a175c0b8-2eaf-4285-9688-53042910a86e' and a = 'f4e8032d-510a-4e57-914c-4b67732d8655' and deshecha_en is null order by hecha_en desc limit 1;
  if v is not null then perform public._conta_cuenta_pasar_deshacer(v); end if;
end $$;
do $$ begin if to_regclass('storage.objects') is not null then drop policy if exists conta_carpeta_mudada_select on storage.objects; end if; end $$;
