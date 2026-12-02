-- X38 · vuelta atrás de 20261202T2310: conta_erp10_salida_poner desde su respaldo (el de antes: no deja cambiar el código si
-- ya salió algo), y fuera los disparadores, su función, la tabla de lo apartado y las dos columnas del código. Si ya hay algo
-- apartado (se cambió el código con cosas salidas), para: se decide antes qué hacer con ello.
select public._restaurar_funcion('public.conta_erp10_salida_poner(uuid,boolean,text,integer,date,text)', '20261202T2310_x38_salido_por_empresa_erp10');
do $$ begin
  if to_regclass('public.conta_erp10_salido_en_otra') is not null and exists (select 1 from public.conta_erp10_salido_en_otra) then
    raise exception 'X38 · vuelta atrás: ya hay salidas apartadas de otra empresa de ERP10. No se borran: míralo antes.';
  end if;
end $$;
drop function if exists public.conta_erp10_salida_pruebas(uuid, boolean, text);
alter table public.conta_erp10_salida_empresa drop column if exists es_pruebas;
drop trigger if exists conta_erp10_envio_codigo on public.conta_erp10_envio;
drop trigger if exists conta_erp10_salida_lote_codigo on public.conta_erp10_salida_lote;
drop function if exists public._conta_erp10_codigo_al_salir();
drop table if exists public.conta_erp10_salido_en_otra;
alter table public.conta_erp10_envio drop column if exists codigo_erp10;
alter table public.conta_erp10_salida_lote drop column if exists codigo_erp10;
