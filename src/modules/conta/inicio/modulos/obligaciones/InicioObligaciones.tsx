// src/modules/conta/inicio/modulos/obligaciones/InicioObligaciones.tsx
//
// D5 · El Inicio de Obligaciones con el aspecto nuevo: el MISMO marco que el de Contabilidad y Despacho (MarcoInicio), con
// sus tarjetas. De serie, completo y útil (regla de Julio, 06/12): lo que vence, lo que falta, lo presentado este mes y, en
// una asesoría, lo que les vence a sus clientes, empresa a empresa. Cada línea con su botón a la ventana donde se resuelve.

import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaImpuestos } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useNivel } from '@/modules/conta/marco/nuevo/contexto'
import { cumple, type Contexto } from '@/modules/conta/esqueleto/productos'
import { nombreTrimestre } from '@/modules/conta/impuestos/despacho/despacho'
import { Boton } from '@/modules/conta/piel/piezas'
import { Fallo, Leyendo, Lineas, MarcoInicio, Tarjeta } from '../../marco/MarcoInicio'
import { paraElContexto, veces } from '../../marco/configInicio'
import { leerClientesObligaciones, leerObligaciones } from './datos'
import {
  CATALOGO_OBLIGACIONES, elAnio, faltaPorPresentar, fraseObligaciones, presentadosDelMes, proximosVencimientos, quedanPorPresentar, vencimientosDeClientes,
  type IdTarjetaObligaciones, type LineaImpuesto,
} from './vista'

export default function InicioObligaciones({ ctx }: { ctx: Contexto | null }) {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const nivel = useNivel()
  const hoy = hoyEnMadrid()
  const asesoria = !!ctx && cumple('asesoria', ctx)
  const catalogo = paraElContexto(CATALOGO_OBLIGACIONES, ctx)
  const companyId = activa?.id ?? null
  // Una lectura del calendario para las tres tarjetas de la empresa; la de los clientes, aparte.
  const c = useLeer(companyId ? () => leerObligaciones(companyId) : null, `${companyId}:d5-calendario`)
  const t = useLeer(accountId && asesoria ? () => leerClientesObligaciones(accountId, hoy) : null, `${accountId}:${hoy}:d5-clientes-impuestos`)

  if (!accountId || !companyId) return <div className="ip"><p className="ip-nada">Elige una empresa para ver su Inicio.</p></div>

  const lineas = (xs: readonly LineaImpuesto[], etiqueta: string) => (
    <Lineas etiqueta={etiqueta} lineas={xs.map((x) => ({ id: x.id, n: null, marca: x.marca ?? '!', titulo: x.titulo, apoyo: x.apoyo, boton: x.boton, tono: x.tono, ir: () => navegar(x.a) }))} />
  )
  const conCalendario = (pinta: (cal: NonNullable<typeof c.datos>) => ReactNode) => (c.error ? <Fallo texto={c.error} reintentar={c.recargar} /> : !c.datos ? <Leyendo /> : pinta(c.datos))
  const sinModelos = (
    <p className="ip-nada">Aún no sé qué modelos presentas: se deciden con tu empresa. <button type="button" className="ip-enlace" onClick={() => navegar(rutaImpuestos())}>Ver el calendario</button></p>
  )

  const contenido = (id: IdTarjetaObligaciones): ReactNode => {
    switch (id) {
      case 'vencimientos': return (
        <Tarjeta titulo="Próximos vencimientos" nota={c.datos ? veces(quedanPorPresentar(c.datos), 'por presentar', 'por presentar') : undefined}
          pie={<><span className="ip-gris">Los plazos del calendario de Impuestos, con festivos</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaImpuestos())}>Ver el calendario</button></>}>
          {conCalendario((cal) => {
            if (cal.modelos.length === 0) return sinModelos
            const xs = proximosVencimientos(cal, nivel)
            return xs.length ? lineas(xs, 'Próximos vencimientos') : <p className="ip-al-dia">Nada por presentar en lo que queda de calendario.</p>
          })}
        </Tarjeta>
      )
      case 'faltan': return (
        <Tarjeta titulo="Falta por presentar" nota={c.datos ? veces(faltaPorPresentar(c.datos, nivel).length, 'cosa', 'cosas') : undefined}>
          {conCalendario((cal) => {
            const xs = faltaPorPresentar(cal, nivel)
            return xs.length ? lineas(xs, 'Falta por presentar') : <p className="ip-al-dia">Nada fuera de plazo. Todo al día.</p>
          })}
        </Tarjeta>
      )
      case 'presentados': return (
        <Tarjeta titulo="Presentados del mes" nota={c.datos ? veces(presentadosDelMes(c.datos, nivel).length, 'presentado', 'presentados') : undefined}
          pie={<><span className="ip-gris">{c.datos ? elAnio(c.datos) : 'Las declaraciones presentadas'}</span><button type="button" className="ip-enlace" onClick={() => navegar(rutaImpuestos('presentados'))}>Presentados</button></>}>
          {conCalendario((cal) => {
            const xs = presentadosDelMes(cal, nivel)
            return xs.length ? lineas(xs, 'Presentados del mes') : <p className="ip-nada">Este mes aún no se ha presentado nada.</p>
          })}
        </Tarjeta>
      )
      case 'clientes': {
        const xs = t.datos ? vencimientosDeClientes(t.datos) : []
        return (
          <Tarjeta titulo="Vencimientos de tus clientes" nota={t.datos ? nombreTrimestre(t.datos.ejercicio, t.datos.periodo) : undefined}
            pie={<><span className="ip-gris">{t.datos ? `${veces(xs.length, 'modelo', 'modelos')} por presentar de ${veces(new Set(xs.map((x) => x.empresa)).size, 'cliente', 'clientes')}` : 'Los modelos de cada cliente en el trimestre'}</span>
              <button type="button" className="ip-enlace" onClick={() => navegar(rutaImpuestos('clientes'))}>Clientes del despacho</button></>}>
            {t.error ? <Fallo texto={t.error} reintentar={t.recargar} />
              : !t.datos ? <Leyendo />
                : xs.length ? lineas(xs.slice(0, 8), 'Vencimientos de tus clientes')
                  : <p className="ip-al-dia">Tus clientes no tienen nada por presentar de este trimestre.</p>}
            {xs.length > 8 && <p className="ip-nada">Y {veces(xs.length - 8, 'modelo más', 'modelos más')}: en «Clientes del despacho».</p>}
          </Tarjeta>
        )
      }
    }
  }

  return (
    <MarcoInicio clave="obligaciones" modulo="Obligaciones" catalogo={catalogo} contenido={contenido}
      frase={c.datos ? fraseObligaciones(c.datos, nivel) : null}
      acciones={<Boton tipo="primario" onClick={() => navegar(rutaImpuestos())}>Calendario</Boton>} />
  )
}
