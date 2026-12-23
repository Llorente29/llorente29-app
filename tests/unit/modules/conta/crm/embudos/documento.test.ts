// tests/unit/modules/conta/crm/embudos/documento.test.ts · EMB9 · Las plantillas de documento. Datos inventados.
import { describe, expect, it } from 'vitest'
import { bloquesDe, DE_SERIE, huecosMal, nombreArchivo, RAYA, rellenar, tablaDe, valoresDe, type EmpresaDoc } from '@/modules/conta/crm/embudos/clientes/documento'
import { hacerPdf } from '@/modules/conta/crm/embudos/clientes/documentoPdf'
import type { Campo, TarjetaCliente } from '@/modules/conta/crm/embudos/clientes/modelo'

const CAMPOS: Campo[] = [{ clave: 'servicio', nombre: 'Servicio', tipo: 'lista', opciones: { opciones: [{ clave: 'renta', nombre: 'Renta' }] } }, { clave: 'alta', nombre: 'Fecha de alta', tipo: 'fecha', opciones: {} }]
const empresa: EmpresaDoc = { id: 'e', legal_name: 'Asesoría Inventada SL', trade_name: null, tax_id: 'B00000000', fiscal_street_type: 'Calle', fiscal_street: 'de Mentira', fiscal_number: '1', fiscal_extra: null, fiscal_postal_code: '00000', fiscal_city: 'Ciudad Inventada' }
const t = { nombre: 'Persona Inventada', correo: null, telefono: null, importeCent: 0, ficha: { nif: null, datos: { servicio: 'renta', alta: '2026-12-31' } } } as unknown as TarjetaCliente
const presupuesto = { concepto: 'Renta', importe_cent: 6050, lineas: [] }
const valores = valoresDe({ t, campos: CAMPOS, empresa, responsable: 'Ana Ficticia', presupuesto, hoy: new Date('2026-12-24T10:00:00Z') })

describe('rellenar', () => {
  it('con lo de la ficha; lo que falta, con una raya y dicho una vez', () => {
    const r = rellenar('{nombre}, NIF {nif} y {NIF}: {datos.servicio} desde el {datos.alta}, {hoy}. {empresa_direccion}', valores, CAMPOS)
    expect(r.texto).toBe(`Persona Inventada, NIF ${RAYA} y ${RAYA}: Renta desde el 31 de diciembre de 2026, 24 de diciembre de 2026. Calle de Mentira 1, 00000 Ciudad Inventada`)
    expect(r.faltan).toEqual(['NIF'])
  })
  it('el presupuesto, solo en su línea, es la tabla; sin presupuesto, falta', () => {
    expect(rellenar('A\n{presupuesto}\nEs {presupuesto}.', valores, CAMPOS).texto).toBe('A\n{presupuesto}\nEs Renta.')
    expect(rellenar('{presupuesto}', { ...valores, presupuesto: '' }, CAMPOS)).toEqual({ texto: RAYA, faltan: ['Su presupuesto, con el detalle'] })
  })
  it('un hueco que no existe se queda escrito y se avisa', () => { expect(huecosMal('{nombre} {apellido}', CAMPOS)).toEqual(['apellido']); expect(rellenar('{apellido}', valores, CAMPOS).texto).toBe('{apellido}') })
  it('las de serie no llevan huecos que no existan', () => { for (const s of DE_SERIE) expect(huecosMal(s.cuerpo, [])).toEqual([]) })
})
describe('los bloques y el PDF', () => {
  it('título, apartado, puntos, párrafos y tabla', () => {
    expect(bloquesDe('# T\n\nUno\ndos\n\n## A\n- p\n{presupuesto}\n')).toEqual([{ tipo: 'titulo', texto: 'T' }, { tipo: 'parrafo', texto: 'Uno\ndos' }, { tipo: 'apartado', texto: 'A' }, { tipo: 'punto', texto: 'p' }, { tipo: 'presupuesto' }])
    expect(tablaDe(presupuesto)).toEqual({ filas: [{ que: 'Renta', mas: '', importe: '60,50 €' }], total: '60,50 €', despues: null })
  })
  it('un PDF de verdad, de varias páginas si hace falta', async () => {
    const corto = await hacerPdf(rellenar(DE_SERIE[0].cuerpo, valores, CAMPOS).texto, presupuesto, 'Asesoría Inventada SL').text(), largo = await hacerPdf('Una línea\n\n'.repeat(200), null, 'X').text()
    expect(corto.startsWith('%PDF-')).toBe(true); expect(corto).toContain('gina 1 de 1'); expect(/gina 7 de 7/.test(largo) && !/gina 8/.test(largo)).toBe(true)
  })
  it('el nombre del archivo no lleva signos raros', () => { expect(nombreArchivo('Hoja: encargo', 'A/B')).toBe('Hoja encargo - A B.pdf') })
})
