# Ficha v4 con datos reales · medir antes de arreglar (regla 31)

`medir_ficha.sql`: lo que la ficha tiene de verdad en la población real, en cifras agregadas (ni un nombre, ni un NIF:
T11). Solo lee, dentro de `begin transaction read only … rollback`. La población son los clientes activos de la cuenta
(`conta_crm_cliente_estado.estado = 'activo'`, ficha sin archivar).

```sh
psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/ficha/medir_ficha.sql
```

Devuelve una fila por medida (`medida · n · pct`), numerada como los diez puntos del encargo:

| # | Qué mide | Para qué |
|---|---|---|
| 1 | trámites abiertos, con y sin tareas | «Necesita atención» y «Sugeridas» no pueden quedar vacías con trámites vivos |
| 2 | «Al mes» (nota de cargo) frente a «Contratado» (suscripciones) | una sola cifra (regla 30) |
| 3 | «Contratado» con el mismo servicio repetido | agrupar por servicio |
| 4 | actividad de la copia de Bitrix24 frente a la demás | el ruido de importación, plegado |
| 5 | recibos, cobros de GoCardless, facturas de DiezREC y de Sumied | cobros y facturas enlazados con la ficha |
| 6 | IVA, retención, forma de cobro y certificado | los datos que la maqueta muestra |
| 7 | contactos en Bitrix24 y en otras fuentes | personas de contacto |
| 8 | «Cliente desde» de GoCardless frente a la primera factura | la fecha de alta real |

Lánzalo antes y después del arreglo: las mismas medidas son la misma vara.
