-- supabase/vuelta-atras/20261223T2130_ca48ee_alta_bloque_todos.down.sql
-- El alta en bloque, otra vez sin los de módulos. Los que ya se hayan preparado en módulos se quedan: la regla vieja vale solo para los nuevos.
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261223T2130_ca48ee_alta_bloque_todos');
drop function if exists public._conta_alta_bloque_facturas(uuid, text);
alter table public.conta_alta_bloque_item drop constraint if exists conta_alta_bloque_item_regimen_check;
alter table public.conta_alta_bloque_item add constraint conta_alta_bloque_item_regimen_check check (regimen in ('simplificada', 'normal')) not valid;
do $$ begin
  if not exists (select 1 from public.conta_alta_bloque_item where regimen = 'modulos') then
    alter table public.conta_alta_bloque_item validate constraint conta_alta_bloque_item_regimen_check;   -- sin ninguno en módulos, como estaba
  end if;
end $$;
