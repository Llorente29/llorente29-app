// tests/unit/modules/conta/gestoria/cuotas/aprobarTodoPantalla.test.tsx
// CUO4 · El bloque de aprobar: total único, desglose y lo que no son cuotas, uno a uno. Datos inventados.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { BloqueAprobar } from '@/modules/conta/gestoria/cuotas/AprobarCuotas'
import type { VistaAprobacion } from '@/modules/conta/gestoria/cuotas/datos'

const vista: VistaAprobacion = {
  mes: '2027-01', exige: true, hay_aprobadores: false, soy_aprobador: false, aprobadores: [], aprobacion: null, estados: {}, frenan: 0, cambios: [], paraError: null,
  para: {
    n: 2, n_cuotas: 2, total_cent: 25410, problemas: [], fuera: [], pausada: false, comparada: true, extras_esperan: 1,
    desglose: { cuotas: { n: 2, cent: 8470 }, sueltos: { n: 1, cent: 4840 }, extras: { n: 1, cent: 12100 } },
    clientes: [
      { party_id: 'a', cliente: 'Ana Inventada', cobrar_cent: 2420, gc_cent: 2420, pausada: false, conceptos: ['Gestión'], sueltos: [{ gc_id: 'P1', tipo: 'suelto', cent: 4840, fecha: '2027-01-04', concepto: 'Certificado' }], extras: [], total_cent: 7260 },
      { party_id: 'b', cliente: 'Beto Inventado', cobrar_cent: 6050, gc_cent: 6050, pausada: false, conceptos: ['Gestión'], sueltos: [], extras: [{ id: 'e1', concepto: 'Escrito', cent: 12100, forma: 'aparte' }], total_cent: 18150 },
    ],
  },
}
const pinta = (v: VistaAprobacion) => renderToStaticMarkup(<BloqueAprobar vista={v} mesTexto="enero de 2027" alAprobar={async () => 'ok'} />)

describe('CUO4 · pantalla de aprobar', () => {
  it('enseña el total único, las tres partes y cada cargo que no es cuota', () => {
    const h = pinta(vista)
    for (const t of ['Se cobra en enero de 2027: 254,10 €', '· 2 clientes · 4 cargos', '2 cuotas: 84,70 €', '1 cargo suelto: 48,40 €', '1 trabajo extra: 121,00 €', 'Ana Inventada · Cargo suelto · Certificado · 04/01 · 48,40 €', 'Beto Inventado · Trabajo extra · Escrito · aparte · 121,00 €',
      '1 trabajo extra de este mes espera el visto bueno']) expect(h).toContain(t)
  })
  it('donde se exige, dice que sin aprobar no sale nada, aunque nadie tenga el permiso', () => {
    const h = pinta(vista)
    expect(h).toContain('no sale ningún aviso, ningún cargo de Sumied ni ninguna factura')
    expect(h).toContain('Nadie tiene todavía el permiso')
    expect(h).not.toContain('El candado no rige')
  })
  it('lo aprobado se dice con su desglose', () => {
    const h = pinta({ ...vista, aprobacion: { id: 'x', aprobada_at: '2026-12-28T10:00:00Z', por: 'Persona Inventada', n: 2, n_cuotas: 2, total_cent: 25410, desglose: vista.para!.desglose } })
    expect(h).toContain('Aprobado: 254,10 € · 2 clientes · 4 cargos: 2 cuotas, 1 cargo suelto y 1 trabajo extra, por Persona Inventada')
  })
})
