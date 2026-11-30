// BQ1 (30/11) · Usuarios de Bitrix24 bloqueados en la pestaña de Sumied: la regla (bloqueado → nada; no bloqueado →
// igual que antes), lo que recibe y ve el bloqueado (nada que nombre Sumied ni diga por qué) y que la función mira el
// bloqueo en todos los pasos ANTES de leer nada de la base de la cuenta.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { correoDelIntento, decidirBloqueo, necesitaInterruptor, NO_DISPONIBLE, pasoDelIntento, puedeLlamar } from '../../../../../supabase/functions/conta-bitrix-pestana/puro'
import { FRASE_DE, tituloDeEstado } from '@/publicas/bitrixPestanaModelo'

const INDEX = readFileSync('supabase/functions/conta-bitrix-pestana/index.ts', 'utf8')
const cuerpoDe = (nombre: string) => {
  const i = INDEX.indexOf(`async function ${nombre}(`)
  expect(i, nombre).toBeGreaterThan(-1)
  const j = INDEX.indexOf('\n}\n', i)
  return INDEX.slice(i, j)
}

describe('BQ1 · la regla', () => {
  it('bloqueado → nada; y si la base dice que toca, el aviso', () => {
    expect(decidirBloqueo({ data: { bloqueado: true, intento: 9, avisar: false }, error: null })).toEqual({ hacer: 'bloqueado', aviso: null })
    expect(decidirBloqueo({ data: { bloqueado: true, intento: 9, avisar: true, para: 'aviso@ejemplo.test' }, error: null }))
      .toEqual({ hacer: 'bloqueado', aviso: { intento: 9, para: 'aviso@ejemplo.test' } })
  })
  it('no bloqueado → sigue, igual que antes', () => {
    expect(decidirBloqueo({ data: { bloqueado: false }, error: null })).toEqual({ hacer: 'sigue' })
  })
  it('si no se ha podido preguntar, tampoco se enseña nada (y no se avisa)', () => {
    const nada = { hacer: 'bloqueado', aviso: null }
    expect(decidirBloqueo(null)).toEqual(nada)
    expect(decidirBloqueo({ data: null, error: { message: 'x' } })).toEqual(nada)
    expect(decidirBloqueo({ data: { bloqueado: false }, error: { message: 'x' } })).toEqual(nada)
    expect(decidirBloqueo({ data: null, error: null })).toEqual(nada)
    expect(decidirBloqueo({ data: false, error: null })).toEqual(nada)
    expect(decidirBloqueo({ data: { bloqueado: 'false' }, error: null })).toEqual(nada)
  })
  it('un aviso sin intento o sin una dirección que valga no sale', () => {
    expect(decidirBloqueo({ data: { bloqueado: true, avisar: true, para: 'aviso@ejemplo.test' }, error: null })).toEqual({ hacer: 'bloqueado', aviso: null })
    expect(decidirBloqueo({ data: { bloqueado: true, intento: 3, avisar: true, para: 'no es un correo' }, error: null })).toEqual({ hacer: 'bloqueado', aviso: null })
  })
  it('el paso que se apunta es limpio: letras y «_», nada de lo que mande la página', () => {
    expect(pasoDelIntento({ paso: 'leer' })).toBe('leer')
    expect(pasoDelIntento({ paso: 'hacer', accion: 'suelto' })).toBe('hacer_suelto')
    expect(pasoDelIntento({ paso: "leer'; drop table x;--", accion: 7 })).toBe('leerdroptablex')
    expect(pasoDelIntento({})).toBe('otro')
    expect(pasoDelIntento({ paso: 'x'.repeat(100), accion: 'y'.repeat(100) }).length).toBeLessThanOrEqual(40)
  })
})

describe('BQ1 · lo que recibe y ve un usuario bloqueado', () => {
  it('un estado y «No disponible»: ni datos, ni Sumied, ni por qué', () => {
    expect(NO_DISPONIBLE).toEqual({ estado: 'no_disponible', frase: 'No disponible' })
    expect(Object.keys(NO_DISPONIBLE).sort()).toEqual(['estado', 'frase'])
    expect(JSON.stringify(NO_DISPONIBLE)).not.toMatch(/sumied|bitrix|bloque|julio|permiso|acceso|administra/i)
  })
  it('la pantalla dice lo mismo, sin título que nombre Sumied', () => {
    expect(FRASE_DE.no_disponible).toBe('No disponible')
    expect(tituloDeEstado('no_disponible')).toBe('No disponible')
  })
  it('la pestaña vacía no lleva logo ni nombre, tampoco mientras carga', () => {
    const js = readFileSync('src/publicas/bitrixPestana.ts', 'utf8')
    const pintar = js.slice(js.indexOf('function pintarNoDisponible'), js.indexOf('\n}\n', js.indexOf('function pintarNoDisponible')))
    expect(pintar).toContain("'No disponible'")
    expect(pintar).not.toMatch(/cabeza\(|Sumied'|logo/)
    const html = readFileSync('bitrix-pestana.html', 'utf8')
    const marco = html.slice(html.indexOf('<div class="marco"'), html.indexOf('</body>'))
    expect(marco).not.toMatch(/>\s*Sumied\s*</)
    expect(marco).not.toContain('class="logo"')
  })
})

describe('BQ1 · el correo de aviso', () => {
  const c = correoDelIntento({ portal: 'crm.asesoriaqbo.es', usuario: '547', cuando: '30/11/2026 a las 17:05', tipo: 'empresa', id: '1495', paso: 'hacer_suelto' })
  it('con el asunto pedido', () => {
    expect(c.asunto).toBe('Sumied · intento de acceso bloqueado desde Bitrix24')
  })
  it('con portal, usuario, fecha y hora de Madrid y ficha', () => {
    for (const t of [c.texto, c.html]) {
      expect(t).toContain('crm.asesoriaqbo.es')
      expect(t).toContain('número 547')
      expect(t).toContain('30/11/2026 a las 17:05 (hora de Madrid)')
      expect(t).toContain('empresa 1495')
      expect(t).toContain('hacer suelto')
    }
  })
  it('el html no deja pasar etiquetas', () => {
    const raro = correoDelIntento({ portal: '<b>x</b>', usuario: '1', cuando: 'hoy', tipo: 'contacto', id: '7', paso: 'leer' })
    expect(raro.html).not.toContain('<b>x</b>')
    expect(raro.html).toContain('contacto 7')
  })
  it('la dirección no está en el código de la función: la da la base', () => {
    expect(INDEX).not.toMatch(/@idasal|jgcolon/)
    expect(cuerpoDe('bloqueado')).toContain('d.aviso.para')
  })
})

describe('BQ1 · la función mira el bloqueo antes de leer nada', () => {
  it('quienMira pregunta por el bloqueo nada más saber quién es, antes de dar paso', () => {
    const q = cuerpoDe('quienMira')
    const bloqueo = q.indexOf('await bloqueado(')
    expect(bloqueo).toBeGreaterThan(q.indexOf('personaDeBitrix(yo)'))
    expect(bloqueo).toBeLessThan(q.indexOf('porqueApp('))
    expect(bloqueo).toBeLessThan(q.indexOf('return { ok: true'))
    expect(q).toContain('json(200, NO_DISPONIBLE)')
    expect(q).not.toMatch(/\.rpc\(/)
  })
  it('todos los pasos que leen o escriben la cuenta empiezan por quienMira', () => {
    for (const paso of ['leer', 'portal', 'anadir', 'invitar', 'contestar', 'suelto', 'devuelto', 'hacer', 'deshacer']) {
      const c = cuerpoDe(paso)
      const primera = c.split('\n')[1].trim()
      expect(primera, paso).toMatch(/^const m = await quienMira\(cuerpo(, true)?\)$/)
      expect(c.split('\n')[2].trim(), paso).toBe('if (!m.ok) return m.respuesta')
    }
  })
  it('los únicos pasos sin quienMira son los de antes: abrir, instalar (sin datos de la cuenta) y la red (solo el servidor)', () => {
    const despacho = INDEX.slice(INDEX.indexOf('Deno.serve('))
    const pasos = [...despacho.matchAll(/cuerpo\?\.paso === '([a-z]+)'[^\n]*return await ([a-z]+)\(/g)].map((m) => m[2])
    expect(new Set(pasos)).toEqual(new Set(['leer', 'red', 'devuelto', 'suelto', 'anadir', 'invitar', 'contestar', 'hacer', 'portal', 'deshacer']))
    expect(cuerpoDe('red')).toContain("req.headers.get('x-sumied-red') !== clave")
  })
  it('comprobar quién mira (app.info, user.current) no lee el interruptor de la base', () => {
    expect(necesitaInterruptor('app.info')).toBe(false)
    expect(necesitaInterruptor('user.current')).toBe(false)
    expect(necesitaInterruptor('placement.bind')).toBe(false)
    expect(necesitaInterruptor('crm.company.update')).toBe(true)
    expect(necesitaInterruptor('crm.timeline.comment.add')).toBe(true)
  })
  it('la guarda de escribir sigue igual que antes', () => {
    const portal = 'crm.asesoriaqbo.es'
    expect(puedeLlamar({ portal, metodo: 'user.current', cuerpo: {}, actualizar: false })).toEqual({ ok: true })
    expect(puedeLlamar({ portal, metodo: 'placement.bind', cuerpo: {}, actualizar: false })).toEqual({ ok: true })
    expect(puedeLlamar({ portal, metodo: 'crm.company.update', cuerpo: { id: '1495' }, actualizar: false }).ok).toBe(false)
    expect(puedeLlamar({ portal, metodo: 'crm.company.update', cuerpo: { id: '1495' }, actualizar: true })).toEqual({ ok: true })
    expect(puedeLlamar({ portal, metodo: 'crm.company.update', cuerpo: { id: '7' }, actualizar: true }).ok).toBe(false)
    expect(puedeLlamar({ portal: 'otro.bitrix24.es', metodo: 'user.current', cuerpo: {}, actualizar: true })).toEqual({ ok: false, porque: 'portal no permitido' })
  })
})

describe('BQ1 · en el repositorio no hay nombres ni correos de los bloqueados', () => {
  it('la tanda de datos solo lleva el portal y los números', () => {
    const sql = readFileSync('supabase/migrations/20261130T1707_bq1_pestana_bloqueo_datos.sql', 'utf8')
    const insert = sql.slice(sql.indexOf('insert into'))
    expect(insert).toContain("('crm.asesoriaqbo.es', '1', 'bloqueado por decisión de Julio', 'Julio')")
    expect(insert).toContain("('crm.asesoriaqbo.es', '547', 'bloqueado por decisión de Julio', 'Julio')")
    expect(sql).not.toContain('@')
    // Exactamente dos filas, y cada una solo con el portal, el número, el motivo y quién lo decidió.
    expect([...insert.matchAll(/\('crm\.asesoriaqbo\.es', '[0-9]+', 'bloqueado por decisión de Julio', 'Julio'\)/g)]).toHaveLength(2)
    expect([...insert.matchAll(/^\s*\(/gm)]).toHaveLength(2)
  })
})
