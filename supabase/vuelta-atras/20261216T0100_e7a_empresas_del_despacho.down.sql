-- supabase/vuelta-atras/20261216T0100_e7a_empresas_del_despacho.down.sql
-- E7a · vuelta atrás de la 0100: las funciones, las dos tablas (con lo fijado y lo abierto por cada persona, y los
-- responsables puestos) y el ajuste del despacho, fuera. No toca ninguna otra fila: conta_gestoria_cliente sigue igual.
drop function if exists public.conta_despacho_empresas_de_poner(uuid, text);
drop function if exists public.conta_despacho_empresa_enlazar(uuid, uuid, uuid);
drop function if exists public.conta_despacho_empresa_responsable(uuid, uuid, uuid);
drop function if exists public._conta_despacho_fila(uuid, uuid);
drop function if exists public.conta_despacho_responsables(uuid);
drop function if exists public.conta_empresa_abierta(uuid);
drop function if exists public.conta_empresa_fijar(uuid, boolean);
drop function if exists public._conta_empresa_en_mi_lista(uuid);
drop function if exists public.conta_seleccion_empresas();
drop function if exists public._conta_mi_despacho();
drop function if exists public._conta_es_de_la_cuenta(uuid);
drop table if exists public.conta_empresa_usuario;
drop table if exists public.conta_despacho_empresa;
alter table public.accounts drop column if exists despacho_empresas_de;
