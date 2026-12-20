// FD5 · Sección «Contratado» (§4.6), SOLO LECTURA. Cuotas (las suscripciones activas de GoCardless, que suman «Paga al mes») y
// trabajos sueltos del año. Ningún botón da de alta un servicio ni crea cuota: eso se hace desde Cobros (zona de la otra cuenta).
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { rutaClienteGestoria } from '@/config/navegacion'
import { Esqueleto, Tarjeta, TablaFicha, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { cuotasDe, eur2, fechaCorta, sueltosDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { contratadoDeCtx } from '@/modules/conta/crm/clientes/ficha/v4/contratadoFicha'
import { eurV4, filasContratado } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import '@/modules/conta/crm/clientes/ficha/cobrosFicha.css'


export default function SeccionContratado({ ctx }: { ctx: ContextoFicha }) {
  const hoy = hoyEnMadrid(ctx.ahora)
  const extra = useCobrosFicha(ctx.cuenta, ctx.partyId, hoy)
  const cargando = !ctx.cobros && ctx.paga.isLoading
  const cuotas = useMemo(() => (ctx.cobros ? cuotasDe(ctx.cobros, ctx.paga.data ?? null, extra.data?.periodos ?? []) : null), [ctx.cobros, ctx.paga.data, extra.data?.periodos])
  const sueltos = useMemo(() => (extra.data ? sueltosDe(extra.data.sueltas, extra.data.servicios, Number(hoy.slice(0, 4))) : []), [extra.data, hoy])
  const anio = hoy.slice(0, 4)
  const aCobros = rutaClienteGestoria(ctx.partyId, ctx.paga.data?.fila.empresaId ?? null)
  // V2 (19/12) · LA cifra es la de la cabecera (contratadoDeCtx, regla 30); las cuotas quedan debajo como desglose.
  const k = contratadoDeCtx(ctx)
  // Revisión 2 (20/12) · El total es la suma de sus filas: si la nota y sus líneas difieren, la fila del ajuste lo cuadra.
  const filasK = k ? filasContratado(k) : []
  const cuotasOtraFuente = k?.origen === 'nota' && cuotas && cuotas.filas.length > 0
  return (
    <div className="fc-cobros">
      <p className="fc-solo-lectura">Solo lectura. Dar de alta un servicio o un cobro suelto{' '}<Link to={aCobros}>se hace desde Cobros</Link>.</p>
      <Tarjeta titulo="Lo contratado" sub={k?.deDonde ?? 'lo que se le cobra cada mes'} sinCuerpo={!!k && k.servicios.length > 0}
        pie={k?.otraFuente ?? undefined}>
        {!k ? <Esqueleto filas={2} etiqueta="Cargando lo contratado…" />
          : k.servicios.length === 0 ? <VacioConAccion texto="No tiene nada contratado." accion={{ etiqueta: 'Verlo en Cobros', a: aCobros }} />
          : <TablaFicha etiqueta="Lo contratado" filas={filasK} clave={(f) => f.servicio}
              columnas={[
                { id: 'servicio', titulo: 'Servicio', tipo: 'texto', valor: (f) => (
                  <span className="fc-serv"><span className="fc-serv-nombre">{f.servicio}</span>{f.detalle && <span className="fc-serv-detalle">{f.detalle}</span>}</span>) },
                { id: 'almes', titulo: 'Al mes', tipo: 'importe', valor: (f) => eurV4(f.alMesCent) },
              ]}
              total={{ servicio: <span className="fc-total-etiqueta">Total</span>, almes: k.alMesCent != null ? `${eurV4(k.alMesCent)}/mes` : '' }} />}
      </Tarjeta>
      <Tarjeta titulo="Cuotas" sub={cuotasOtraFuente ? 'desglose de GoCardless · otra fuente: se cobra lo de la nota de cargo' : 'se cobran solas cada mes'} sinCuerpo={!!cuotas && cuotas.filas.length > 0}
        pie={cuotas && cuotas.filas.length > 0 ? (
          <>
            <span>{cuotas.conTarifa} de {cuotas.filas.length} con tarifa enlazada</span>
            <span>La cuota de Bitrix24 no se lee en la ficha: manda lo cobrado.</span>
          </>
        ) : undefined}>
        {cargando ? <Esqueleto filas={3} etiqueta="Cargando las cuotas…" />
          : !cuotas || cuotas.filas.length === 0 ? <VacioConAccion texto="No tiene cuotas." accion={{ etiqueta: 'Verlo en Cobros', a: aCobros }} />
          : <TablaFicha etiqueta="Cuotas" filas={cuotas.filas} clave={(f) => f.gcId}
              columnas={[
                { id: 'servicio', titulo: 'Servicio', tipo: 'texto', valor: (f) => (
                  <span className="fc-serv">
                    <span className="fc-serv-nombre">{f.servicio}{f.precio && <Chip tono={f.precio.tono} titulo={f.precio.tono === 'azul' ? 'El precio sale de la tarifa de la empresa: si la tarifa cambia, cambia' : undefined}>{f.precio.texto}</Chip>}</span>
                    {f.detalle && <span className="fc-serv-detalle">{f.detalle}</span>}
                  </span>) },
                { id: 'como', titulo: 'Cómo se cobra', tipo: 'texto', valor: (f) => f.comoSeCobra ?? <span className="fc-serv-detalle">Sin leer</span> },
                { id: 'desde', titulo: 'Desde', tipo: 'fecha', valor: (f) => fechaCorta(f.desde) ?? '' },
                { id: 'almes', titulo: 'Al mes', tipo: 'importe', valor: (f) => eur2(f.alMesCent) },
              ]}
              total={{ servicio: <span className="fc-total-etiqueta">Total · {cuotas.filas.length} {cuotas.filas.length === 1 ? 'cuota' : 'cuotas'}</span>, almes: eur2(cuotas.totalCent) }} />}
      </Tarjeta>
      <Tarjeta titulo={`Trabajos sueltos de ${anio}`} sub="facturados aparte" sinCuerpo={sueltos.length > 0}
        pie={sueltos.length > 0 ? 'La factura de cada trabajo no está enlazada a su línea en la base: aquí va el trabajo y su importe.' : undefined}>
        {extra.isLoading ? <Esqueleto filas={2} etiqueta="Cargando los trabajos sueltos…" />
          : extra.isError ? <p className="eq-error" role="alert">{(extra.error as Error).message}</p>
          : sueltos.length === 0 ? <p className="fc-nota" style={{ padding: '2px 0' }}>Ningún trabajo suelto en {anio}.</p>
          : <TablaFicha etiqueta="Trabajos sueltos" filas={sueltos} clave={(f) => f.id}
              columnas={[
                { id: 'trabajo', titulo: 'Trabajo', tipo: 'texto', valor: (f) => f.trabajo },
                { id: 'mes', titulo: 'Mes', tipo: 'fecha', valor: (f) => fechaCorta(f.desde)?.replace(/^\d+ /, '') ?? '' },
                { id: 'importe', titulo: 'Importe', tipo: 'importe', valor: (f) => eur2(f.importeCent) },
              ]}
              total={{ trabajo: <span className="fc-total-etiqueta">Total · {sueltos.length} {sueltos.length === 1 ? 'trabajo' : 'trabajos'}</span>, importe: eur2(sueltos.reduce((t, f) => t + f.importeCent, 0)) }} />}
      </Tarjeta>
    </div>
  )
}
