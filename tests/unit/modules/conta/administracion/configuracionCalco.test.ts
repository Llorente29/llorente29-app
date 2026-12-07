// Administración › Configuración, calco de «Configuración de la aplicación» de ERP10 (Julio, 06/12 08:49: «nada, que no
// se parece en nada»). Lo que se lee de Sumied (puro) y que la ventana tenga los bloques de ERP10 en su sitio, con lo que
// Sumied no tiene apagado y sin guardar nada más que la dirección del despacho.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { datosConfiguracion } from '@/modules/conta/administracion/usuarios'

const leer = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
const pantalla = leer('src/modules/conta/administracion/ConfiguracionDespacho.tsx')
const estilo = leer('src/modules/conta/administracion/configuracion.css')
const mapa = leer('src/modules/conta/nucleo/mapa.ts')

const U = (numero: number, nombre: string, rol: string | null, extra: Partial<{ apellidos: string | null; baja_el: string | null }> = {}) =>
  ({ numero, nombre, apellidos: null, rol, baja_el: null, ...extra })

describe('datosConfiguracion: lo que Sumied ya tiene, sin inventar', () => {
  it('sin cuenta ni usuarios, todo vacío', () => {
    const d = datosConfiguracion(null, [])
    expect(d.empresaDespacho).toBeNull()
    expect(d.administrador).toBeNull()
    expect(Object.values(d.presentante).every((v) => v === null)).toBe(true)
  })
  it('la empresa del despacho: la razón social; si falta, el nombre de la cuenta', () => {
    expect(datosConfiguracion({ name: 'Asesoría QBO', legal_name: 'QBO INTEGRITY S.L.' }, []).empresaDespacho).toBe('QBO INTEGRITY S.L.')
    expect(datosConfiguracion({ name: 'Asesoría QBO', legal_name: '  ' }, []).empresaDespacho).toBe('Asesoría QBO')
  })
  it('el administrador: el primero por número con rol de administrador y sin baja', () => {
    const lista = [U(3, 'LUIS', 'admin'), U(1, 'ANNY', 'admin', { baja_el: '2026-01-01' }), U(2, 'CÉSAR', 'worker'), U(4, 'ROSA', 'admin', { apellidos: 'GIL' })]
    expect(datosConfiguracion(null, lista).administrador).toBe('LUIS')
    expect(datosConfiguracion(null, [U(5, 'ROSA', 'admin', { apellidos: 'GIL' })]).administrador).toBe('ROSA GIL')
    expect(datosConfiguracion(null, [U(1, 'ANA', 'worker')]).administrador).toBeNull()
  })
  it('el presentante: los datos de la cuenta del despacho, tal cual', () => {
    const d = datosConfiguracion({ cif: 'B00000000', legal_name: 'QBO INTEGRITY S.L.', billing_phone: '910000000', billing_email: 'a@b.es',
      billing_address: { street: 'Calle 1', postalCode: '28000', city: 'Madrid', province: 'Madrid' } }, [])
    expect(d.presentante).toEqual({ nif: 'B00000000', nombre: 'QBO INTEGRITY S.L.', domicilio: 'Calle 1', codigoPostal: '28000', poblacion: 'Madrid',
      provincia: 'Madrid', telefono: '910000000', correo: 'a@b.es' })
  })
})

describe('la ventana: «Configuración de la aplicación» de ERP10', () => {
  it('ventana fija de 1193 × 842 (la de ERP10 a 1920), pedida al E1, con su propio desplazamiento', () => {
    expect(pantalla).toMatch(/TAMANO_CONFIGURACION = \{ w: 1193, h: 842 \}/)
    expect(pantalla).toMatch(/useLayoutEffect\(\(\) => tamano\?\.\(TAMANO_CONFIGURACION\)/)
    expect(estilo).toMatch(/\.acf \{[^}]*overflow: auto/)
    expect(mapa).toMatch(/pestana: 'Configuración de la aplicación'/)
  })
  it('los tres bloques y todos los recuadros de ERP10, en su orden', () => {
    const titulos = ['CONFIGURACIÓN DE LA INSTALACIÓN', 'Datos de la instalación', 'Empresa del despacho', 'Datos administrador',
      'Parametrización de informes', 'Parametrización de enlaces entre módulos', 'Contabilización', 'Modelo 111 / 190', 'Configuración de la agenda',
      'Intervalo de horas', 'Otras Configuraciones', 'Datos generales del presentante del depósito de cuentas', 'Presentación Internet',
      'Persona de contacto para modelos tributarios', 'CONFIGURACIÓN DEL PUESTO DE TRABAJO', 'Impresora', 'Escaner', 'Exportación de listados',
      'Certificado digital', 'CONFIGURACIÓN DEL USUARIO', 'Opciones de usuario', 'Comprobar notificaciones', 'Parámetros e-mail', 'Favoritos',
      'Estilo aplicación', 'Zoom automático']
    let desde = 0
    for (const t of titulos) {
      const i = pantalla.indexOf(`titulo="${t}"`, desde) >= 0 ? pantalla.indexOf(`titulo="${t}"`, desde) : pantalla.indexOf(t, desde)
      expect(i, t).toBeGreaterThan(-1)
      desde = i
    }
  })
  it('la dirección del despacho, un campo más de «Datos de la instalación» con «.sumied.com»; sin bloque propio', () => {
    const datos = pantalla.slice(pantalla.indexOf('titulo="Datos de la instalación"'), pantalla.indexOf('titulo="Empresa del despacho"'))
    expect(datos).toMatch(/aria-label="Dirección del despacho"/)
    expect(datos).toMatch(/\.sumied\.com/)
    expect(pantalla).not.toMatch(/Entrada de los usuarios/)
  })
  it('solo guarda la dirección (la función de siempre); nada más se escribe', () => {
    expect(pantalla.match(/rpc</g)?.length).toBe(1)
    expect(pantalla).toMatch(/rpc<\{ texto\?: string \}>\('conta_despacho_direccion_poner'/)
    expect(pantalla).not.toMatch(/\.update\(|\.insert\(|\.upsert\(|functions\.invoke/)
  })
  it('lo que Sumied no tiene, en su sitio, apagado al 38 % con «Aún no está en Sumied»', () => {
    expect(estilo).toMatch(/\.acf \[data-apagado='si'\] \{ opacity: \.38;/)
    expect(pantalla).toMatch(/title=\{AUN_NO\}/)
    for (const t of ['Parametrización de informes', 'Presentación Internet', 'Persona de contacto para modelos tributarios', 'Impresora', 'Favoritos', 'Zoom automático'])
      expect(pantalla).toMatch(new RegExp(`titulo="${t}" apagada`))
    // Lo que sí tiene: sin apagar.
    for (const t of ['Datos de la instalación', 'Empresa del despacho', 'Datos administrador', 'Datos generales del presentante del depósito de cuentas'])
      expect(pantalla).toMatch(new RegExp(`titulo="${t}" />`))
  })
  it('a las medidas de ERP10: campos de 19 px, cabeceras claras de 17 px y el azul de Sumied en lugar del verde', () => {
    expect(pantalla).toMatch(/en\(x1, y, x2, y \+ 18\)/)
    expect(estilo).toMatch(/\.acf-campo \{ height: 19px;/)
    expect(estilo).toMatch(/--acf-banda: #dce8f4/)
    expect(estilo).toMatch(/\.acf-cabecera \{[^}]*height: 17px;/)
    expect(estilo).not.toMatch(/#e0f6ed|224, 246, 237/)
  })
})
