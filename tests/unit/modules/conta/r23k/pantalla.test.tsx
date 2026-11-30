// tests/unit/modules/conta/r23k/pantalla.test.tsx
//
// R23k · En «Datos de los clientes», el botón «Cargar las respuestas de QBO (Excel)» y su explicación, solo para quien
// puede cambiar. Sin palabras de la base.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DatosClientes } from '@/modules/conta/gestoria/r23h/DatosClientes'
import type { DatosClientes as Datos } from '@/modules/conta/gestoria/r23h/modelo'

const datos: Datos = { resumen: { total: 0, bien: 0, solos: 0, mirar: 0, datosSolos: 0, porCampo: {} }, clientes: [], bitrix: { copiar: false, porque: '' } }
const acciones = {
  aplicar: async () => ({ frase: '', fallos: [] }), guardar: async () => '', buscarCp: async () => ({ frase: '', quedan: 0 }),
  excel: { leerExcel: async () => [], leerCatalogo: async () => ({ municipios: {}, provincias: {} }), guardar: async () => '' },
}

describe('R23k · el botón del Excel de QBO', () => {
  it('sale con su explicación', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar />)
    expect(h).toContain('Cargar las respuestas de QBO (Excel)')
    expect(h).toContain('el fichero no se sube ni se guarda')
    expect(h).not.toMatch(/party|tax_id|customer_fiscal|conta_/)
  })
  it('sin permiso, no sale', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar={false} />)
    expect(h).not.toContain('Cargar las respuestas de QBO')
  })
})
