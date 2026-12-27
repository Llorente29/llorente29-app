// src/modules/conta/laboral/nominas/MesVista.tsx
//
// NOM2d · El mes de una empresa: una cifra (el líquido) con las cuatro partes del bruto, lo que le cuesta a la empresa, quién no
// se ha calculado y por qué, una fila por nómina y en qué paso está el mes.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { Boton } from '@/modules/conta/diseno'
import { Avatar, Caja, PantallaLaboral, Plegado, TodaviaNo, type Pestana } from '@/modules/conta/laboral/piezas/Piezas'
import { Barra, DePrueba, Dicho, Linea, type Aviso } from './comun'
import {
  PASOS, TONO, calculadas, cifraGrande, claveMes, contraElAnterior, fuera, nombreMes, partesDelBruto, sumaMeses, tituloMes,
  type DelRecibo, type Fila, type Mes, type Parte, type VistaMes,
} from './nominas'

export interface PropsMes {
  pestanas: Pestana[]
  empresa: string
  mes: Mes
  maximo: Mes
  vista: VistaMes
  del: ReadonlyMap<string, DelRecibo>
  porConfirmar: number | null
  aviso: Aviso | null
  ocupado: boolean
  impide: string[] | null
  irMes: (m: Mes) => void
  verRecibo: (id: string) => void
  verConfirmar: () => void
  calcular: (personas?: string[]) => void
  pasar: (a: string) => void
}

const SIGUIENTE = {
  borrador: { a: 'revisado', texto: 'Darlo por revisado' },
  revisado: { a: 'aprobado', texto: 'Aprobarlo' },
  aprobado: { a: 'cerrado', texto: 'Cerrarlo' },
  cerrado: null,
} as const
const AYUDA_ESTADO = {
  borrador: 'Se puede recalcular las veces que haga falta. Aprobado, ya no se toca.',
  revisado: 'Para recalcular o cambiar algo, hay que volverlo a borrador.',
  aprobado: 'Ya no se recalcula ni se borra.',
  cerrado: 'Queda guardado así.',
} as const

const necesitaConfirmar = (f: Fila) => (f.motivos ?? []).some((m) => /confirm|actividad|salario|sueldo|retención/i.test(m))

export default function MesVista(p: PropsMes) {
  const { vista: v, mes, del } = p
  const [ver, setVer] = useState<Parte>('liquido')
  const [buscar, setBuscar] = useState('')
  const [como, setComo] = useState<'lista' | 'tarjetas' | null>(null)
  const hechas = calculadas(v)
  const resto = fuera(v)
  const [entero, centimos] = cifraGrande(v.totales.liquido)
  const partes = partesDelBruto(v.totales)
  const filas = hechas.filter((f) => f.nombre.toLocaleLowerCase('es-ES').includes(buscar.trim().toLocaleLowerCase('es-ES')))
  const pie = filas.reduce((s, f) => ({
    devengado: s.devengado + (f.devengado ?? 0), ss_trabajador: s.ss_trabajador + (f.ss_trabajador ?? 0), irpf: s.irpf + (f.irpf ?? 0), otros: s.otros + (f.otros ?? 0), liquido: s.liquido + (f.liquido ?? 0),
  }), { devengado: 0, ss_trabajador: 0, irpf: 0, otros: 0, liquido: 0 })
  const estado = v.estado ?? 'borrador'
  const borrador = estado === 'borrador'
  const puedeCalcular = v.puede_modificar && borrador && v.recibos > 0
  const nominas = (n: number) => `${n} ${n === 1 ? 'nómina' : 'nóminas'}`
  const nombreParte = partes.find((x) => x.id === ver)!.texto

  const titulo = v.recibos === 0
    ? <>{tituloMes(mes)}: <b>nadie de alta</b></>
    : <>{tituloMes(mes)}: <b>{hechas.length ? `${nominas(hechas.length)} calculada${hechas.length === 1 ? '' : 's'}` : 'sin calcular'}{hechas.length && resto.length ? ` y ${resto.length} por resolver` : ''}</b></>

  const bajo = (
    <div className="lab-nom-arriba">
      <div className="lab-nom-mes" role="group" aria-label="Mes">
        <button type="button" onClick={() => p.irMes(sumaMeses(mes, -1))} disabled={claveMes(mes) <= '2023-12'} aria-label="Mes anterior" data-prueba="nom-mes-antes"><ChevronLeft size={20} aria-hidden="true" /></button>
        <b data-prueba="nom-mes">{tituloMes(mes)}</b>
        <button type="button" onClick={() => p.irMes(sumaMeses(mes, 1))} disabled={claveMes(mes) >= claveMes(p.maximo)} aria-label="Mes siguiente" data-prueba="nom-mes-despues"><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
      <div className="lab-nom-botones">
        {!!p.porConfirmar && <Boton className="lab-nom-sol" data-prueba="nom-ir-confirmar" onClick={p.verConfirmar}>{p.porConfirmar === 1 ? 'Confirmar 1 dato' : `Confirmar ${p.porConfirmar} datos`}</Boton>}
        {p.porConfirmar === 0 && v.recibos > 0 && <Boton data-prueba="nom-ir-confirmar" onClick={p.verConfirmar}>Sueldos y retenciones</Boton>}
        {puedeCalcular && <Boton data-prueba="nom-calcular" disabled={p.ocupado} onClick={() => p.calcular()}>{p.ocupado ? 'Calculando…' : v.filas.some((f) => f.recibo_id) ? 'Volver a calcular' : 'Calcular el mes'}</Boton>}
      </div>
    </div>
  )

  const lista = como ?? 'auto'
  // Sin elegir: lista en el ordenador y tarjetas en el móvil (lo decide el CSS); el botón marcado dice cuál se ve.
  const marcada = como ?? (window.matchMedia('(max-width: 760px)').matches ? 'tarjetas' : 'lista')
  return (
    <PantallaLaboral pestanas={p.pestanas} actual="nominas" titulo={titulo} prueba="laboral-nominas"
      apoyo={v.recibos ? `${p.empresa} tiene ${v.personas} ${v.personas === 1 ? 'persona' : 'personas'} de alta este mes.` : `${p.empresa} no tiene a nadie con contrato ni de alta este mes.`} bajoTitulo={bajo}>
      <DePrueba oficial={v.oficial} />
      <Dicho aviso={p.aviso} />

      {hechas.length > 0 && (
        <Caja etiqueta="Resumen del mes">
          <div className="lab-nom-dos">
            <div style={{ minWidth: 0 }}>
              <p className="lab-nom-rotulo">Líquido: lo que cobran</p>
              <p className="lab-nom-grande" data-prueba="nom-liquido">{entero}<small>,{centimos} €</small></p>
              <p className="lab-nom-linea"><span>Sale del bruto, que es de</span><b>{eurosExactos(v.totales.devengado)}</b></p>
              <Barra partes={partes} />
              <div className="lab-nom-partes">
                {partes.map((x) => (
                  <button key={x.id} type="button" aria-pressed={ver === x.id} onClick={() => setVer(x.id)} data-prueba={`nom-parte-${x.id}`}>
                    <span><i data-tono={TONO[x.id]} aria-hidden="true" />{x.texto}</span><b>{eurosExactos(x.importe)}</b>
                  </button>
                ))}
              </div>
            </div>
            <div className="lab-nom-coste" data-prueba="nom-coste">
              <h2>Lo que le cuesta a la empresa</h2>
              <Linea texto="Bruto" importe={v.totales.devengado} />
              <Linea texto="Seguridad Social de la empresa" importe={v.totales.ss_empresa} />
              {v.totales.pago_delegado !== 0 && <Linea texto="Menos el pago delegado" importe={-v.totales.pago_delegado} />}
              <hr />
              <Linea texto="Coste" importe={v.totales.coste} fuerte />
              {v.provisionales > 0 && <p className="lab-nom-nota">Sale provisional: Sumied todavía no calcula la retención por su cuenta y usa la que se ha confirmado.</p>}
            </div>
          </div>
        </Caja>
      )}

      {resto.length > 0 && (
        <section className="lab-nom-sin" data-prueba="nom-sin-calcular">
          <h2>{resto.length === 1 ? 'Una nómina sin calcular' : `${resto.length} nóminas sin calcular`}</h2>
          {hechas.length > 0 && <p>Su dinero no está en las cifras de arriba.</p>}
          <div>
            {resto.map((f) => (
              <article key={`${f.employee_id}:${f.contrato_id}`} data-confirmar={necesitaConfirmar(f) || undefined}>
                <span className="lab-nom-quien"><Avatar nombre={f.nombre} /><b>{f.nombre}</b></span>
                <p>{f.motivos?.length ? f.motivos.join(' ') : 'Falta calcularla.'}{f.cambios.length ? ` ${f.cambios.join(' ')}` : ''}</p>
                <div className="lab-nom-botones">
                  {necesitaConfirmar(f) && <Boton onClick={p.verConfirmar}>Ir a confirmarlo</Boton>}
                  {puedeCalcular && <Boton variante="enlace" disabled={p.ocupado} onClick={() => p.calcular([f.employee_id])}>Calcular</Boton>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {hechas.length > 0 && (
        <Caja etiqueta="Las nóminas">
          <div className="lab-nom-cabeza">
            <div style={{ flex: 1, minWidth: 220 }}>
              <h2>{nombreParte} de cada persona</h2>
              <p>Suman {eurosExactos(v.totales[ver])}. Pulsa un nombre para abrir su recibo.</p>
            </div>
            <input className="s-control" aria-label="Buscar a una persona" placeholder="Buscar a una persona" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            <div className="lab-segmentado" role="group" aria-label="Cómo verlo">
              <button type="button" aria-pressed={marcada === 'lista'} onClick={() => setComo('lista')}>Lista</button>
              <button type="button" aria-pressed={marcada === 'tarjetas'} onClick={() => setComo('tarjetas')}>Tarjetas</button>
            </div>
          </div>
          <div className="lab-nom-filas" data-como={lista}>
            <div className="lab-nom-tabla" role="table" aria-label="Nóminas del mes">
              <div className="lab-nom-tr lab-nom-th" role="row">
                <span role="columnheader">Persona</span><span role="columnheader">Bruto</span><span role="columnheader">Seg. Social</span><span role="columnheader">IRPF</span>
                <span role="columnheader">Otros</span><span role="columnheader">Líquido</span><span role="columnheader">Contra {nombreMes(sumaMeses(mes, -1))}</span>
              </div>
              {filas.map((f) => (
                <div key={f.recibo_id} className="lab-nom-tr" role="row" data-prueba="nom-fila">
                  <span role="cell" className="lab-nom-quien"><Avatar nombre={f.nombre} /><button type="button" className="lab-nom-nombre" onClick={() => p.verRecibo(f.recibo_id!)}>{f.nombre}</button></span>
                  <span role="cell">{eurosExactos(f.devengado ?? 0)}</span>
                  <span role="cell" data-si={ver === 'ss_trabajador' || undefined}>{eurosExactos(f.ss_trabajador ?? 0)}</span>
                  <span role="cell" data-si={ver === 'irpf' || undefined}>{eurosExactos(f.irpf ?? 0)}</span>
                  <span role="cell" data-si={ver === 'otros' || undefined}>{eurosExactos(f.otros ?? 0)}</span>
                  <b role="cell" data-si={ver === 'liquido' || undefined}>{eurosExactos(f.liquido ?? 0)}</b>
                  <span role="cell" className="lab-nom-cambio">{contraElAnterior(v, del, f.employee_id)}</span>
                </div>
              ))}
              <div className="lab-nom-tr lab-nom-pie" role="row">
                <span role="cell">{filas.length === hechas.length ? `Suman ${nominas(hechas.length)}` : `Suman las que ves: ${filas.length} de ${hechas.length}`}</span>
                <span role="cell">{eurosExactos(pie.devengado)}</span><span role="cell">{eurosExactos(pie.ss_trabajador)}</span><span role="cell">{eurosExactos(pie.irpf)}</span>
                <span role="cell">{eurosExactos(pie.otros)}</span><span role="cell">{eurosExactos(pie.liquido)}</span><span role="cell" />
              </div>
            </div>
            <div className="lab-nom-tarjetas">
              {filas.map((f) => (
                <button key={f.recibo_id} type="button" onClick={() => p.verRecibo(f.recibo_id!)} data-prueba="nom-tarjeta">
                  <span className="lab-nom-quien"><Avatar nombre={f.nombre} /><b>{f.nombre}</b></span>
                  <span className="lab-nom-importe">{eurosExactos(f[ver] ?? 0)}</span>
                  <small>{ver === 'liquido' ? `Bruto ${eurosExactos(f.devengado ?? 0)}` : `${nombreParte} de un bruto de ${eurosExactos(f.devengado ?? 0)}`}</small>
                  <small>{contraElAnterior(v, del, f.employee_id)}</small>
                </button>
              ))}
              <p className="lab-nom-linea" data-fuerte><span>{filas.length === hechas.length ? `Suman ${nominas(hechas.length)}` : `Suman las que ves: ${filas.length} de ${hechas.length}`}</span><b>{eurosExactos(pie[ver])}</b></p>
            </div>
          </div>
          {filas.length === 0 && <p className="lab-nom-nota">Nadie con ese nombre entre las nóminas calculadas.</p>}
        </Caja>
      )}

      {v.sin_empresa > 0 && (
        <p className="lab-nom-nota" data-prueba="nom-sin-empresa">
          En el despacho hay {v.sin_empresa === 1 ? '1 persona' : `${v.sin_empresa} personas`} sin empresa puesta. No {v.sin_empresa === 1 ? 'sale' : 'salen'} en las nóminas de nadie. <Link to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'empresas' })}>Ponerles empresa</Link>
        </p>
      )}

      {v.estado && (
        <Caja etiqueta="Estado del mes" titulo={`El mes está en ${estado}`} apoyo={AYUDA_ESTADO[estado]}>
          {v.puede_modificar && (
            <div className="lab-nom-botones">
              {SIGUIENTE[estado] && <Boton data-prueba="nom-estado" disabled={p.ocupado} onClick={() => p.pasar(SIGUIENTE[estado]!.a)}>{SIGUIENTE[estado]!.texto}</Boton>}
              {estado === 'revisado' && <Boton variante="enlace" disabled={p.ocupado} onClick={() => p.pasar('borrador')}>Volver a borrador</Boton>}
            </div>
          )}
          <ol className="lab-nom-pasos">
            {PASOS.map((x, i) => <li key={x.id} data-si={i <= PASOS.findIndex((y) => y.id === estado) || undefined}><b>{x.nombre}</b>{x.texto}</li>)}
          </ol>
          {p.impide && (
            <div className="lab-nom-impide" role="alert" data-prueba="nom-impide"><b>Todavía no se puede</b><ul>{p.impide.map((t) => <li key={t}>{t}</li>)}</ul></div>
          )}
        </Caja>
      )}

      <div className="lab-nom-rejilla">
        <TodaviaNo titulo="¿Sale lo mismo que en Cegid?" que="Iguales, distintas y sin comparar, que suman las personas del mes; en cada distinta, la primera cifra que se separa. Y los meses seguidos iguales: hacen falta 3 antes de pasarse a Sumied." cuando="la comparación con Cegid" />
        <TodaviaNo titulo="Los recibos en PDF" que="El modelo oficial, de una persona o de todo el mes. Mientras las nóminas las haga Cegid, cada hoja saldrá marcada como «Prueba»." cuando="el recibo oficial" />
      </div>

      <Plegado titulo="Lo que Cegid hace con las nóminas y aquí todavía no está" resumen="Retención propia, bajas, pagas extra, atrasos, finiquitos, pagos, Seguridad Social y contabilidad.">
        <div className="lab-nom-rejilla">
          <TodaviaNo titulo="Calcular la retención de cada uno" que="Con su modelo 145 y lo que va a cobrar en el año. Hasta entonces nada se puede aprobar." cuando="el cálculo del IRPF" />
          <TodaviaNo titulo="Meses con baja médica, permiso sin sueldo o ERTE" que="Con sus bases y lo que se descuenta de los seguros sociales." cuando="las bajas y ausencias" />
          <TodaviaNo titulo="Pagas extra aparte, atrasos y finiquitos" que="Cada uno con su recibo, también los salarios de tramitación." cuando="las nóminas especiales" />
          <TodaviaNo titulo="Contratos con reglas propias" que="Formación, prácticas, bonificados, pluriempleo y otros regímenes. Hoy salen sin calcular y dicen por qué." cuando="los casos especiales" />
          <TodaviaNo titulo="Pagar las nóminas" que="El fichero para el banco y la marca de «pagada»." cuando="los pagos al banco" />
          <TodaviaNo titulo="Los seguros sociales del mes" que="El envío a la Seguridad Social y sus tramos." cuando="el envío a la Seguridad Social" />
          <TodaviaNo titulo="El asiento en contabilidad" que="Uno por mes, cuando las nóminas sean las de Sumied." cuando="el paso de Cegid a Sumied" />
          <TodaviaNo titulo="El recibo en el portal del trabajador" que="Cada uno ve los suyos." cuando="el portal del trabajador" />
        </div>
      </Plegado>
      <Plegado titulo="Nóminas subidas en PDF" resumen="El coste por persona de los PDF que ya se han subido.">
        <Link to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-pdf' })} data-prueba="nom-pdf">Abrir las nóminas en PDF</Link>
      </Plegado>
    </PantallaLaboral>
  )
}
