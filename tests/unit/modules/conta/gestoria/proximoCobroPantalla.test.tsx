// PCO1 · La pantalla «Cobros» pintada con datos INVENTADOS (T11): la cifra, los avisos a la vista, quién no entra y ningún botón que cobre.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { ProximoCobro } from '@/modules/conta/gestoria/proximo/ProximoCobro'
import { proximoCobro } from '@/modules/conta/gestoria/proximo/modelo'
import type { FilaCuota, SuscripcionGc } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const susc = (gcId: string, gcClienteId: string, importe: number): SuscripcionGc => ({ gcId, gcClienteId, nombre: 'Gestión', importe, fecha: '2027-01-04', estado: 'active', intervalo: 'monthly', cada: 1, importeBase: importe, fin: null })
const pintar = (vacio = false, leyendo = false) => renderToStaticMarkup(
  <MemoryRouter>
    <ProximoCobro empresaId="e1" empresas={[{ id: 'e1', nombre: 'Despacho Inventado' }]} leidoAt="2026-12-31T05:00:00Z" aprobacion={leyendo ? null : { aprobacion: null, cambios: [] }} alCambiarEmpresa={() => {}} alCambiarMes={() => {}} alDescargar={() => 'Descargado'}
      rutaFicha={(id) => `/ficha/${id}`} rutaAprobar="/aprobar"
      modelo={proximoCobro({ mes: '2027-01', cobraSumied: false, mesPreparado: false, cargos: [], notas: [], fuera: [], cambios: [], susc: vacio ? [] : [susc('A', 'CU1', 121), susc('B', 'CU9', 60)],
        gcClientes: [{ gcId: 'CU1', nombre: 'Ana Inventada', partyId: 'p1' }, { gcId: 'CU9', nombre: 'Beto Inventado', partyId: null }],
        fichas: vacio ? [] : [{ partyId: 'p1', nombre: 'Ana Inventada', nif: '00000001R', gcClienteId: 'CU1' }, { partyId: 'p2', nombre: 'Carla Inventada', nif: null, gcClienteId: null }],
        cuotas: vacio ? [] : [{ clienteId: 'p1', sumiedCent: 12100 }, { clienteId: 'p2', sumiedCent: 5000 }] as FilaCuota[] })} />
  </MemoryRouter>,
)

describe('PCO1 · pantalla', () => {
  it('dice la cifra, el día, cada cliente con su ficha y lo que hay que resolver', () => {
    const h = pintar()
    expect(h).toMatch(/data-prueba="total">181,00/)
    expect(h).toContain('El 4 de enero')
    expect(h).toContain('2 clientes, IVA incluido')
    expect(h).toContain('href="/ficha/p1"')
    expect(h).toContain('Por resolver 1')
    expect(h).toContain('No entran en este cobro')
    expect(h).toContain('Carla Inventada')
    expect(h).toContain('Sin aprobar')
  })
  it('solo mira: los botones filtran o descargan, ninguno cobra', () => {
    const botones = [...pintar().matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ' '))
    expect(botones).toHaveLength(5)
    expect(botones.filter((b) => !/Descargar|Altas|Todos|Cambian|resolver/.test(b))).toEqual([])
  })
  it('la cifra sale sin esperar a la aprobación, y no dice «Sin aprobar» antes de saberlo', () => {
    const h = pintar(false, true)
    expect(h).toMatch(/data-prueba="total">181,00/)
    expect(h).toContain('Leyendo…')
    expect(h).not.toContain('Sin aprobar')
  })
  it('sin cobros, lo dice', () => expect(pintar(true)).toContain('No hay ningún cobro previsto para enero de 2027.'))
})
