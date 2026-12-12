// Usuarios y entrada (Julio, 05/12 00:22): «prefiero poner una contraseña en la pantalla de usuario y ya está. Y la
// contraseña simple». La pone el administrador en la ficha y el usuario entra sin «Activa tu cuenta».
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const leer = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
const funcion = leer('supabase/functions/conta-usuarios/index.ts')
const pantalla = leer('src/modules/conta/administracion/UsuariosPage.tsx')
const despacho = leer('supabase/functions/_shared/despacho.ts')

describe('conta-usuarios: la contraseña la pone el administrador', () => {
  it('al crear, pide la contraseña y la pone tal cual (sin clave temporal al azar)', () => {
    expect(funcion).toMatch(/porQueNoValeLaClave\(clave\)/)
    expect(funcion).toMatch(/createUser\(\{\s*email: correoInterno\(cuenta, numero\), password: clave, email_confirm: true/)
    expect(funcion).not.toMatch(/claveTemporal/)
    expect(despacho).not.toMatch(/export function claveTemporal/)
  })
  it('sin «Activa tu cuenta»: bienvenida hecha y términos aceptados a la vez, y la clave no es temporal', () => {
    expect(funcion).toMatch(/welcome_completed_at: ahora, terms_accepted_at: ahora/)
    expect(funcion).toMatch(/clave_temporal: false, clave_cambiada_at: ahora/)
    expect(funcion).not.toMatch(/welcome_completed_at: null/)
  })
  it('al guardar con contraseña, la cambia con la administración de Supabase Auth antes de tocar nada más', () => {
    const guardar = funcion.slice(funcion.indexOf('async function guardar('), funcion.indexOf('async function ponerClave('))
    expect(guardar.indexOf('ponerClave(')).toBeGreaterThan(-1)
    expect(guardar.indexOf('ponerClave(')).toBeLessThan(guardar.indexOf(".from('conta_usuario').update("))
    expect(funcion).toMatch(/auth\.admin\.updateUserById\(f\.user_id, \{ password: clave \}\)/)
    expect(funcion).toMatch(/claveRechazada\(error\)/)
  })
  it('ya no hay acción de «clave nueva» al azar', () => {
    expect(funcion).not.toMatch(/case 'clave'/)
  })
  it('sin reglas propias de mayúsculas, minúsculas o cifras', () => {
    const claves = despacho.slice(despacho.indexOf('// ── Claves'), despacho.indexOf('// ── Bloqueo'))
    expect(claves).not.toMatch(/\[A-Z|\\d\/\.test|letras y cifras/)
  })
})

const usuarios = leer('src/modules/conta/administracion/usuarios.ts')
const configuracion = leer('src/modules/conta/administracion/ConfiguracionDespacho.tsx')
const despachoConfig = leer('src/modules/conta/administracion/despacho.ts')
const css = leer('src/modules/conta/administracion/usuarios.css')

describe('Mantenimiento de usuarios, fiel a la maqueta 18a2', () => {
  it('ventana de trabajo de tamaño fijo (920 × 560), centrada con el sistema de ventanas del E1', () => {
    expect(pantalla).toMatch(/TAMANO_USUARIOS = \{ w: 920, h: 560 \}/)
    expect(pantalla).toMatch(/useLayoutEffect\(\(\) => tamano\?\.\(TAMANO_USUARIOS\), \[tamano\]\)/)
  })
  it('la barra: iconos de guardar, nuevo y documento; sin botones de texto', () => {
    for (const d of ['guardar', 'nuevo', 'documento']) expect(pantalla).toContain(`<Dibujo d="${d}"`)
    expect(pantalla).not.toMatch(/>(Clave nueva|Enlace de primera entrada|Dar de baja|Dar de alta otra vez)</)
  })
  it('la lista: cabecera azul oscuro con letra blanca, filas de 19 px como ERP10 (A01c), lupa en Código y sus siete columnas', () => {
    expect(css).toMatch(/--adu-azul: #0b4f7c/)
    expect(css).toMatch(/thead th \{[^}]*background: var\(--adu-azul\); color: #fff/)
    expect(css).toMatch(/\.adu-lista td \{ height: 19px/)
    expect(pantalla).toMatch(/<Dibujo d="lupa"/)
    const cab = pantalla.slice(pantalla.indexOf('<thead>'), pantalla.indexOf('</thead>'))
    const orden = ['Código', 'Nombre', 'N.I.F.', 'Correo electrónico', 'Fecha alta', 'Fecha baja', 'Categoría'].map((x) => cab.indexOf(x))
    expect(orden.every((x) => x > -1)).toBe(true)
    expect([...orden].sort((a, b) => a - b)).toEqual(orden)
  })
  it('letra de 12 px como ERP10 (A01c); nada de 10 ni 11 px', () => {
    expect(css).toMatch(/font: 12px/)
    expect(css).not.toMatch(/font-size: 1[01]px/)
  })
  it('«Otros datos»: Categoría, Cargo, Área, Clave, Caducidad, Fecha alta, Fecha baja; sin «Cambio clave» ni «Clave temporal»', () => {
    const otros = pantalla.slice(pantalla.indexOf('<legend>Otros datos</legend>'), pantalla.indexOf('<legend>Permisos</legend>'))
    const orden = ['"Categoría"', '"Cargo"', '"Área"', '"Clave"', '"Caducidad"', '"Fecha alta"', '"Fecha baja"'].map((x) => otros.indexOf(`etiqueta=${x}`))
    expect(orden.every((x) => x > -1)).toBe(true)
    expect([...orden].sort((a, b) => a - b)).toEqual(orden)
    expect(pantalla).not.toMatch(/Cambio clave|etiqueta="Clave temporal"|la cambiará/)
    expect(otros).toMatch(/Mínimo|mínimo \{MINIMO_CLAVE\}/)
  })
  it('«Permisos» con las casillas de ERP10: Administrador vale; las que Sumied aún no tiene, apagadas y dicho', () => {
    const permisos = pantalla.slice(pantalla.indexOf('<legend>Permisos</legend>'), pantalla.indexOf('<legend>Configuración de módulos</legend>'))
    for (const x of ['Administrador', 'Solo lectura', 'Creación de empresas', 'No chequear actualización', 'Ver otros usuarios']) expect(permisos).toContain(`etiqueta="${x}"`)
    expect(permisos).toMatch(/etiqueta="Administrador" marcada=\{borrador\.rol === 'admin'\} puede=\{!soloVer\}/)
    expect(permisos.match(/titulo=\{AUN_NO\}/g)).toHaveLength(3)
    expect(pantalla).not.toMatch(/type="radio"/)
  })
  it('«Configuración de módulos» en su sitio: con permisos (#995) sus tres iconos abren «Control de accesos del usuario» del elegido', () => {
    const mod = pantalla.slice(pantalla.indexOf('<legend>Configuración de módulos</legend>'))
    for (const x of ['Módulos del usuario', 'Copiar los permisos de otro usuario', 'Permisos dentro de cada módulo']) expect(mod).toContain(`aria-label="${x}"`)
    expect(mod.match(/disabled=\{soloVer \|\| !actual\} onClick=\{\(\) => \{ void abrirPermisos\(\) \}\}/g)).toHaveLength(3)
    expect(mod).not.toMatch(/AUN_NO/)
    expect(pantalla).toMatch(/rutaConta\(CONTA\.rutas\.adminPermisos\)\}\?usuario=\$\{id\}/)
  })
  it('la dirección del despacho no está aquí: va en Administración › Configuración', () => {
    expect(pantalla).not.toMatch(/Dirección del despacho/)
    expect(configuracion).toMatch(/rotulo="Dirección de Sumied"/)
    expect(despachoConfig).toMatch(/conta_despacho_direccion_poner/)
  })
})

describe('las reglas puras de la ficha', async () => {
  const { cambiosDeBaja, rolAlMarcar } = await import('../../../../../src/modules/conta/administracion/usuarios')
  it('dar de baja como ERP10: la Fecha baja de la ficha', () => {
    expect(cambiosDeBaja(null, null)).toBeNull()
    expect(cambiosDeBaja('2026-12-31', '2026-12-31')).toBeNull()
    expect(cambiosDeBaja(null, '2026-12-31')).toEqual({ accion: 'baja', fecha: '2026-12-31' })
    expect(cambiosDeBaja('2026-12-01', '2026-12-31')).toEqual({ accion: 'baja', fecha: '2026-12-31' })
    expect(cambiosDeBaja('2026-12-01', null)).toEqual({ accion: 'alta' })
    expect(cambiosDeBaja('2026-12-01', '')).toEqual({ accion: 'alta' })
  })
  it('«Administrador»: marcado, administrador; desmarcado, no pierde el «Encargado» que tuviera', () => {
    expect(rolAlMarcar(true, 'worker')).toBe('admin')
    expect(rolAlMarcar(false, 'admin')).toBe('worker')
    expect(rolAlMarcar(false, 'manager')).toBe('manager')
    expect(rolAlMarcar(false, null)).toBe('worker')
  })
  void usuarios
})

describe('Administración › Usuarios: la clave', () => {
  it('al dar de alta: «Dale su número y esta clave», sin «la cambiará al entrar»', () => {
    expect(funcion).toMatch(/dado de alta\. Dale su número y esta clave\.`/)
    expect(funcion).not.toMatch(/la cambiará al entrar/)
  })
  it('al crear se manda la clave; al guardar, solo si se ha escrito', () => {
    expect(pantalla).toMatch(/llamar<[^>]*>\('crear', \{ account_id: activeAccountId, \.\.\.campos, clave \}\)/)
    expect(pantalla).toMatch(/\.\.\.\(clave \? \{ clave \} : \{\}\)/)
  })
})

describe('A01c · Mantenimiento de usuarios calcado de ERP10 (captura de Julio, 06/12)', () => {
  const leer = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
  const pantalla = leer('src/modules/conta/administracion/UsuariosPage.tsx')
  const css = leer('src/modules/conta/administracion/usuarios.css')
  it('iconos de la barra de 24 px y los de «Configuración de módulos» grandes', () => {
    for (const d of ['guardar', 'nuevo', 'documento']) expect(pantalla).toContain(`<Dibujo d="${d}" tam={24} />`)
    for (const d of ['lista', 'copiar', 'modulos']) expect(pantalla).toContain(`<Dibujo d="${d}" tam={30} />`)
  })
  it('rejilla: anchos de ERP10, banda clara en Código y rayas verticales finas', () => {
    expect(pantalla).toMatch(/<colgroup><col style=\{\{ width: 62 \}\} \/><col style=\{\{ width: 206 \}\} \/>/)
    expect(css).toMatch(/td\.adu-num \{[^}]*background: var\(--adu-codigo\)/)
    expect(css).toMatch(/\.adu-lista td \{[^}]*border-right: 1px solid var\(--adu-raya\)/)
  })
  it('campos de 19 px con borde recto; Categoría y Área, desplegables', () => {
    expect(css).toMatch(/input:not\(\[type='checkbox'\]\) \{ width: 100%; height: 19px;[^}]*border-radius: 0/)
    expect(pantalla).toMatch(/<Combo etiqueta="Categoría"/)
    expect(pantalla).toMatch(/<Combo etiqueta="Área"/)
  })
  it('sin sobre junto al correo: Sumied no manda nada desde aquí', () => {
    expect(pantalla).not.toMatch(/d="sobre"|adu-sobre/)
  })
  it('dentro de la ventana de trabajo, sin el margen de las pantallas de siempre', () => {
    expect(css).toMatch(/\.k-ventana > \.k-zona\.cx-principal:not\(\[hidden\]\):has\(\.adu\) \{ padding: 0; overflow: hidden; \}/)
  })
})
