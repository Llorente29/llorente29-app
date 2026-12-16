-- supabase/vuelta-atras/20261216T2230_qrtzq9_c5_factura_al_cobrar.down.sql
--
-- Vuelta atrás de la 2230 (C5): conta_cobro_seguir y _conta_cobro_facturar, byte a byte como estaban (_restaurar_funcion
-- comprueba la huella); fuera el disparador de conta_gc_cobro_factura, las funciones nuevas y la columna cobrado_visto_at.
-- Lo ya hecho se queda: las facturas emitidas y sus enlaces en conta_gc_cobro_factura son verdad con o sin la 2230.

select public._restaurar_funcion('public.conta_cobro_seguir(uuid)', '20261216T2230_qrtzq9_c5_factura_al_cobrar');
select public._restaurar_funcion('public._conta_cobro_facturar(uuid)', '20261216T2230_qrtzq9_c5_factura_al_cobrar');
drop trigger if exists trg_conta_gc_cobro_factura_c5_nota on public.conta_gc_cobro_factura;
drop function if exists public._conta_c5_cobro_de_nota();
drop function if exists public.conta_envio_factura_nota_empezar(uuid);
drop function if exists public._conta_cobro_facturable_el(timestamptz);
drop function if exists public._conta_dia_sepa(date);
drop function if exists public._conta_pascua(int);
alter table public.conta_recibo drop column if exists cobrado_visto_at;
