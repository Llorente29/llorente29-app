# Qué le toca a cada sesión (actualizado el 29/11/2026 a las 20:35)

Todo esto va antes de emitir noviembre.

## Sesión X, en este orden

**Parada desde el 30/11 a las 06:12.** Su trabajo lo hacen ahora agentes de Claude (relación en `conta/r23f-relacion`). Si eres X: no empieces nada; responde solo «parada».

~~Lo de antes:~~

1. `respuesta_R23_4.md`: suplidos y relación de cobros y facturas. La relación, con el nombre y la forma de `acuerdo_relacion_x36.md`. Empieza desde `main` con lo que tienes en `claude/r23d-suplidos-relacion`.
2. `respuesta_R23_6.md`: los fallos que encontró la revisión. El punto 1 impide emitir hoy.

Puedes juntar varios puntos en el mismo PR si queda más limpio. Dilo en la entrega.

## Sesión R

**Parada desde el 30/11 a las 05:40.** La dirección (respuesta_R23_5) la hace ahora un agente de Claude en la rama `conta/r23f-direccion`. Si eres R: no empieces nada; responde solo «parada».

~~Lo de antes:~~

`respuesta_R23_5.md`: la dirección completa de cada cliente, con su ciudad. Haz los puntos 1, 2 y 3:
- la lectura de Bitrix24 campo a campo;
- el relleno de las fichas con su tanda;
- la propuesta de ciudad a partir del código postal;
- la dirección en el PDF.

El punto 4 (el aviso en el paso de emitir) lo hace X dentro del punto 2 de la respuesta 6.

**No toques** `r23/`, `EmitirQbo.tsx`, `conta_qbo_emitir` ni `conta-cegid-mandar`: son de X. Si necesitas tocar el PDF (`_shared/facturaQboPdf.ts`), toca solo el bloque de la dirección del cliente y dilo en la entrega.

El R24 y «recordar el texto» siguen en espera.

## Para todas las sesiones

Antes de tocar nada de Bitrix24 de QBO, lee `estado_bitrix_qbo.md`: hay reglas apagadas a propósito.
