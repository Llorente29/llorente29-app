// Una lectura de la base devuelve como mucho 1.000 filas por petición y no avisa. `.limit(5000)` no sirve: se queda en 1.000.
// Quien necesite «todas» las filas lee por páginas con `leerTodas`/`paginas` (lib/leerTodas.ts). Esta prueba impide volver a
// escribir un `.limit(N)` con N > 1.000 y las lecturas de proveedores sin paginar (QBO tiene 5.185).
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return ficheros(p)
    return /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}

// Medido el 26/12/2026 en la base: el máximo real de cada una está lejos de 1.000. Si crece, se pasa a `leerTodas`.
const MEDIDAS = [
  'conta/crm/canal.ts', // conversaciones de WhatsApp con motivo: 0 hoy
  'conta/crm/clientes/ficha/disposicion/apiDisposicion.ts', // 11 por cuenta
  'conta/inicio/piel/servicioInicioPiel.ts', // asientos propuestos/borrador por empresa: 6
  'conta/services/diarioService.ts', // propuestos/borrador por empresa: 6
  'conta/services/eliminarEmpresaService.ts', // 366 empresas la mayor cuenta
  'conta/services/empresasInactivasService.ts', // idem
  'conta/nucleo/conciliar/servicio.ts', // reglas usadas por empresa: 66
  'conta/gestoria/r21/datos.ts', // suscripciones activas por empresa: 350
  'conta/gestoria/g04/datos.ts', // recibos con número por cuenta: 6
  'conta/gestoria/f3/datos.ts', // cobros del banco 461, decisiones 52, deals de 75 días
  'conta/gestoria/r22/datos.ts', // líneas por empresa y mes / empleados: 107
  'shop/pages/ShopDeliveryPage.tsx', // tienda: no es contabilidad
]

// Proveedores de hostelería (Folvy): solo QBO pasa de 1.000 proveedores (5.185) y no usa recepciones, compras de cocina ni APPCC.
const PROVEEDORES_DE_HOSTELERIA = ['appcc/services/complianceDocumentService.ts', 'kitchen/services/purchaseFormatService.ts',
  'supply/services/goodsReceiptService.ts', 'supply/services/supplierInvoiceService.ts']
// Una búsqueda con .limit(20) de proveedores no necesita todos.
const BUSQUEDAS = ['conta/services/buscadorService.ts']

describe('lecturas cortadas en 1.000', () => {
  const raiz = join(process.cwd(), 'src/modules')
  const todos = ficheros(raiz).filter((f) => !f.includes('.test.'))

  it('ningún `.limit(N)` con N mayor que 1.000 fuera de la lista medida', () => {
    const malos: string[] = []
    for (const f of todos) {
      const rel = f.slice(raiz.length + 1)
      if (MEDIDAS.includes(rel)) continue
      readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
        if (l.trim().startsWith('//') || l.trim().startsWith('*')) return
        const m = /\.limit\((\d[\d_]*)\)/.exec(l)
        if (m && Number(m[1].replace(/_/g, '')) > 1000) malos.push(`${rel}:${i + 1}`)
      })
    }
    expect(malos, 'La base corta en 1.000: lee por páginas con leerTodas').toEqual([])
  })

  it('las lecturas de proveedores van por páginas', () => {
    const malos: string[] = []
    for (const f of todos) {
      const rel = f.slice(raiz.length + 1)
      if (PROVEEDORES_DE_HOSTELERIA.includes(rel) || BUSQUEDAS.includes(rel)) continue
      const s = readFileSync(f, 'utf8')
      for (const m of s.matchAll(/(?:tabla|from)\('supplier'\)\s*\.select\(/g)) {
        const desde = s.slice(Math.max(0, m.index! - 160), m.index! + 420)
        if (!/leerTodas|paginas|\.range\(|\.maybeSingle|\.single|\.eq\('id'|\.in\('id'|count:/.test(desde)) malos.push(`${rel}:${s.slice(0, m.index).split('\n').length}`)
      }
    }
    expect(malos).toEqual([])
  })

  // SAL2 (31/12) · Una fila por cuenta: un cliente tiene 1.090 en 2025. Con `rpc` a secas llegan 1.000 y Sumas y saldos no cuadra.
  it('los saldos por cuenta se leen por páginas', () => {
    const malos: string[] = []
    for (const f of todos) {
      const s = readFileSync(f, 'utf8')
      for (const m of s.matchAll(/(?:rpc|rpcFilas|rpcSinTipar)(?:<[^(]*>)?\((?:'conta_saldos_(?:cuentas|terceros)'|FUNCIONES_CIFRAS\.saldosTerceros)/g)) {
        const trozo = s.slice(Math.max(0, m.index! - 60), m.index! + 320)
        if (!/leerTodas|paginas/.test(trozo) || !/\.range\(/.test(trozo)) malos.push(`${f.slice(raiz.length + 1)}:${s.slice(0, m.index).split('\n').length}`)
      }
    }
    expect(malos, 'Usa saldosCuentas o leerSaldosTerceros').toEqual([])
  })
})
