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

## Revisión 2 (20/12) · Para la sesión A

`medir_ficha.sql` está **listo y probado en local** (`base-local.sh`, cuenta A de las semillas: 30 medidas en 0,05 s, sin
error, en `begin transaction read only … rollback`). Casa el NIF con `public.conta_nif_normal` (la 2330), la misma vara que la
app, así que **necesita la tanda de la rama aplicada** (2330 y 0745) antes de lanzarlo en producción.

### El índice del NIF (0745), medido con `explain analyze`

`medir_nif_explain.sql` siembra en local, dentro de una transacción que se revierte, 200 000 facturas y 20 000 fichas de
DiezREC inventadas en la cuenta A y mide cuatro consultas. La misma vara antes y después: la misma población y las mismas
consultas; solo cambia el índice (la vuelta atrás de la 0745, y la 0745 otra vez).

| Consulta | Antes (sin índice) | Después (0745) |
|---|---|---|
| `conta_cegid_facturas_por_nif` (la app, una ficha) | 267,4 ms · Seq Scan | 0,43 ms · Index Scan |
| su cuerpo, a pelo | 111,6 ms · Parallel Seq Scan | 0,010 ms · Index Scan `conta_cegid_factura_nif_normal_idx` |
| `conta_cegid_clientes_por_nif` | 58,8 ms | 0,18 ms |
| medida 5 de `medir_ficha.sql` (500 NIF contra todas las facturas) | 158,1 ms · Merge Join sobre Seq Scan | 1,37 ms · Nested Loop con Index Scan |

El índice es `(account_id, conta_nif_normal(nif))`, no `upper(regexp_replace(nif, …))` a secas: `conta_nif_normal` lleva
`set search_path` y PostgreSQL no la despliega, así que el índice solo se usa si la consulta la llama por su nombre (lo
hacen las dos funciones de la 2330 y, desde hoy, `medir_ficha.sql`). Con la expresión a secas, ninguna de las tres lo usaba
(medido: Seq Scan igual).
