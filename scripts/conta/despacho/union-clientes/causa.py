#!/usr/bin/env python3
# scripts/conta/despacho/union-clientes/causa.py
#
# UC1 (21/12). Si la medición de la unión de clientes falla, dice POR QUÉ sin enseñar datos, como
# scripts/demo/catalogos-globales-causa.py: lee los errores de psql y saca solo claves fijas («@@ clave 1», para
# scripts/conta/salida-segura.mjs):
#   · permiso_denegado.<tabla>  si a conta_lectura le falta SELECT en una de las tablas que lee (solo nombres de esta lista);
#   · tiempo_agotado            si la consulta pasó del statement_timeout;
#   · otro_error                cualquier otra cosa (se mira a mano).
# El 21/12 la primera medición falló en un segundo sin decir por qué.
import re
import sys

LEE = {'company', 'conta_crm_cliente_estado', 'conta_crm_fuente', 'conta_despacho_empresa', 'party'}

texto = open(sys.argv[1], encoding='utf-8', errors='replace').read()
tablas = {n for n in re.findall(r'permission denied for (?:table|view|relation) ([a-z_]+)', texto) if n in LEE}
for nombre in sorted(tablas):
    print(f'@@ permiso_denegado.{nombre} 1')
tiempo = 'canceling statement due to statement timeout' in texto
if tiempo:
    print('@@ tiempo_agotado 1')
if not tablas and not tiempo and texto.strip():
    print('@@ otro_error 1')
