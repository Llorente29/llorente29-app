// tests/unit/modules/conta/gestoria/g04/leerAhora.test.tsx
//
// R19 · «Leer ahora» de GoCardless en «Clientes y cuotas», junto a «GoCardless cobrará en …» y la hora de la última
// lectura. Sale solo si la página puede leer (alguna de las empresas que se ven tiene GoCardless). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { Clientes } from '@/modules/conta/gestoria/g04/Clientes'
import { modeloClientes } from '@/modules/conta/gestoria/g04/modelo'
import type { DatosClientes } from '@/modules/conta/gestoria/g04/datos'

const Q = 'emp-prueba'
const EMPRESAS = [{ id: Q, nombre: 'Gestoría de Prueba, S.L.' }]
const DATOS: DatosClientes = {
  clientes: [], cuotasGc: [{ empresa_id: Q, al_mes: 121, altas_n: 0, altas_euros: 0, bajas_n: 0, bajas_euros: 0 }], proximos: [], cargos: [], queHacer: [],
  asignaciones: [], precios: [], servicios: [], niveles: [], paquetes: [], lineasDePaquete: [], ajustes: [], crm: [],
}
const nada = () => undefined
const pintar = (leerGc?: () => Promise<string>) => renderToStaticMarkup(
  <MemoryRouter>
    <Clientes modelo={modeloClientes(DATOS, EMPRESAS, [Q], '2026-11-30')} empresas={EMPRESAS} elegida={Q} alElegir={nada} mes="Noviembre de 2026" crm="Bitrix24"
      rutaFicha={() => '/x'} rutaTarifa="/t" rutaCrm={() => null} alExportar={nada} alAsignar={nada} alCobradoPorOtraVia={async () => ''}
      rutaPonerCuota={() => '/p'} hoy="2026-11-30" leerGc={leerGc} />
  </MemoryRouter>,
)
const banda = (html: string) => /data-cifra="gocardless">([\s\S]*?)<\/section>/.exec(html)?.[1] ?? ''

describe('R19 · «Leer ahora» de GoCardless en Clientes y cuotas', () => {
  it('sale en la banda de GoCardless, junto a «según GoCardless»', () => {
    const b = banda(pintar(async () => 'Leído.'))
    expect(b).toContain('según GoCardless')
    expect(b).toContain('data-prueba="leer-gc"')
    expect(b).toContain('>Leer ahora</button>')
    expect(b.indexOf('según GoCardless')).toBeLessThan(b.indexOf('Leer ahora'))
  })
  it('sin GoCardless para leer, no sale', () => {
    expect(pintar()).not.toContain('data-prueba="leer-gc"')
  })
  it('la página lee solo las empresas que se ven y tienen GoCardless, y después se pone al día', () => {
    const p = readFileSync('src/modules/conta/gestoria/g04/paginas.tsx', 'utf8')
    expect(p).toMatch(/const conGc = elegidas\.filter\(\(e\) => d\.datos!\.cuotasGc\.some\(\(c\) => c\.empresa_id === e\)\)/)
    expect(p).toMatch(/for \(const e of conGc\) frases\.push\(await leerGocardless\(e\)\)\s*\n\s*d\.recargar\(\)/)
  })
})
