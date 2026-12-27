-- supabase/vuelta-atras/20261227T1600_f8k2xg_alt1c_datos_de_cegid.down.sql
-- Vuelta atrás de la ALT1c (base): las dos funciones vuelven byte a byte (respaldo de la migración), se quitan las dos nuevas y las columnas.
-- Lo guardado en esas columnas se pierde (solo existe por esta migración). La foto (employees.photo) y los conceptos se quedan.
-- Un listado de Cegid traído entre la migración y esta vuelta atrás ya no se podría deshacer (su foto tiene las columnas nuevas).
set local lock_timeout = '10s';
select public._restaurar_funcion('public.lab_alta_guardar(jsonb)', '20261227T1600_f8k2xg_alt1c_datos_de_cegid');
select public._restaurar_funcion('public.lab_poner_categoria(uuid,text,text)', '20261227T1600_f8k2xg_alt1c_datos_de_cegid');
drop function if exists public._lab_alta_ampliar(uuid, uuid, uuid, uuid, jsonb);
drop function if exists public._lab_alta_extra_faltan(jsonb);
alter table public.lab_persona drop column if exists tipo_via, drop column if exists via_numero, drop column if exists via_escalera, drop column if exists via_piso,
  drop column if exists via_puerta, drop column if exists municipio_codigo, drop column if exists nombre_pila, drop column if exists apellido1, drop column if exists apellido2,
  drop column if exists documento_tipo, drop column if exists no_residente, drop column if exists telefono_fijo, drop column if exists estado_civil, drop column if exists estudios,
  drop column if exists profesion, drop column if exists autonomo, drop column if exists iban2, drop column if exists iban3, drop column if exists iban_fijo_principal, drop column if exists cuenta_contable;
alter table public.lab_contrato drop column if exists oficina_empleo, drop column if exists sepe_emitido_el, drop column if exists sepe_presentado_el, drop column if exists sepe_identificador,
  drop column if exists funciones, drop column if exists antiguedad_tope, drop column if exists antiguedad_pct, drop column if exists antiguedad_solo_trabajado;
alter table public.lab_contrato_condicion drop column if exists ocupacion_at, drop column if exists tipo_contratacion, drop column if exists colectivo, drop column if exists pluriempleo,
  drop column if exists guarda_legal, drop column if exists cotizacion_especial, drop column if exists hijo_autonomo, drop column if exists irpf_min_pct, drop column if exists irpf_max_pct, drop column if exists horario;
alter table public.lab_modelo_145 drop column if exists ejercicio, drop column if exists ceuta_melilla_palma, drop column if exists rentas_irregulares, drop column if exists otros_gastos,
  drop column if exists prevision_retribucion;
