// tests/unit/modules/conta/crm/embudos/documento.test.ts · EMB9 · Las plantillas de documento. Datos inventados.
import { describe, expect, it } from 'vitest'
import { bloquesDe, colorDeHoja, DE_SERIE, huecosMal, nombreArchivo, RAYA, rellenar, tablaDe, trabajosDe, trozosDe, valoresDe, VERDE_QBO, type EmpresaDoc, type HojaDoc, type PresupuestoDoc } from '@/modules/conta/crm/embudos/clientes/documento'
import { hacerPdf } from '@/modules/conta/crm/embudos/clientes/documentoPdf'
import type { Campo, TarjetaCliente } from '@/modules/conta/crm/embudos/clientes/modelo'

const CAMPOS: Campo[] = [{ clave: 'servicio', nombre: 'Servicio', tipo: 'lista', opciones: { opciones: [{ clave: 'renta', nombre: 'Renta' }] } }, { clave: 'alta', nombre: 'Fecha de alta', tipo: 'fecha', opciones: {} }]
const empresa: EmpresaDoc = { id: 'e', legal_name: 'Asesoría Inventada SL', trade_name: null, tax_id: 'B00000000', fiscal_street_type: 'Calle', fiscal_street: 'de Mentira', fiscal_number: '1', fiscal_extra: null, fiscal_postal_code: '00000', fiscal_city: 'Ciudad Inventada', phone: null, email: null, logo_path: null, color: null }
const t = { nombre: 'Persona Inventada', correo: null, telefono: null, importeCent: 0, ficha: { nif: null, datos: { servicio: 'renta', alta: '2026-12-31' } } } as unknown as TarjetaCliente
const presupuesto: PresupuestoDoc = { concepto: 'Renta', importe_cent: 6050, lineas: [] }
const linea = { nombre: 'Asesoría', detalle: 'IVA e IRPF', cantidad: 2, precio_cent: 5000, con_iva: false, iva: 21 as const, descuento: 10, periodo: 'mes' as const }
const conLineas: PresupuestoDoc = { concepto: 'Asesoría y Alta', importe_cent: 14890, lineas: [linea, { ...linea, nombre: 'Alta', detalle: null, cantidad: 1, precio_cent: 4000, con_iva: true, descuento: 0, periodo: 'vez' }] }
const hoja = (p: PresupuestoDoc | null): HojaDoc => ({ presupuesto: p, fecha: '24/12/2026', pie: 'Hoja de encargo de Persona Inventada', cliente: { nombre: 'Persona Inventada', nif: null, lineas: ['Calle de Mentira 2'] },
  membrete: { nombre: 'Asesoría Inventada SL', nif: 'B00000000', direccion: ['Calle de Mentira 1', '00000 Ciudad Inventada'], contacto: null, logo: null, color: VERDE_QBO, firma: { nombre: 'Ana Ficticia', documento: null, cargo: 'Administradora', imagen: null } } })
const valores = valoresDe({ t, campos: CAMPOS, empresa, responsable: 'Ana Ficticia', presupuesto, hoy: new Date('2026-12-24T10:00:00Z') })

describe('rellenar', () => {
  it('con lo de la ficha; lo que falta, con una raya y dicho una vez', () => {
    const r = rellenar('{nombre}, NIF {nif} y {NIF}: {datos.servicio} desde el {datos.alta}, {hoy}. {empresa_direccion}', valores, CAMPOS)
    expect(r.texto).toBe(`Persona Inventada, NIF ${RAYA} y ${RAYA}: Renta desde el 31 de diciembre de 2026, 24 de diciembre de 2026. Calle de Mentira 1, 00000 Ciudad Inventada`)
    expect(r.faltan).toEqual(['NIF'])
  })
  it('el presupuesto, solo en su línea, es la tabla; sin presupuesto, falta', () => {
    expect(rellenar('A\n{presupuesto}\nEs {presupuesto}.', valores, CAMPOS).texto).toBe('A\n{presupuesto}\nEs Renta.')
    expect(rellenar('{presupuesto}', { ...valores, presupuesto: '' }, CAMPOS)).toEqual({ texto: RAYA, faltan: ['Tabla del precio, con IVA y total'] })
  })
  it('un hueco que no existe se queda escrito y se avisa', () => { expect(huecosMal('{nombre} {apellido}', CAMPOS)).toEqual(['apellido']); expect(rellenar('{apellido}', valores, CAMPOS).texto).toBe('{apellido}') })
  it('las de serie no llevan huecos que no existan', () => { for (const s of DE_SERIE) expect(huecosMal(s.cuerpo, [])).toEqual([]) })
})
describe('los bloques y el PDF', () => {
  it('título, subtítulo, apartado, puntos, párrafos, tablas y piezas', () => {
    expect(bloquesDe('# T\nS\n\nUno\ndos\n\n## A\n- p\n| a | b |\n|---|---|\n| 1 | 2 |\n{presupuesto}\n{firmas}')).toEqual([{ tipo: 'titulo', texto: 'T' }, { tipo: 'subtitulo', texto: 'S' }, { tipo: 'parrafo', texto: 'Uno\ndos' }, { tipo: 'apartado', texto: 'A' }, { tipo: 'punto', texto: 'p' },
      { tipo: 'tabla', cabeza: ['a', 'b'], filas: [['1', '2']] }, { tipo: 'presupuesto' }, { tipo: 'firmas' }])
    expect(trozosDe('Al terminar, **se entrega** todo')).toEqual([{ texto: 'Al terminar, ', fuerte: false }, { texto: 'se entrega', fuerte: true }, { texto: ' todo', fuerte: false }])
  })
  it('el precio: sin IVA, el IVA y el total, que cuadran; uno sin líneas no se desglosa', () => {
    expect(tablaDe(conLineas)).toEqual({ filas: [{ que: 'Asesoría', mas: '2 × 50,00 €, 10 % de descuento', importe: '90,00 € al mes' }, { que: 'Alta', mas: '', importe: '33,06 €' }], iva: [{ que: 'IVA (21 %)', importe: '25,84 €' }], total: '148,90 €', despues: 'Incluye el primer mes. Después, 108,90 € al mes.' })
    expect(tablaDe(presupuesto)).toEqual({ filas: [{ que: 'Renta', mas: '', importe: '60,50 €' }], iva: [], total: '60,50 €', despues: null })
    expect(trabajosDe(conLineas).filas).toEqual([['Asesoría', 'IVA e IRPF'], ['Alta', 'Según lo acordado con el cliente']])
  })
  it('el color: el verde con el modelo de QBO; si no, el de la empresa si se lee en blanco', () => { expect([colorDeHoja('#2f5fe8', true), colorDeHoja('#2f5fe8', false), colorDeHoja('#ffee00', false), colorDeHoja(null, false)]).toEqual([VERDE_QBO, '#2f5fe8', VERDE_QBO, VERDE_QBO]) })
  it('un PDF de verdad, de varias páginas si hace falta', async () => {
    const paginas = async (b: Blob) => ((await b.text()).match(/\/Type \/Page\n/g) ?? []).length
    expect(await paginas(hacerPdf(rellenar(DE_SERIE[0].cuerpo, { ...valores, trabajos: 'x' }, CAMPOS).texto, hoja(conLineas)))).toBe(2)
    expect(await paginas(hacerPdf(`# T\n\n${'Una línea\n\n'.repeat(200)}`, hoja(null)))).toBeGreaterThan(4)
  })
  it('el nombre del archivo no lleva signos raros', () => { expect(nombreArchivo('Hoja: encargo', 'A/B')).toBe('Hoja encargo - A B.pdf') })
})
