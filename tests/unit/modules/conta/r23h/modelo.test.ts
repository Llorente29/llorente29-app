// tests/unit/modules/conta/r23h/modelo.test.ts
//
// R23h · «Datos de los clientes»: el resumen de arriba, la confirmación de «Aplicar los que se arreglan solos» (cuántos y
// qué cambia) y las opciones para elegir. Con datos inventados.
import { describe, expect, it } from 'vitest'
import { confirmacion, datosParaMirar, enMarcha, fuenteDeOpcion, lineaAvance, lineaResumen, opcionesDe, porcentaje, sePuedeSeguir, valorVisto, type Cliente, type Dato, type DatosClientes } from '../../../../../src/modules/conta/gestoria/r23h/modelo'
import { detalleCandidata, fallaPorFichaRepetida, lineaMovido } from '../../../../../src/modules/conta/gestoria/r23h/juntar'

const dato = (x: Partial<Dato>): Dato => ({ campo: 'nombre', ficha: null, fuentes: {}, coinciden: true, propuesta: null, fuente: null, porque: '', ojo: null, opciones: [], estado: 'bien', ...x })
const cliente = (x: Partial<Cliente>): Cliente => ({ partyId: 'p', codigo: 1, nombre: 'EMPRESA INVENTADA SL', seFactura: true, estado: 'bien', notaNombre: null, datos: [], ...x })

describe('R23h · Datos de los clientes', () => {
  it('el resumen, en palabras', () => {
    expect(lineaResumen({ total: 213, bien: 150, solos: 1, mirar: 62, datosSolos: 1, porCampo: {} }))
      .toEqual({ bien: '150 clientes bien', solos: '1 se arregla solo', mirar: '62 necesitan que lo mires' })
    expect(lineaResumen({ total: 3, bien: 1, solos: 2, mirar: 1, datosSolos: 4, porCampo: {} }).mirar).toBe('1 necesita que lo mires')
  })
  it('la confirmación dice cuántos datos, en cuántas fichas y qué cambia', () => {
    const d: DatosClientes = {
      resumen: { total: 2, bien: 0, solos: 1, mirar: 1, datosSolos: 4, porCampo: { nombre: 1, calle: 2, ciudad: 1 } },
      clientes: [
        cliente({ partyId: 'a', estado: 'solo', notaNombre: 'PERSONA INVENTADA', datos: [dato({ campo: 'nombre', estado: 'solo' }), dato({ campo: 'calle', estado: 'solo' })] }),
        cliente({ partyId: 'b', estado: 'mirar', datos: [dato({ campo: 'calle', estado: 'solo' }), dato({ campo: 'ciudad', estado: 'solo' }), dato({ campo: 'nif', estado: 'mirar' })] }),
      ],
      bitrix: { copiar: false, porque: 'apagado' },
    }
    const c = confirmacion(d)!
    expect(c.titulo).toBe('Se van a escribir 4 datos en 2 fichas de clientes')
    expect(c.lineas).toEqual(['1 nombre fiscal', '2 calles', '1 ciudad', '1 nota en Observaciones (lo de entre paréntesis del nombre de Bitrix24)'])
    expect(c.aviso).toMatch(/Lo que hay que mirar no se toca/)
    expect(confirmacion({ ...d, resumen: { ...d.resumen, datosSolos: 0 } })).toBeNull()
  })
  it('lo que hay que mirar, primero', () => {
    const c = cliente({ datos: [dato({ campo: 'nombre', estado: 'bien' }), dato({ campo: 'cp', estado: 'mirar' }), dato({ campo: 'nif', estado: 'solo' })] })
    expect(datosParaMirar(c).map((d) => d.campo)).toEqual(['cp', 'nif', 'nombre'])
  })
  it('las opciones: la propuesta, las fuentes y la ficha, sin repetir; y de dónde sale cada una', () => {
    const d = dato({ campo: 'nif', estado: 'mirar', propuesta: '00000003A', fuente: 'Cegid (el DNI)', fuentes: { bitrix: 'X0000000T', cegid: '00000003A' }, ficha: 'X0000000T', opciones: ['X0000000T', '00000003A'] })
    expect(opcionesDe(d)).toEqual([{ valor: '00000003A', de: 'Propuesta (Cegid (el DNI))' }, { valor: 'X0000000T', de: 'Opción' }])
    expect(fuenteDeOpcion(d, '00000003A')).toBe('Cegid (el DNI)')
    expect(fuenteDeOpcion(d, 'X0000000T')).toBe('Bitrix24')
    expect(valorVisto('tipo', 'company')).toBe('Sociedad')
    expect(valorVisto('tipo', 'self_employed')).toBe('Persona (autónomo)')
    expect(valorVisto('cp', null)).toBe('—')
  })
})

describe('R23h2 · el avance de aplicar en segundo plano', () => {
  it('en marcha, el tanto por ciento y la línea', () => {
    expect(enMarcha({ estado: 'en_cola' })).toBe(true)
    expect(enMarcha({ estado: 'hecho' })).toBe(false)
    expect(enMarcha(null)).toBe(false)
    expect(porcentaje({ estado: 'aplicando', fichas: 473, hechas: 473 })).toBe(100)
    expect(porcentaje({ estado: 'aplicando', fichas: 0, hechas: 0 })).toBe(0)
    expect(lineaAvance({ estado: 'en_cola', fichas: 473, datos: 2734 })).toBe('Empezando: se van a escribir 2734 datos en 473 fichas. Puedes seguir trabajando: no hace falta esperar aquí.')
    expect(lineaAvance({ estado: 'aplicando', fichas: 473, hechas: 50, escritos: 1 })).toBe('Aplicando: 50 de 473 fichas · 1 dato escrito. Puedes seguir trabajando: no hace falta esperar aquí.')
    expect(lineaAvance({ estado: 'hecho', texto: 'Aplicados 3 datos en 1 ficha.' })).toBe('Aplicados 3 datos en 1 ficha.')
    expect(sePuedeSeguir({ estado: 'fallo', fichas: 10, hechas: 5 })).toBe(true)
    expect(sePuedeSeguir({ estado: 'fallo', fichas: 10, hechas: 10 })).toBe(false)
  })
})

// R23m · «Juntar con…»: cómo se dice lo que pasa y cada candidata.
describe('R23m · juntar', () => {
  it('lo que pasa a la que queda: lo de una vez sin número; lo demás, con cuántos', () => {
    expect(lineaMovido({ que: 'el código de cliente y la forma de cobro', tabla: 'conta_cobro_cliente', n: 1 })).toBe('el código de cliente y la forma de cobro')
    expect(lineaMovido({ que: 'líneas de cuota', tabla: 'conta_linea', n: 3 })).toBe('líneas de cuota (3)')
  })
  it('cada candidata: su NIF, su código y si tiene contabilidad', () => {
    expect(detalleCandidata({ id: 'x', nombre: 'A', nif: '00000000T', codigo: 85, contabilidad: true, facturas: 17, porque: 'Tiene el mismo NIF' }))
      .toBe('NIF 00000000T · código 85 en Cegid · con contabilidad (17 facturas)')
    expect(detalleCandidata({ id: 'x', nombre: 'A', nif: null, codigo: null, contabilidad: false, facturas: 0, porque: 'Se llama parecido' })).toBe('Sin NIF')
  })
  it('el fallo de «Aplicar» que se arregla juntando', () => {
    expect(fallaPorFichaRepetida('El NIF X ya lo tiene otra ficha de Sumied: hay que juntarlas antes.')).toBe(true)
    expect(fallaPorFichaRepetida('Alguien lo ha cambiado mientras se aplicaba')).toBe(false)
  })
})
