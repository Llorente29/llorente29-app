// tests/unit/modules/conta/r22/retencionClientePantalla.test.tsx
//
// RET1 · En «Revisar las facturas», el botón «A bajar en GoCardless» con lo que bajan en total y cuántas suscripciones; sin
// ninguna, no sale. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { RevisarFacturas, type PropsRevisarFacturas } from '@/modules/conta/gestoria/r22/RevisarFacturas'

const l = (gc: string, base: number, total: number): LineaMandada =>
  ({ gcCobroId: gc, cliente: 901, serie: '1', estado: 'mandada', concepto: '0002', texto: 'GESTION LABORAL ANA EJEMPLO', base, total, origen: null })
const revision = (marcados: number[]) => armarRevision({ mes: '2026-12', serie: '1', retiene: true, mandado: [l('RP1', 20, 24.2), l('RP2', 10, 12.1)],
  clientes: [{ codigo: 901, nombre: 'Sociedad Inventada, S.L.', nif: 'B00000000' }],
  conceptos: [{ codigo: '0002', descripcion: 'Gestión laboral', porIva: 21, conRetencion: true }], anteriores: [],
  retencionCliente: { clientes: new Set(marcados), conceptosSin: new Set(['0023']) } })
const nada = () => undefined
const props = (r: ReturnType<typeof armarRevision>): PropsRevisarFacturas => ({
  empresa: 'Autónoma Inventada', mes: '2026-12', emisor: { nombre: 'Autónoma Inventada', nif: '00000000T', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null },
  revision: r, paso4: { totalCent: 3630, facturas: 1 }, alVolver: nada, alBajarPdf: async () => '', alBajarExcel: () => '',
  revisiones: new Map(), alRevisar: async () => '', alTodoCorrecto: async () => '' })

describe('RET1 · «A bajar en GoCardless» en la revisión', () => {
  it('con el cliente marcado: el botón con lo que bajan (3,00 + 1,50) y cuántas', () => {
    const h = renderToStaticMarkup(<RevisarFacturas {...props(revision([901]))} />)
    expect(h).toMatch(/data-prueba="a-bajar"[^>]*>.*A bajar en GoCardless.*−4,50.*2 suscripciones sin su retención/)
  })
  it('sin marcar: no sale', () => {
    expect(renderToStaticMarkup(<RevisarFacturas {...props(revision([]))} />)).not.toContain('data-prueba="a-bajar"')
  })
})
