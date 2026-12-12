// tests/unit/modules/conta/crm/equipoBitrix.test.ts
//
// CRM08 · El equipo con cara: cómo se lee de Bitrix24 cada usuario (foto, cargo, departamentos, teléfono) y cada
// departamento, de qué sitios se acepta bajar una foto y dónde se guarda. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import {
  METODOS_DE_LECTURA, departamentoDeBitrix, fotoDeFiar, huellaCorta, personaDeBitrix, rutaDeFoto,
} from '../../../../../supabase/functions/conta-crm-bitrix-copia/copia'

const portal = 'crm.ejemplo.es'

describe('la foto: https y de una máquina con nombre', () => {
  it('acepta la del portal y completa la relativa', () => {
    expect(fotoDeFiar('https://crm.ejemplo.es/upload/main/a/b.jpg', portal)).toBe('https://crm.ejemplo.es/upload/main/a/b.jpg')
    expect(fotoDeFiar('/upload/main/a/b.jpg', portal)).toBe('https://crm.ejemplo.es/upload/main/a/b.jpg')
  })
  it('acepta la nube de Bitrix24', () => {
    expect(fotoDeFiar('https://cdn.bitrix24.es/b123/main/x.png', portal)).toBe('https://cdn.bitrix24.es/b123/main/x.png')
    expect(fotoDeFiar('https://algo.bitrix24.com.br/x.png', portal)).toBe('https://algo.bitrix24.com.br/x.png')
  })
  it('acepta el almacén de ficheros de Bitrix24 aunque tenga otro nombre (así está en QBO)', () => {
    expect(fotoDeFiar('https://almacen.ejemplo.dev/portal-1/resize_cache/1/main/a/foto%20x.png', portal)).toBe('https://almacen.ejemplo.dev/portal-1/resize_cache/1/main/a/foto%20x.png')
  })
  it('rechaza lo demás: IP, localhost, con usuario, http, vacío o basura', () => {
    expect(fotoDeFiar('https://10.0.0.1/x.jpg', portal)).toBeNull()
    expect(fotoDeFiar('https://localhost/x.jpg', portal)).toBeNull()
    expect(fotoDeFiar('https://[::1]/x.jpg', portal)).toBeNull()
    expect(fotoDeFiar('https://maquina/x.jpg', portal)).toBeNull()
    expect(fotoDeFiar('https://u:p@crm.ejemplo.es/x.jpg', portal)).toBeNull()
    expect(fotoDeFiar('http://crm.ejemplo.es/upload/x.jpg', portal)).toBeNull()
    expect(fotoDeFiar('', portal)).toBeNull()
    expect(fotoDeFiar(null, portal)).toBeNull()
    expect(fotoDeFiar(false, portal)).toBeNull()
    expect(fotoDeFiar('no es una dirección', portal)).toBeNull()
  })
})

describe('un usuario de user.get', () => {
  it('saca cargo, departamentos, teléfono, tipo, foto y última conexión', () => {
    const p = personaDeBitrix({ ID: 7, WORK_POSITION: ' Asesora ', UF_DEPARTMENT: [3, 0, '5'], UF_PHONE_INNER: '101', WORK_PHONE: '910000000',
      PERSONAL_MOBILE: '600000000', USER_TYPE: 'employee', PERSONAL_PHOTO: '/upload/f.jpg', LAST_ACTIVITY_DATE: '2026-12-12T10:00:00+01:00' }, portal)
    expect(p).toEqual({ id: '7', cargo: 'Asesora', departamentos: ['3', '5'], telefono: 'ext. 101', movil: '600000000', tipo: 'employee',
      foto: 'https://crm.ejemplo.es/upload/f.jpg', ultima: '2026-12-12T10:00:00+01:00' })
  })
  it('sin extensión usa el teléfono del trabajo, y lo que falta queda en null', () => {
    const p = personaDeBitrix({ ID: '8', WORK_PHONE: '910000000', PERSONAL_PHOTO: '' }, portal)
    expect(p).toMatchObject({ telefono: '910000000', cargo: null, departamentos: [], foto: null, tipo: null })
  })
  it('un departamento suelto (no lista) también vale', () => {
    expect(personaDeBitrix({ ID: '9', UF_DEPARTMENT: 4 }, portal).departamentos).toEqual(['4'])
  })
})

describe('un departamento de department.get', () => {
  it('nombre, padre, jefe y orden; 0 es «ninguno»', () => {
    expect(departamentoDeBitrix({ ID: '3', NAME: 'Renta', PARENT: '1', UF_HEAD: '7', SORT: '200' })).toEqual({ id: '3', nombre: 'Renta', padre: '1', jefe: '7', orden: 200 })
    expect(departamentoDeBitrix({ ID: 1, NAME: '', PARENT: 0, UF_HEAD: '0' })).toEqual({ id: '1', nombre: 'Departamento 1', padre: null, jefe: null, orden: 0 })
  })
})

describe('dónde se guarda la foto', () => {
  it('en <cuenta>/equipo/, con la huella de la dirección en el nombre', () => {
    const r = rutaDeFoto('cuenta-x', '7', 'https://crm.ejemplo.es/upload/f.jpg', 'image/jpeg')
    expect(r).toBe(`cuenta-x/equipo/7-${huellaCorta('https://crm.ejemplo.es/upload/f.jpg')}.jpg`)
    expect(rutaDeFoto('c', '7', 'u', 'image/png; charset=binary')).toMatch(/\.png$/)
  })
  it('si cambia la dirección, cambia el nombre', () => {
    expect(huellaCorta('https://a/1.jpg')).not.toBe(huellaCorta('https://a/2.jpg'))
    expect(huellaCorta('https://a/1.jpg')).toBe(huellaCorta('https://a/1.jpg'))
  })
  it('lo que no es una imagen aceptada no se guarda', () => {
    expect(rutaDeFoto('c', '7', 'u', 'text/html')).toBeNull()
    expect(rutaDeFoto('c', '7', 'u', null)).toBeNull()
    expect(rutaDeFoto('c', '7', 'u', 'image/svg+xml')).toBeNull()
  })
})

it('department.get está en la lista de lecturas', () => {
  expect(METODOS_DE_LECTURA).toContain('department.get')
})
