// tests/unit/modules/conta/crm/copiaBitrix.test.ts
//
// CRM05 · La copia de Bitrix24 (encargo 4, paso 1): qué se pide, cómo se normaliza, cómo avanza el cursor, que nunca
// se llama a nada que escriba en Bitrix24 y la frase de «Estado de la copia». Datos inventados (T11).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  METODOS_DE_LECTURA, camposQueSePiden, campoNifDelMapa, cierreDe, cursorNuevo, etapaDe, filasDe, fuenteDeProceso, FUENTES_FIJAS,
  normalizar, peticionDeCambios,
} from '../../../../../supabase/functions/conta-crm-bitrix-copia/copia'
import { semaforo, type EstadoCopia } from '@/modules/conta/crm/copia/modelo'

const fuente = (tipo: string) => FUENTES_FIJAS.find((f) => f.tipo === tipo)!

describe('solo lectura de Bitrix24', () => {
  it('la lista de métodos solo tiene lecturas', () => {
    for (const m of METODOS_DE_LECTURA) expect(m).toMatch(/\.(fields|list|get)$/)
  })
  it('ningún fichero de la función nombra un método que escriba', () => {
    const dir = join(__dirname, '../../../../../supabase/functions/conta-crm-bitrix-copia')
    for (const f of readdirSync(dir)) {
      const t = readFileSync(join(dir, f), 'utf8')
      expect(t, f).not.toMatch(/['"`](crm|tasks|user|event|im|disk|bizproc)\.[a-z.]*\.?(add|update|delete|set|bind|unbind|start|send|complete|fields\.set)['"`]/i)
      expect(t, f).not.toMatch(/escribir_ref/)
    }
  })
})

describe('qué se pide', () => {
  it('nunca los campos sensibles', () => {
    const r = camposQueSePiden({
      TITLE: { type: 'string', title: 'Nombre' },
      UF_CRM_1: { type: 'string', formLabel: 'Clave Certificado Digital' },
      UF_CRM_2: { type: 'file', formLabel: 'Certificado' },
      BANKING_DETAILS: { type: 'string', title: 'Detalles' },
      UF_CRM_3: { type: 'string', formLabel: 'Tipo de cliente' },
    })
    expect(r.select).toEqual(['TITLE', 'UF_CRM_3'])
    expect(r.fuera).toEqual(['UF_CRM_1', 'UF_CRM_2', 'BANKING_DETAILS'])
  })
  it('los cambios desde el cursor, en orden de modificación', () => {
    expect(peticionDeCambios(fuente('deal'), ['ID'], '2026-12-11T10:00:00+01:00', 50)).toEqual({
      metodo: 'crm.deal.list', cuerpo: { select: ['ID'], filter: { '>=DATE_MODIFY': '2026-12-11T10:00:00+01:00' }, order: { DATE_MODIFY: 'ASC', ID: 'ASC' }, start: 50 } })
    const p = fuenteDeProceso({ entityTypeId: 1032, title: 'Rentas' }, 0)
    expect(peticionDeCambios(p, ['id'], null, 0)).toEqual({
      metodo: 'crm.item.list', cuerpo: { entityTypeId: 1032, select: ['id'], filter: {}, order: { updatedTime: 'ASC', id: 'ASC' }, start: 0 } })
  })
})

describe('normalizar', () => {
  it('una negociación de un embudo', () => {
    const r = normalizar(fuente('deal'), {
      ID: '77', TITLE: 'Renta 2025 – Cliente Inventado', CATEGORY_ID: '3', STAGE_ID: 'C3:NEW', ASSIGNED_BY_ID: '9', OPPORTUNITY: '78.65',
      DATE_CREATE: '2026-04-02T10:00:00+02:00', DATE_MODIFY: '2026-04-03T10:00:00+02:00', COMMENTS: '', UF_CRM_X: null,
    }, 'portal.ejemplo.es', null)
    expect(r).toEqual({ id: '77', modificado: '2026-04-03T10:00:00+02:00',
      n: { titulo: 'Renta 2025 – Cliente Inventado', categoria: '3', etapa: 'deal:C3:NEW', responsable: '9', importe: 78.65,
           url: 'https://portal.ejemplo.es/crm/deal/details/77/', creado: '2026-04-02T10:00:00+02:00' },
      datos: { ID: '77', TITLE: 'Renta 2025 – Cliente Inventado', CATEGORY_ID: '3', STAGE_ID: 'C3:NEW', ASSIGNED_BY_ID: '9', OPPORTUNITY: '78.65',
               DATE_CREATE: '2026-04-02T10:00:00+02:00', DATE_MODIFY: '2026-04-03T10:00:00+02:00' } })
  })
  it('un contacto: nombre, teléfono, correo en minúsculas y NIF del mapa', () => {
    const r = normalizar(fuente('contact'), { ID: '5', NAME: 'Ana', LAST_NAME: 'Prueba', PHONE: [{ VALUE: '' }, { VALUE: '+34600000000' }],
      EMAIL: [{ VALUE: 'Ana@Ejemplo.ES' }], UF_NIF: '00000000-t', DATE_MODIFY: '2026-12-01T00:00:00+01:00' }, 'p.es', 'UF_NIF')
    expect(r.n).toMatchObject({ titulo: 'Ana Prueba', telefono: '+34600000000', correo: 'ana@ejemplo.es', nif: '00000000T' })
    expect(r.n.categoria).toBeUndefined()
  })
  it('un prospecto va al embudo único de prospectos', () => {
    expect(normalizar(fuente('lead'), { ID: '1', TITLE: 'X', STATUS_ID: 'NEW' }, 'p.es', null).n).toMatchObject({ categoria: '0', etapa: 'lead:NEW' })
  })
  it('un elemento de un proceso inteligente', () => {
    const p = fuenteDeProceso({ entityTypeId: 1032, title: 'Rentas' }, 0)
    const r = normalizar(p, { id: 8, title: 'Renta', categoryId: 12, stageId: 'DT1032_12:NEW', assignedById: 3, updatedTime: '2026-12-01T00:00:00+01:00' }, 'p.es', null)
    expect(r.id).toBe('8')
    expect(r.n).toMatchObject({ categoria: '12', etapa: 't1032:DT1032_12:NEW', responsable: '3', url: 'https://p.es/crm/type/1032/details/8/' })
  })
  it('filas de las dos formas de respuesta', () => {
    expect(filasDe({ result: [{ ID: 1 }] })).toHaveLength(1)
    expect(filasDe({ result: { items: [{ id: 1 }, { id: 2 }] } })).toHaveLength(2)
    expect(filasDe(null)).toEqual([])
  })
})

describe('etapas y cursor', () => {
  it('qué etapa es cada lista de estados', () => {
    expect(etapaDe('STATUS')).toEqual({ tipo: 'lead', categoria: '0' })
    expect(etapaDe('DEAL_STAGE')).toEqual({ tipo: 'deal', categoria: '0' })
    expect(etapaDe('DEAL_STAGE_7')).toEqual({ tipo: 'deal', categoria: '7' })
    expect(etapaDe('DYNAMIC_1032_STAGE_12')).toEqual({ tipo: 't1032', categoria: '12' })
    expect(etapaDe('SOURCE')).toBeNull()
    expect([cierreDe('S'), cierreDe('F'), cierreDe(null)]).toEqual(['ganado', 'perdido', null])
  })
  it('el cursor solo avanza', () => {
    expect(cursorNuevo(null, [])).toBeNull()
    expect(cursorNuevo('2026-12-01T10:00:00+01:00', ['2026-12-01T09:00:00+01:00', null, '2026-12-01T11:00:00+01:00'])).toBe('2026-12-01T11:00:00+01:00')
    expect(cursorNuevo('2026-12-01T10:00:00+01:00', ['2026-12-01T09:00:00+01:00'])).toBe('2026-12-01T10:00:00+01:00')
  })
  it('el campo NIF de los dos mapas de la conexión', () => {
    expect(campoNifDelMapa({ campos: [{ codigo: 'UF_A', campo: 'nombre' }, { codigo: 'UF_N', campo: 'nif' }] })).toBe('UF_N')
    expect(campoNifDelMapa({ nif: 'UF_C' })).toBe('UF_C')
    expect(campoNifDelMapa(null)).toBeNull()
  })
})

describe('Estado de la copia: la frase', () => {
  const base: EstadoCopia = { conectada: true, portal: 'p.es', copia: null, tipos: [], embudos: 0, usuarios: 0, sin_usuario: [], revisar: [] }
  const ahora = Date.parse('2026-12-11T19:00:00Z')
  const copia = (x: Partial<NonNullable<EstadoCopia['copia']>>) => ({ ...base, copia: { encendida: true, encendida_at: null, encendida_por_name: null,
    carga_inicial_at: '2026-12-11T18:00:00Z', ultima_pasada_at: '2026-12-11T18:57:00Z', ultima_pasada: null, ultimo_error: null, ultimo_error_at: null, ...x } })
  it('sin conexión, apagada, al día, atrasada y con fallo', () => {
    expect(semaforo({ ...base, conectada: false }, ahora).color).toBe('gris')
    expect(semaforo(base, ahora).frase).toMatch(/apagada/)
    expect(semaforo(copia({}), ahora)).toEqual({ color: 'verde', frase: 'Al día: última pasada hace 3 min.' })
    expect(semaforo(copia({ ultima_pasada_at: '2026-12-11T18:30:00Z' }), ahora).frase).toBe('La copia lleva 30 minutos sin ponerse al día.')
    expect(semaforo(copia({ ultimo_error: 'Bitrix24 ha contestado 500.', ultimo_error_at: '2026-12-11T18:57:00Z' }), ahora).color).toBe('rojo')
    expect(semaforo(copia({ carga_inicial_at: null }), ahora).color).toBe('ambar')
  })
})

describe('sin permiso para la configuración del CRM', () => {
  it('los procesos y los embudos salen de las etapas', async () => {
    const { procesosDeEstados, categoriasDeEtapas } = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    expect(procesosDeEstados(['STATUS', 'DEAL_STAGE_3', 'DYNAMIC_1032_STAGE_12', 'DYNAMIC_1032_STAGE_14', 'DYNAMIC_180_STAGE_5', 'SOURCE'])).toEqual([180, 1032])
    expect(categoriasDeEtapas('deal', [{ tipo: 'deal', categoria: '3' }, { tipo: 'deal', categoria: '0' }, { tipo: 'deal', categoria: '3' }, { tipo: 'lead', categoria: '0' }]))
      .toEqual([{ id: '0', nombre: 'General', orden: 0 }, { id: '3', nombre: 'Embudo 3', orden: 1 }])
  })
  it('la frase lo dice y no se queda en verde', async () => {
    const { semaforo } = await import('@/modules/conta/crm/copia/modelo')
    const e: EstadoCopia = { conectada: true, portal: 'p.es', tipos: [], embudos: 0, usuarios: 0, sin_usuario: [], revisar: [], copia: { encendida: true,
      encendida_at: null, encendida_por_name: null, carga_inicial_at: '2026-12-11T18:00:00Z', ultima_pasada_at: '2026-12-11T18:58:00Z',
      ultima_pasada: { avisos: ['usuarios (user.get): la clave de Bitrix24 no tiene permiso'] }, ultimo_error: null, ultimo_error_at: null } }
    expect(semaforo(e, Date.parse('2026-12-11T19:00:00Z'))).toEqual({ color: 'ambar',
      frase: 'Al día con lo que se puede leer (última pasada hace 2 min), pero a la clave de Bitrix24 le faltan permisos para una cosa: abajo, cuáles.' })
  })
})

describe('CRM06 · conversaciones de los canales abiertos', () => {
  it('sesión → ficha copiada, teléfono sin «+» y nombre', async () => {
    const { chatDeSesion, peticionDeSesiones } = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    expect(chatDeSesion({ ASSOCIATED_ENTITY_ID: '55', OWNER_TYPE_ID: '3', OWNER_ID: '12', SUBJECT: 'WhatsApp', LAST_UPDATED: '2026-12-12T10:00:00+01:00',
      COMMUNICATIONS: [{ TYPE: 'PHONE', VALUE: '+34 600 000 000', ENTITY_SETTINGS: { NAME: 'Cliente Inventado' } }] }))
      .toEqual({ sesion: '55', ficha: 'contact:12', contacto: '34600000000', nombre: 'Cliente Inventado', modificado: '2026-12-12T10:00:00+01:00', responsable: null })
    expect(chatDeSesion({ ASSOCIATED_ENTITY_ID: '56', OWNER_TYPE_ID: '1032', OWNER_ID: '7' }).ficha).toBe('t1032:7')
    expect(peticionDeSesiones(null, 0).cuerpo.filter).toEqual({ PROVIDER_ID: 'IMOPENLINES_SESSION' })
  })
  it('CRM09 · quién la lleva, y hacia atrás de la más reciente a la más antigua', async () => {
    const { chatDeSesion, peticionDeSesionesAtras, cursorAtras, ahoraBitrix } = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    expect(chatDeSesion({ ASSOCIATED_ENTITY_ID: '57', RESPONSIBLE_ID: '2736' }).responsable).toBe('2736')
    expect(chatDeSesion({ ASSOCIATED_ENTITY_ID: '58', RESPONSIBLE_ID: '0' }).responsable).toBeNull()
    const p = peticionDeSesionesAtras('2026-12-12T19:00:00+00:00', 50)
    expect(p.metodo).toBe('crm.activity.list')
    expect(p.cuerpo).toMatchObject({ filter: { PROVIDER_ID: 'IMOPENLINES_SESSION', '<=LAST_UPDATED': '2026-12-12T19:00:00+00:00' }, order: { LAST_UPDATED: 'DESC', ID: 'DESC' }, start: 50 })
    expect((p.cuerpo.select as string[])).toContain('RESPONSIBLE_ID')
    expect(cursorAtras('2026-12-12T19:00:00+00:00', ['2026-12-01T10:00:00+01:00', null, '2026-12-05T10:00:00+01:00'])).toBe('2026-12-01T10:00:00+01:00')
    expect(ahoraBitrix(new Date('2026-12-12T19:30:00.123Z'))).toBe('2026-12-12T19:30:00+00:00')
  })
  it('historial → entrada del cliente, salida del trabajador; sin los del sistema', async () => {
    const { mensajesDeHistorial } = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    expect(mensajesDeHistorial({ result: {
      message: { 1: { id: 1, author_id: 900, text: 'Hola, [b]mi renta[/b]', date: '2026-12-12T10:00:00+01:00' },
                 2: { id: 2, author_id: 0, text: 'Sesión iniciada', date: '2026-12-12T10:00:01+01:00' },
                 3: { id: 3, author_id: 5, text: 'Buenos días[br]Te ayudo', date: '2026-12-12T10:01:00+01:00' } },
      users: { 900: { connector: true }, 5: { connector: false } } } })).toEqual([
      { id: '1', direccion: 'entrada', texto: 'Hola, mi renta', momento: '2026-12-12T10:00:00+01:00' },
      { id: '3', direccion: 'salida', texto: 'Buenos días\nTe ayudo', momento: '2026-12-12T10:01:00+01:00' },
    ])
  })
})

describe('CRM07 · líneas de producto y definición de los campos', () => {
  it('pide las líneas de varias negociaciones o de una, siempre de negociaciones (D)', async () => {
    const c = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    expect(c.peticionDeProductos(['10', '11'], 0)).toEqual({ metodo: 'crm.item.productrow.list',
      cuerpo: { filter: { '=ownerType': 'D', '@ownerId': [10, 11] }, order: { id: 'ASC' }, start: 0 } })
    expect(c.peticionDeProductosDeUna('12', 50).cuerpo).toEqual({ filter: { '=ownerType': 'D', '=ownerId': 12 }, order: { id: 'ASC' }, start: 50 })
    expect(c.filasDe({ result: { productRows: [{ id: 1 }] } })).toEqual([{ id: 1 }])
  })
  it('agrupa por negociación, en orden, y deja constancia de las que no tienen líneas', async () => {
    const c = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    const lineas = [
      { id: 7, ownerId: 10, productId: 76, productName: 'Alta de autónomo', price: '48.40', quantity: '1', taxRate: '21', taxIncluded: 'Y', discountSum: '0', sort: 20 },
      { id: 6, ownerId: 10, productId: 0, productName: 'Línea a mano', price: 10, quantity: 2, taxRate: null, taxIncluded: 'N', sort: 10 },
    ]
    expect(c.lineasDeLasPedidas(['10', '11'], lineas)).toBe(true)
    expect(c.lineasDeLasPedidas(['11'], lineas)).toBe(false)
    const filas = c.productosPorNegociacion([{ id: '10', huella: 'h10' }, { id: '11', huella: 'h11' }], lineas)
    expect(filas[0]).toEqual({ id: 'deal:10', n: { huella_ficha: 'h10', lineas: 2 }, datos: { lineas: [
      { id: '6', producto_id: null, nombre: 'Línea a mano', precio: 10, cantidad: 2, iva: null, iva_incluido: false, descuento: 0, orden: 10 },
      { id: '7', producto_id: '76', nombre: 'Alta de autónomo', precio: 48.4, cantidad: 1, iva: 21, iva_incluido: true, descuento: 0, orden: 20 },
    ] } })
    expect(filas[1]).toEqual({ id: 'deal:11', n: { huella_ficha: 'h11', lineas: 0 }, datos: { lineas: [] } })
  })
  it('guarda la definición de los campos con etiquetas, opciones y a qué apuntan los enlaces, sin los sensibles', async () => {
    const c = await import('../../../../../supabase/functions/conta-crm-bitrix-copia/copia')
    const d = c.camposParaGuardar({
      TITLE: { type: 'string', title: 'Nombre' },
      UF_CRM_1: { type: 'crm', title: 'UF_CRM_1', formLabel: 'Prospecto', settings: { LEAD: 'Y', CONTACT: 'N' } },
      UF_CRM_2: { type: 'crm', listLabel: 'Renta', settings: { DYNAMIC_1032: 'Y', COMPANY: 'Y' }, isMultiple: true },
      UF_CRM_3: { type: 'enumeration', formLabel: 'Tipo', items: [{ ID: '5', VALUE: 'Alta' }] },
      UF_CRM_4: { type: 'string', formLabel: 'Contraseña de la sede' },
    })
    expect(d.TITLE).toEqual({ etiqueta: 'Nombre', tipo: 'string', multiple: false })
    expect(d.UF_CRM_1).toEqual({ etiqueta: 'Prospecto', tipo: 'crm', multiple: false, enlaza: ['lead'] })
    expect(d.UF_CRM_2.enlaza).toEqual(['t1032', 'company'])
    expect(d.UF_CRM_2.multiple).toBe(true)
    expect(d.UF_CRM_3.opciones).toEqual([{ id: '5', valor: 'Alta' }])
    expect(d.UF_CRM_4).toBeUndefined()
  })
})
