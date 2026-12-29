// src/modules/conta/laboral/nominas/ResumenPagina.tsx
//
// ASP6b (28/12/2026) · Laboral › Nóminas › Resumen del mes de la empresa abierta: devengado menos Seguridad Social menos IRPF igual a líquido, lo que
// cuesta, nómina a nómina (agrupadas si se quiere) y lo devengado por conceptos. Las cifras son las de «Calcular todas»: la misma lectura.

import { CONTA, rutaConta } from '@/config/navegacion'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Boton, BotonEnlace, Tarjeta } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { useIsMobile } from '@/shell/useIsMobile'
import { Cuenta, DePrueba, Pagina, SelectorMes } from './comun'
import { leerDelRecibo, leerNominasDelMes } from './nominasService'
import { AGRUPAR, calculadas, claveMes, fuera, grupos, leerMesDe, porConcepto, sumaFilas, sumaMeses, tituloMes, type Agrupar, type Fila } from './nominas'
import './nominas.css'

/** Lo que va delante del dato en el título de cada grupo: «5» solo no dice nada. */
const ANTE: Partial<Record<Agrupar, string>> = { grupo: 'Grupo ', clave: 'Contrato ', cuenta: 'Cuenta ' }

export default function ResumenPagina() {
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const movil = useIsMobile()
  const [q, setQ] = useSearchParams()
  const hoy = new Date(`${hoyEnMadrid()}T12:00:00`)
  const mes = leerMesDe(q.get('mes'), hoy)
  const por = (AGRUPAR.find((a) => a.valor === q.get('por'))?.valor || null) as Agrupar | null
  const pon = (cambios: Record<string, string>) => {
    const n = new URLSearchParams(q)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    setQ(n, { replace: true })
  }

  const lectura = useLeer(activa ? async () => {
    const { empresas } = await leerNominasDelMes([activa], mes)
    const vista = empresas[0]?.vista ?? null
    return { vista, del: await leerDelRecibo(vista ? calculadas(vista).map((f) => f.recibo_id!) : []) }
  } : null, `${activa?.id}:${claveMes(mes)}:nom-resumen`)

  const marco = (apoyo: string, dentro?: React.ReactNode) => <Pagina titulo="Resumen del mes" frase={apoyo} prueba="laboral-nominas-resumen">{dentro}</Pagina>
  if (!activa) return marco('Elige una empresa para ver sus nóminas.')
  if (lectura.error) return marco('No se han podido leer.', <Tarjeta><p role="alert">{lectura.error}</p><div><Boton onClick={lectura.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  if (!lectura.datos) return marco('Cargando…', <Tarjeta><p role="status">Cargando…</p></Tarjeta>)
  const { vista: v, del } = lectura.datos
  if (!v) return marco('Las nóminas son para quien administra la cuenta o lleva Laboral en esta empresa.')

  const hechas = calculadas(v)
  const sin = fuera(v).length
  const t = v.totales
  const nominas = (n: number) => `${n} ${n === 1 ? 'nómina' : 'nóminas'}`
  const frase = hechas.length
    ? `${activa.nombre}, ${tituloMes(mes).toLowerCase()}: líquido de ${nominas(hechas.length)} ${eurosExactos(t.liquido)} = devengado ${eurosExactos(t.devengado)} − Seguridad Social ${eurosExactos(t.ss_trabajador)} − IRPF ${eurosExactos(t.irpf)}${t.otros ? ` − otros ${eurosExactos(t.otros)}` : ''}.`
    : v.recibos ? `${tituloMes(mes)}: sin calcular.` : `${tituloMes(mes)}: nadie de alta en ${activa.nombre}.`

  const columnas: ColumnaLista<Fila>[] = [
    { id: 'persona', titulo: 'Trabajador', prioridad: 1, minimo: 180, celda: (f) => <strong>{f.nombre}</strong> },
    { id: 'devengado', titulo: 'Devengado', cifra: true, prioridad: 1, minimo: 96, celda: (f) => eurosExactos(f.devengado ?? 0) },
    { id: 'ss', titulo: 'Seguridad Social', cifra: true, prioridad: 3, minimo: 110, celda: (f) => eurosExactos(f.ss_trabajador ?? 0) },
    { id: 'irpf', titulo: 'IRPF', cifra: true, prioridad: 3, minimo: 90, celda: (f) => eurosExactos(f.irpf ?? 0) },
    ...(t.otros ? [{ id: 'otros', titulo: 'Otros', cifra: true, prioridad: 3, minimo: 90, celda: (f: Fila) => eurosExactos(f.otros ?? 0) }] : []),
    { id: 'liquido', titulo: 'Líquido', cifra: true, prioridad: 1, minimo: 100, celda: (f) => <strong>{eurosExactos(f.liquido ?? 0)}</strong> },
    { id: 'empresa', titulo: 'Cuotas empresa', cifra: true, prioridad: 2, minimo: 120, celda: (f) => eurosExactos(f.ss_empresa ?? 0) },
    { id: 'coste', titulo: 'Coste', cifra: true, prioridad: 2, minimo: 100, celda: (f) => eurosExactos(f.coste ?? 0) },
  ]
  const lineas = porConcepto(hechas, del)
  const abrir = (f: Fila) => navegar(`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas' })}?mes=${claveMes(mes)}&recibo=${f.recibo_id}`)
  const suman = (fs: Fila[]) => {
    const s = sumaFilas(fs)
    return `Suman ${nominas(fs.length)} · Devengado ${eurosExactos(s.devengado)} · Líquido ${eurosExactos(s.liquido)} · Cuotas empresa ${eurosExactos(s.ss_empresa)} · Coste ${eurosExactos(s.coste)}`
  }

  return (
    <Pagina titulo="Resumen del mes" frase={frase} prueba="laboral-nominas-resumen"
      secundarios={<BotonEnlace a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-va' })}?mes=${claveMes(mes)}`}>Cómo va el mes</BotonEnlace>}
      principal={<BotonEnlace variante="principal" a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas' })}?mes=${claveMes(mes)}`}>Calcular todas</BotonEnlace>}>
      <SelectorMes mes={mes} maximo={sumaMeses({ anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 }, 1)} irMes={(m) => pon({ mes: claveMes(m) })} />
      <DePrueba oficial={v.oficial} />
      {sin > 0 && (
        <p className="s-aviso-lista" data-tono="duda" data-prueba="nom-res-fuera">
          {sin === 1 ? 'Hay 1 nómina sin calcular: su dinero no está en estas cifras.' : `Hay ${sin} nóminas sin calcular: su dinero no está en estas cifras.`}
        </p>
      )}
      {hechas.length > 0 && (
        <>
          <div className="lab-nom-dos">
            <Tarjeta titulo="Lo que cobran">
              <p className="lab-nom-cifra" data-prueba="nom-res-liquido">{eurosExactos(t.liquido)}</p>
              <Cuenta etiqueta="Del devengado al líquido" filas={[
                { texto: 'Devengado', importe: t.devengado },
                { texto: 'Su Seguridad Social', importe: t.ss_trabajador, resta: true },
                { texto: 'IRPF', importe: t.irpf, resta: true },
                ...(t.otros ? [{ texto: 'Otros descuentos', importe: t.otros, resta: true }] : []),
                { texto: 'Líquido', importe: t.liquido, total: true },
              ]} />
            </Tarjeta>
            <Tarjeta titulo="Lo que le cuesta a la empresa">
              <Cuenta etiqueta="Coste para la empresa" filas={[
                { texto: 'Devengado', importe: t.devengado },
                { texto: 'Cuotas de la empresa', importe: t.ss_empresa },
                ...(t.pago_delegado !== 0 ? [{ texto: 'Pago delegado', importe: t.pago_delegado, resta: true }] : []),
                { texto: 'Coste', importe: t.coste, total: true },
              ]} />
            </Tarjeta>
          </div>
          <FiltrosLista>
            <FiltroSelector etiqueta="Agrupado por" valor={por ?? ''} opciones={AGRUPAR} alCambiar={(x) => pon({ por: x })} />
          </FiltrosLista>
          {grupos(hechas, del, por).map((g) => (
            <section key={g.nombre} className="lab-nom-grupo" data-prueba="nom-res-grupo">
              {por && <h2>{g.nombre === 'Sin dato' ? g.nombre : `${ANTE[por] ?? ''}${g.nombre}`}</h2>}
              <TablaLista etiqueta={por ? `Nóminas: ${g.nombre}` : 'Nóminas del mes'} columnas={columnas} filas={g.filas} clave={(f) => f.recibo_id!} nombre={(f) => f.nombre} alAbrir={abrir} movil={movil}
                tarjeta={(f) => (
                  <span className="lab-nom-tarjeta"><strong>{f.nombre}</strong>
                    <span>Líquido {eurosExactos(f.liquido ?? 0)} · devengado {eurosExactos(f.devengado ?? 0)}</span>
                    <span className="lab-nom-apoyo">Coste {eurosExactos(f.coste ?? 0)}</span>
                  </span>
                )}
                pie={<span data-prueba="nom-res-pie">{suman(g.filas)}</span>} vacio="Nadie." />
            </section>
          ))}
          <Tarjeta titulo="Lo devengado, por conceptos">
            <dl className="lab-nom-cuenta" aria-label="Lo devengado por conceptos">
              {lineas.map((c) => (
                <div key={c.codigo}><dt>{c.nombre} <span className="lab-nom-apoyo">· {c.personas} {c.personas === 1 ? 'persona' : 'personas'}</span></dt><dd>{eurosExactos(c.total)}</dd></div>
              ))}
              <div data-total data-prueba="nom-res-devengado"><dt>Devengado</dt><dd>{eurosExactos(lineas.reduce((s, c) => s + Math.round(c.total * 100), 0) / 100)}</dd></div>
            </dl>
          </Tarjeta>
        </>
      )}
    </Pagina>
  )
}
