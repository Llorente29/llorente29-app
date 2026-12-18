// NAV0 (18/12) · «## Dónde vive»: una pantalla nace con su botón.
import { describe, expect, it } from 'vitest'
import { dondeViveDelCuerpo, lineasAnadidas, pantallasAnadidas, revisarDondeVive } from '../../scripts/pr/dondeVive.mjs'

const rutaNueva = '--- a/src/modules/conta/module.tsx\n+++ b/src/modules/conta/module.tsx\n@@ -1 +1,2 @@\n+  { path: CONTA.rutas.nueva, element: <Nueva /> },\n'
const botonNuevo = "+++ b/x\n+  { id: 'nuevo', tipo: 'pantalla', nombre: 'Nuevo', icono: 'x', ruta: 'ventas/nuevo', prefijos: ['ventas/nuevo'],\n"

describe('lo que añade el diff', () => {
  it('lee solo las líneas añadidas', () => {
    expect(lineasAnadidas('+++ b/x\n-viejo\n+nuevo\n resto')).toEqual(['nuevo'])
  })
  it('una ruta en module.tsx y una entrada en el mapa; los comentarios y las colocaciones no', () => {
    expect(pantallasAnadidas({ diffModule: rutaNueva, diffMapa: '' }).rutas).toHaveLength(1)
    expect(pantallasAnadidas({ diffModule: '', diffMapa: botonNuevo }).botones).toHaveLength(1)
    expect(pantallasAnadidas({ diffModule: '+  // path: x', diffMapa: "+  // { id: 'a', tipo: 'pantalla'" })).toEqual({ rutas: [], botones: [] })
    // Una colocación nueva (más adentro) de una pantalla que ya existe no es una pantalla nueva.
    expect(pantallasAnadidas({ diffModule: '', diffMapa: "+      { menu: 'cinta', modulo: 'x', pestana: 'y', grupo: 'z', orden: 10, id: 'otro' }," })).toEqual({ rutas: [], botones: [] })
  })
})

describe('la sección «## Dónde vive»', () => {
  it('su texto, vacío o ausente', () => {
    expect(dondeViveDelCuerpo('## Resumen\nx\n\n## Dónde vive\nVentas › Facturas › Emitir\n\n## Pruebas\ny')).toBe('Ventas › Facturas › Emitir')
    expect(dondeViveDelCuerpo('## Dónde vive\n\n## Pruebas\ny')).toBe('')
    expect(dondeViveDelCuerpo('## Resumen\nx')).toBeNull()
  })
})

describe('revisarDondeVive', () => {
  it('sin pantallas nuevas basta con «no añade pantallas»', () => {
    expect(revisarDondeVive({ cuerpo: '## Dónde vive\nno añade pantallas', diffModule: '', diffMapa: '' })).toEqual([])
    expect(revisarDondeVive({ cuerpo: '## Resumen\nx', diffModule: '', diffMapa: '' })).toHaveLength(1)
    expect(revisarDondeVive({ cuerpo: '## Dónde vive\n', diffModule: '', diffMapa: '' })).toHaveLength(1)
  })
  it('con una ruta o un botón nuevos exige dónde vive', () => {
    expect(revisarDondeVive({ cuerpo: '## Dónde vive\nVentas › Facturas › Emitir', diffModule: rutaNueva, diffMapa: '' })).toEqual([])
    expect(revisarDondeVive({ cuerpo: '## Dónde vive\ndesde: Contactos', diffModule: '', diffMapa: botonNuevo })).toEqual([])
    expect(revisarDondeVive({ cuerpo: '## Dónde vive\nno añade pantallas', diffModule: rutaNueva, diffMapa: '' })).toHaveLength(1)
    expect(revisarDondeVive({ cuerpo: '## Dónde vive\nen algún sitio', diffModule: rutaNueva, diffMapa: '' })).toHaveLength(1)
    expect(revisarDondeVive({ cuerpo: '## Resumen\nx', diffModule: rutaNueva, diffMapa: '' })).toHaveLength(1)
  })
})
