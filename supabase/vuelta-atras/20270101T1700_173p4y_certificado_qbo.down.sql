-- Vuelta atrás de 20270101T1700_173p4y_certificado_qbo: las dos funciones, como estaban, y fuera la nueva.
-- Un certificado de QBO ya guardado no se borra: se sigue pudiendo usar y quitar desde su pantalla.
select public._restaurar_funcion('public.conta_cert_guardar(uuid, uuid, jsonb, text)', '20270101T1700_173p4y_certificado_qbo');
select public._restaurar_funcion('public.conta_impuesto_certificados_ver(uuid)', '20270101T1700_173p4y_certificado_qbo');
drop function if exists public.conta_cert_cuenta_admite_vault(uuid);
