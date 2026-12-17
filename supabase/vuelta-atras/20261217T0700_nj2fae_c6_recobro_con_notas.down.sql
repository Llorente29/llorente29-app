-- supabase/vuelta-atras/20261217T0700_nj2fae_c6_recobro_con_notas.down.sql
--
-- Vuelta atrás de la 0700 (C6): _conta_recibo_devuelto_opciones byte a byte como estaba (_restaurar_funcion comprueba la
-- huella) y fuera el disparador que ata la nota a la factura de «Facturar el mes». Lo ya atado se queda: es verdad con o
-- sin la 0700 (la factura existe y paga ese cargo).

select public._restaurar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261217T0700_nj2fae_c6_recobro_con_notas');
drop trigger if exists trg_conta_gc_cobro_factura_c6_nota on public.conta_gc_cobro_factura;
drop function if exists public._conta_c6_nota_facturada_aparte();
