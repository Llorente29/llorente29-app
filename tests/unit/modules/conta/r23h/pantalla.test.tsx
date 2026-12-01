// tests/unit/modules/conta/r23h/pantalla.test.tsx
//
// R23h · La pantalla «Datos de los clientes» pintada con datos inventados (T11): arriba los tres números, el botón de
// aplicar, el primer cliente que hay que mirar con lo que dice cada fuente y la propuesta, y TODOS los clientes en la
// lista (regla 7). Sin palabras de la base (nombres de tablas, «party», «tax_id»).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DatosClientes } from '@/modules/conta/gestoria/r23h/DatosClientes'
import type { DatosClientes as Datos } from '@/modules/conta/gestoria/r23h/modelo'

const datos: Datos = {
  resumen: { total: 3, bien: 1, solos: 1, mirar: 1, datosSolos: 3, porCampo: { calle: 2, ciudad: 1 } },
  clientes: [
    { partyId: 'm', codigo: 91002, nombre: 'ANA INVENTADA DOS', seFactura: true, estado: 'mirar', notaNombre: null, datos: [
      { campo: 'nif', ficha: 'X0000000T', fuentes: { bitrix: 'X0000000T', cegid: '00000003A' }, coinciden: false, propuesta: '00000003A', fuente: 'Cegid (el DNI)',
        porque: 'Una fuente tiene el NIE y la otra el DNI: confírmalo.', ojo: null, opciones: ['X0000000T', '00000003A'], estado: 'mirar' },
      { campo: 'calle', ficha: 'Calle Inventada 2, 28051 MADRID', fuentes: { bitrix: 'Calle Inventada 2, 28051 MADRID' }, coinciden: true, propuesta: 'Calle Inventada 2', fuente: 'Bitrix24',
        porque: 'La de Bitrix24, partida.', ojo: null, opciones: [], estado: 'solo' }] },
    { partyId: 's', codigo: 91001, nombre: 'EMPRESA INVENTADA UNO SL', seFactura: false, estado: 'solo', notaNombre: null, datos: [] },
    { partyId: 'b', codigo: 91003, nombre: 'LUIS INVENTADO TRES', seFactura: true, estado: 'bien', notaNombre: null, datos: [] },
  ],
  bitrix: { copiar: false, porque: 'Copiar los datos de la ficha a Bitrix24 está apagado: necesita el sí de Julio.' },
}
const nada = async () => ({ estado: 'nada' as const })
const acciones = { aplicar: nada, avance: nada, seguir: nada, guardar: async () => '', buscarCp: async () => ({ frase: '', quedan: 0 }) }

describe('R23h · la pantalla', () => {
  it('los tres números, aplicar, el cliente a mirar con sus fuentes y todos en la lista', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar />)
    expect(h).toContain('Datos de los clientes')
    expect(h).toContain('1 cliente bien · 1 se arregla solo · 1 necesita que lo mires')
    expect(h).toContain('Aplicar los que se arreglan solos')
    expect(h).toContain('Se van a escribir 3 datos en 1 ficha de cliente')
    expect(h).toContain('Cliente 1 de 1 que necesitan que lo mires')
    expect(h).toContain('Sumied propone: <b>00000003A</b> (de Cegid (el DNI))')
    expect(h).toContain('Guardar en la ficha')
    for (const n of ['ANA INVENTADA DOS', 'EMPRESA INVENTADA UNO SL', 'LUIS INVENTADO TRES']) expect(h).toContain(n)
    expect(h).toContain('necesita el sí de Julio')
    expect(h).not.toMatch(/party|tax_id|customer_fiscal|conta_/)
  })
  it('sin permiso, no hay botones que escriban', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar={false} />)
    expect(h).not.toContain('Guardar en la ficha')
    expect(h).not.toContain('>Aplicar los que se arreglan solos</button>')
  })
  it('R23h2 · mientras se aplica en segundo plano: la barra y por dónde va, sin el botón de aplicar', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar
      avanceInicial={{ estado: 'aplicando', fichas: 473, datos: 2734, hechas: 150, escritos: 870, fichasEscritas: 150, fallos: [] }} />)
    expect(h).toContain('role="progressbar"')
    expect(h).toContain('aria-valuenow="32"')
    expect(h).toContain('Aplicando: 150 de 473 fichas · 870 datos escritos.')
    expect(h).not.toContain('>Aplicar los que se arreglan solos</button>')
  })
  it('R23h2 · al acabar: cuántos y lo que no se pudo, con su porqué', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar
      avanceInicial={{ estado: 'hecho', fichas: 473, datos: 2734, hechas: 473, escritos: 2733, fichasEscritas: 473,
        texto: 'Aplicados 2733 datos en 473 fichas. 1 no se ha podido escribir: sale abajo, con el porqué.',
        fallos: [{ nombre: 'ANA INVENTADA DOS', campo: 'telefono', porque: 'Alguien lo ha cambiado mientras se aplicaba (ahora dice «+34600000000»): no se ha tocado.' }] }} />)
    expect(h).toContain('Aplicados 2733 datos en 473 fichas.')
    expect(h).toContain('Este dato no se ha escrito:')
    expect(h).toContain('ANA INVENTADA DOS · Teléfono: Alguien lo ha cambiado mientras se aplicaba')
  })
  it('R23h2 · si se paró: lo dice y deja seguir donde iba', () => {
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={acciones} alCambiar={() => undefined} puedeCambiar
      avanceInicial={{ estado: 'fallo', fichas: 473, datos: 2734, hechas: 100, escritos: 580, fichasEscritas: 100, fallos: [],
        texto: 'Se ha parado: el servidor ha cortado la tanda dos veces. Lo aplicado hasta aquí se queda (580 datos en 100 fichas). Pulsa «Seguir aplicando».' }} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Seguir aplicando</button>')
    expect(h).not.toContain('>Aplicar los que se arreglan solos</button>')
  })
  it('R23m · «Juntar con…» en la ficha (administrador o encargado), y el NIF que no se pudo escribir lleva a ella', () => {
    const juntar = { buscar: async () => [], ver: async () => ({}), juntar: async () => ({}), deshacer: async () => '' }
    const h = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={{ ...acciones, juntar }} alCambiar={() => undefined} puedeCambiar
      avanceInicial={{ estado: 'hecho', fichas: 3, datos: 3, hechas: 3, escritos: 2, fichasEscritas: 2, texto: 'Aplicados 2 datos en 2 fichas.',
        fallos: [{ partyId: 'm', nombre: 'ANA INVENTADA DOS', campo: 'nif', porque: 'El NIF 00000003A ya lo tiene otra ficha de Sumied: hay que juntarlas antes.' }] }} />)
    expect(h).toContain('¿Es el mismo cliente que otra ficha?')
    expect(h).toContain('Juntar con la otra ficha</button>')
    expect(h).toContain('Busca la otra ficha por nombre o NIF')
    const sin = renderToStaticMarkup(<DatosClientes empresa="Gestoría de Prueba, S.L." datos={datos} acciones={{ ...acciones, juntar }} alCambiar={() => undefined} puedeCambiar={false} />)
    expect(sin).not.toContain('¿Es el mismo cliente que otra ficha?')
  })
})
