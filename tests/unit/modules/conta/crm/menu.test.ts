// CRM07 · El CRM en el menú: solo para quien lo tiene encendido en su perfil, en los dos marcos, con el nombre de MARCA_CRM.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { crmContratado, crmSale, MARCA_CRM, PAGINAS_CRM, PAGINAS_CRM_EN_MENU, crmDeLaDireccion, crmQueVale } from '@/modules/conta/crm/menu'
import { loQueSeVe } from '@/modules/conta/crm/contrato/contrato'
import { dondeEsta, productosVisibles, pestanasVisibles, type Contexto } from '@/modules/conta/esqueleto/productos'
import { cintaVisible, MODULOS, modulosVisibles, sitioDe } from '@/modules/conta/nucleo/mapa'

const NADA: Contexto = { hosteleria: false, diez: false, interruptores: new Set() }
const TODO: Contexto = {
  hosteleria: true, gestoria: true, diez: true, asesoria: true, demo: true, solo: false,
  interruptores: new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos']),
}

describe('CRM07 · el interruptor de la persona', () => {
  it('la dirección manda, luego el perfil, luego el navegador', () => {
    expect(crmQueVale({ direccion: null, perfil: null, navegador: null })).toBeNull()
    expect(crmQueVale({ direccion: null, perfil: 'encendido', navegador: 'apagado' })).toBe('encendido')
    expect(crmQueVale({ direccion: 'apagado', perfil: 'encendido', navegador: null })).toBe('apagado')
    expect(crmQueVale({ direccion: null, perfil: null, navegador: 'encendido' })).toBe('encendido')
    // Lo que no se entiende, como si no estuviera.
    expect(crmQueVale({ direccion: 'si', perfil: true, navegador: 1 })).toBeNull()
  })
  it('la dirección: ?crm=encendido / ?crm=apagado; lo demás no dice nada', () => {
    expect(crmDeLaDireccion('?crm=encendido')).toBe('encendido')
    expect(crmDeLaDireccion('?vista=motor&crm=apagado')).toBe('apagado')
    expect(crmDeLaDireccion('?crm=1')).toBeNull()
    expect(crmDeLaDireccion('')).toBeNull()
  })
})

describe('El CRM se contrata por cuenta', () => {
  it('manda el interruptor de la cuenta; sin fila, encendido solo en un despacho', () => {
    expect([crmContratado(null, true), crmContratado(null, false)]).toEqual([true, false])
    expect([crmContratado(false, true), crmContratado(true, false)]).toEqual([false, true])
  })
  it('la persona lo puede quitar de su menú, pero no encender sin contratar', () => {
    expect(crmSale({ contratado: true, persona: null })).toBe(true)
    expect(crmSale({ contratado: true, persona: 'apagado' })).toBe(false)
    expect(crmSale({ contratado: false, persona: 'encendido' })).toBe(false)
  })
  it('si es lo único contratado, sale siempre', () => {
    expect(crmSale({ contratado: true, persona: 'apagado', soloCrm: true })).toBe(true)
  })
  it('sin contratar, las pantallas del CRM enseñan el aviso; mientras no se sabe, no', () => {
    expect(loQueSeVe('crm', '/conta/crm/tareas', { contratado: false, soloCrm: false })).toBe('sin-crm')
    expect(loQueSeVe('crm', '/conta/crm/tareas', { contratado: true, soloCrm: false })).toBe('pantalla')
    expect(loQueSeVe('crm', '/conta/crm/tareas', null)).toBe('pantalla')
    expect(loQueSeVe('conta', '/conta/libros/diario', { contratado: false, soloCrm: false })).toBe('pantalla')
  })
  it('con solo el CRM: la entrada es Hoy, los Ajustes se abren y la contabilidad no', () => {
    const solo = { contratado: true, soloCrm: true }
    expect(loQueSeVe('conta', '/conta/inicio', solo)).toBe('hoy')
    expect(loQueSeVe('conta', '/conta/ajustes/empresa', solo)).toBe('pantalla')
    expect(loQueSeVe('conta', '/conta/libros/diario', solo)).toBe('sin-conta')
    expect(loQueSeVe('crm', '/conta/crm/hoy', solo)).toBe('pantalla')
  })
})

describe('CRM07 · nadie más lo ve', () => {
  it('sin el interruptor, ni en la barra de hoy ni en el núcleo, aunque la cuenta lo tenga todo', () => {
    for (const ctx of [NADA, TODO]) {
      expect(productosVisibles(ctx).map((p) => p.id)).not.toContain('crm')
      expect(modulosVisibles(ctx).map((m) => m.id)).not.toContain('crm')
    }
  })
  it('CRM11 · la pantalla de prueba del motor no sale en ningún menú, pero sigue montada', () => {
    expect(PAGINAS_CRM_EN_MENU.map((x) => x.id)).not.toContain('motor')
    expect(PAGINAS_CRM.map((x) => x.id)).toContain('motor')
  })
  it('con el interruptor, en los dos, con sus páginas', () => {
    const conCrm = { ...NADA, crm: true }
    const producto = productosVisibles(conCrm).find((p) => p.id === 'crm')
    expect(producto?.etiqueta).toBe(MARCA_CRM.nombre)
    expect(pestanasVisibles(producto!, conCrm).map((t) => t.etiqueta)).toEqual(PAGINAS_CRM_EN_MENU.map((x) => x.etiqueta))
    const modulo = modulosVisibles(conCrm).find((m) => m.id === 'crm')
    expect(modulo?.etiqueta).toBe(MARCA_CRM.nombre)
    expect(cintaVisible(modulo!, conCrm).flatMap((p) => p.grupos.flatMap((g) => g.botones.map((x) => x.etiqueta)))).toEqual(PAGINAS_CRM_EN_MENU.map((x) => x.etiqueta))
  })
})

describe('CRM07 · cada página lleva a una pantalla que existe', () => {
  const rutas = readFileSync('src/modules/conta/module.tsx', 'utf8')
  it('cada ruta del menú está montada en module.tsx', () => {
    for (const x of PAGINAS_CRM) expect(rutas, x.ruta).toContain(`path: '${x.ruta.split('?')[0]}'`)
  })
  it('al entrar por la dirección se marca la suya, en los dos marcos', () => {
    for (const [dir, id] of [['crm/hoy', 'hoy'], ['crm', 'bandeja'], ['crm/clientes', 'clientes'], ['crm/tareas', 'tareas'], ['crm/informes', 'informes'], ['crm/equipo', 'equipo'], ['crm/copia-bitrix', 'copiaBitrix']] as const) {
      expect(dondeEsta(`/conta/${dir}`)?.pestana?.id, dir).toBe(`crm.${id}`)
      const s = sitioDe(dir)
      expect(s?.tipo === 'cinta' && [s.modulo.id, s.boton.id], dir).toEqual(['crm', `crm.${id}`])
    }
    expect(MODULOS.filter((m) => m.id === 'crm')).toHaveLength(1)
  })
})
