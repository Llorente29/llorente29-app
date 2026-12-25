// Cola 2 (Julio, 02/11) · La versión del motor de Bancos sube con cada cambio
// del motor. Una propuesta guardada lleva la versión con la que se calculó y,
// si no es la de hoy, Bancos la vuelve a calcular antes de aceptarla
// (Movimientos.tsx, confirmarPropuesta). Si esta prueba sale en rojo es que
// conciliacion.ts (supabase/functions/_shared/bancos) ha cambiado: sube MOTOR_BANCOS y pon aquí su huella nueva.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MOTOR_BANCOS } from '@/modules/conta/lib/conciliacion'
import { PROPUESTA_RECALCULADA } from '@/modules/conta/lib/bancosVista'

const VERSIONES: Record<string, string> = {
  '2026-11-02.1': 'ddacc80511990c6ea52c0fc8d4b8ce4d',
  // G05 · nº 43: el ingreso de GoCardless (abonoDeGocardless).
  '2026-11-09.1': '0f0d0c2f949ad683ee1cdb52196a40ea',
  // B01·21: traspaso solo con la palabra del banco, la compra en el extranjero, el anticipo con tarjeta,
  // el redondeo con varias pendientes y el pago en parte de una factura posterior. Y el motor pasa a _shared.
  '2026-11-12.1': '552cf6077e4b06bee1eb08a4fc78019d',
  '2026-11-23.1': '5acfa88908d4a9931f732179fa67992d',   // X30: el porcentaje de seguridad, el umbral y las condiciones nuevas de las reglas
  '2026-12-21.1': 'cdb85e646e095fb473f5812cfea1e40f',   // C5: el diccionario del despacho (las reglas guardadas de otras empresas, solo proponen)
  '2026-12-25.1': 'eddf5fbf843f3d0743f302f059b88bf1',   // Un movimiento ya apuntado en varios asientos del mismo día: se proponen todos juntos
}

describe('Cola 2 · la versión del motor de Bancos', () => {
  it('la huella de conciliacion.ts es la de su versión (si cambia el motor, sube MOTOR_BANCOS)', () => {
    const huella = createHash('md5').update(readFileSync('supabase/functions/_shared/bancos/conciliacion.ts')).digest('hex')
    expect(VERSIONES[MOTOR_BANCOS], `MOTOR_BANCOS = «${MOTOR_BANCOS}» no está en la lista: añádela con su huella`).toBeDefined()
    expect(huella, `conciliacion.ts ha cambiado y MOTOR_BANCOS sigue en «${MOTOR_BANCOS}»: súbela y apunta aquí la huella nueva (${huella})`).toBe(VERSIONES[MOTOR_BANCOS])
  })
  it('lo que dice Bancos de una propuesta vieja lleva contenido, no un «Hecho»', () => {
    expect(PROPUESTA_RECALCULADA).toContain('se ha vuelto a calcular')
  })
})
