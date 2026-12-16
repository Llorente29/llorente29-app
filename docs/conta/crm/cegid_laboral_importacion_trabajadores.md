# Cegid Laboral · importación de trabajadores desde Excel (campos y columnas)

Origen: pantalla «Configuración de la importación desde Excel» de Cegid Laboral y su fichero
`ConfiguracionTrabajadores.XML` (16/12/2026). Los dos coinciden en las 21 asignaciones. Sin datos de ningún cliente.
Lo usa FD13 (Laboral, F4/F4b) del documento `ficha_gestoria_definicion.md` para diseñar `conta_cliente_trabajador`.

Obligatorios en Cegid: **Nombre** y **Fecha de alta**.

| Campo XML | Columna (nº) | Campo de Cegid | Grupo en la pantalla |
|---|---|---|---|
| Campo001 | D (4) | Código | Datos del trabajador |
| Campo002 | F (6) | N.I.F. | Datos del trabajador |
| Campo003 | E (5) | Nombre (obligatorio) | Datos del trabajador |
| Campo004 | G (7) | Nº afiliación S.S. | Datos del trabajador |
| Campo013 | K (11) | Fecha de nacimiento | Otros datos |
| Campo023 | J (10) | Fecha de antigüedad | Otros datos |
| Campo015 | S (19) | IBAN | Otros datos |
| Campo012 | AJ (36) | Sexo (lista cerrada) | Otros datos |
| Campo006 | M (13) | Código postal | Contacto |
| Campo007 | N (14) | Población | Contacto |
| Campo008 | O (15) | Provincia | Contacto |
| Campo009 | P (16) | Teléfono | Contacto |
| Campo016 | H (8) | Fecha de alta (obligatorio) | Contratación |
| Campo017 | I (9) | Fecha de baja | Contratación |
| Campo018 | T (20) | Contrato | Contratación |
| Campo019 | AL (38) | Grupo de cotización | Contratación |
| Campo024 | AN (40) | Código de ocupación | Contratación |
| Campo020 | AF (32) | Coeficiente de proporción | Contratación |
| Campo028 | X (24) | Centro | Contratación |
| Campo029 | Z (26) | Convenio | Contratación |
| Campo032 | AB (28) | Categoría | Contratación |

Listas cerradas en el XML (`Configuracion2`): estado civil (Campo022), sexo (Campo012), tipo de horas (Campo031). Los dos
primeros sin columna asignada salvo el sexo.

Campos que Cegid admite y esta configuración no usa: domicilio, país, correo electrónico, código de municipio,
% discapacidad, titulación, estado civil, causa de baja, tipo de tiempo parcial, número de horas, % I.R.P.F. y tres
bonificaciones contractuales (código, fecha de inicio, importe mes) y trabajador sustituido.

**A COMPROBAR** (hace falta un Excel de ejemplo con datos inventados): formato de las fechas y significado de los códigos
de Contrato, Categoría, Grupo de cotización, Código de ocupación, Centro y Convenio.

## Decisión de Julio (16/12/2026): alcance en el CRM
- **El módulo de Laboral completo de Sumied** (copiar lo que hace ERP10: nóminas, altas, bajas, contratos…) es un
  producto aparte, **fuera del CRM y de FD13**. No se diseña aquí.
- **Para la ficha del CRM** basta una lista de trabajadores por cliente, cargada **importando un Excel exportado de
  ERP10**; más adelante, por la **API** si la ofrece. FD13 no construye nada de nóminas.
