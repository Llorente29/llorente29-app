// src/modules/conta/inicio/modulos/laboral/InicioLaboral.tsx
//
// D5 · El Inicio de Laboral con el aspecto nuevo: el MISMO marco que los demás (MarcoInicio). De serie: las altas y bajas
// del mes y las nóminas del mes que se cierra, cada línea con su botón a la ventana donde se resuelve.

import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta, rutaFichaPersona } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useLeer } from '@/modules/conta/libros/contexto'
import { diaMesCorto, eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import { Fallo, Leyendo, Lineas, MarcoInicio, Tarjeta, type Linea } from '../../marco/MarcoInicio'
import { paraElContexto, veces } from '../../marco/configInicio'
import { leerContratos, leerNominas } from './datos'
import { CATALOGO_LABORAL, altasYBajas, mesQueSeCierra, nominasDelMes, type IdTarjetaLaboral } from './vista'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const pagina = (p: string) => rutaConta(CONTA.rutas.laboralPagina, { pagina: p })

export default function InicioLaboral({ ctx }: { ctx: Contexto | null }) {
  const { accountId } = useCuentaConta()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const catalogo = paraElContexto(CATALOGO_LABORAL, ctx)
  const cierra = mesQueSeCierra(hoy)
  const c = useLeer(accountId ? () => leerContratos(accountId, `${hoy.slice(0, 7)}-01`) : null, `${accountId}:${hoy}:d5-contratos`)
  const n = useLeer(accountId ? () => leerNominas(accountId, cierra.year, cierra.month) : null, `${accountId}:${cierra.year}-${cierra.month}:d5-nominas`)

  if (!accountId) return <div className="ip"><p className="ip-nada">Elige una empresa para ver su Inicio.</p></div>

  const mesHoy = MESES[Number(hoy.slice(5, 7)) - 1]
  const mesCierra = MESES[cierra.month - 1]
  const ab = c.datos ? altasYBajas(c.datos, hoy) : null
  const contenido = (id: IdTarjetaLaboral): ReactNode => {
    switch (id) {
      case 'altasBajas': return (
        <Tarjeta titulo="Altas y bajas del mes" nota={ab ? `${veces(ab.altas.length, 'alta', 'altas')} · ${veces(ab.bajas.length, 'baja', 'bajas')}` : undefined}
          pie={<><span className="ip-gris">Los contratos de cada ficha, en {mesHoy}</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.laboral))}>Equipo</button></>}>
          {c.error ? <Fallo texto={c.error} reintentar={c.recargar} /> : !ab ? <Leyendo />
            : ab.altas.length + ab.bajas.length === 0 ? <p className="ip-nada">Nadie entra ni sale en {mesHoy}.</p>
              : <Lineas etiqueta="Altas y bajas del mes" lineas={[
                ...ab.altas.map((x): Linea => ({ id: `alta-${x.employeeId}-${x.fecha}`, n: null, marca: 'Alta', titulo: x.nombre, apoyo: `Entra el ${diaMesCorto(x.fecha)}`, boton: 'Ficha', ir: () => navegar(rutaFichaPersona(x.employeeId)) })),
                ...ab.bajas.map((x): Linea => ({ id: `baja-${x.employeeId}-${x.fecha}`, n: null, marca: 'Baja', titulo: x.nombre, apoyo: `Sale el ${diaMesCorto(x.fecha)}${x.motivo ? ` · ${x.motivo}` : ''}`, boton: 'Ficha', tono: 'ambar', ir: () => navegar(rutaFichaPersona(x.employeeId)) })),
              ]} />}
        </Tarjeta>
      )
      case 'nominas': {
        const d = n.datos ? nominasDelMes(n.datos.nominas, cierra.year, cierra.month) : null
        return (
          <Tarjeta titulo={`Nóminas de ${mesCierra}`} nota="el mes que se cierra"
            pie={<><span className="ip-gris">Las nóminas guardadas en Laboral</span><button type="button" className="ip-enlace" onClick={() => navegar(pagina('nominas'))}>Nóminas</button></>}>
            {n.error ? <Fallo texto={n.error} reintentar={n.recargar} /> : !d || !n.datos ? <Leyendo /> : (<>
              <p className="ip-grande" data-prueba="d5-nominas"><b className="ip-mono">{veces(d.n, 'nómina', 'nóminas')}</b>
                <small>{d.n ? `Coste de empresa: ${eurosExactos(d.coste)}${d.sinCoste ? ` (${veces(d.sinCoste, 'sin coste leído', 'sin coste leído')})` : ''}` : `Aún no ha llegado ninguna de ${mesCierra}`}</small></p>
              <Lineas etiqueta="Nóminas por resolver" lineas={[
                { id: 'revisar', n: d.porRevisar, titulo: `${veces(d.porRevisar, 'nómina', 'nóminas')} en borrador o por revisar`, apoyo: 'Se dan por buenas en Nóminas', boton: 'Revisar', ir: () => navegar(pagina('nominas')), tono: d.porRevisar ? 'ambar' as const : undefined },
                { id: 'sinCasar', n: n.datos.sinCasar, titulo: `${veces(n.datos.sinCasar, 'nómina llegó', 'nóminas llegaron')} sin casar`, apoyo: 'No se sabe de quién es: se asigna a su persona', boton: 'Asignar', ir: () => navegar(pagina('nominas')), tono: n.datos.sinCasar ? 'rojo' as const : undefined },
              ].filter((l) => l.n > 0)} />
            </>)}
          </Tarjeta>
        )
      }
    }
  }

  return (
    <MarcoInicio clave="laboral" modulo="Laboral" catalogo={catalogo} contenido={contenido}
      frase={ab ? `${veces(ab.altas.length, 'alta', 'altas')} y ${veces(ab.bajas.length, 'baja', 'bajas')} en ${mesHoy}` : null} />
  )
}
