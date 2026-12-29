// supabase/functions/_shared/lecturaConRepaso.ts
//
// MIG1d (Julio, 23/12) · LEER UNA FACTURA CON EL MODELO BARATO, SIN FIARSE DE UNA SOLA LECTURA.
//   1. El barato la lee entera y, a la vez y por su cuenta, solo la cabecera (sin líneas cuesta una décima de céntimo).
//   2. Si las dos coinciden en lo que distingue una factura de otra (NIF, número, fecha y total) y todo cuadra, vale.
//   3. Si no coinciden o algo no cuadra (lecturaEscalado.ts), la lee el modelo de repaso.
//   4. Lo del repaso tiene que coincidir con alguna de las baratas. Si no, sale con «duda» y no se guarda sola: un número
//      mal leído es justo lo que deja pasar una repetida.
// La cortada (más líneas de las que caben) no se paga entera otra vez: se queda en su cabecera, leída dos veces igual.
// Puro: la llamada a la IA entra por parámetro (tests/conta/mig1/lecturaConRepaso.test.ts).

import { leerFactura, queEsLeido, type Lectura, type LecturaModelo } from './lecturaFactura.ts';
import { esCortada } from './lecturaPorPartes.ts';
import { EsperaLote } from './lecturaLote.ts';
import { motivosDeRepaso, type MotivoRepaso, type Uso } from './lecturaEscalado.ts';
import { validate, type ParsedDoc } from './ocrAlbaranNucleo.ts';

export type Leida = { parsed: ParsedDoc | null; raw: unknown; esperadas?: number | null; paginas?: number | null } | { error: string; status: number };
export type Buena = Exclude<Leida, { error: string }>;
export type Que = 'entera' | 'cabecera';
export type Campo = 'nif' | 'numero' | 'fecha' | 'total' | 'moneda';
export type Motivo = MotivoRepaso | 'fallo' | 'no_coincide';
/** Cada llamada que se ha hecho: para contar lo que cuesta de verdad una factura. */
export type Llamada = { modelo: string; que: Que; usage: Uso | null };
export type Resultado = {
  /** La lectura que vale (de una cortada, su cabecera sin líneas). */
  r: Leida;
  modelo: string;
  /** La respuesta cortada, si la factura no cabe en una: sus líneas van por páginas. */
  cortada: unknown | null;
  motivos: Motivo[];
  /** Los campos que no ha confirmado otra lectura. */
  distintos: Campo[];
  /** No ha habido otra lectura con la que comparar. */
  sinConfirmar: boolean;
  llamadas: Llamada[];
};

type Claves = Record<Campo, string | number | null>;
const CAMPOS: Campo[] = ['nif', 'numero', 'fecha', 'total', 'moneda'];
const NOMBRE: Record<Campo, string> = { nif: 'el NIF del proveedor', numero: 'el número', fecha: 'la fecha', total: 'el total', moneda: 'la moneda' };

const buena = (r: Leida | null): Buena | null => (r && !('error' in r) && !esCortada(r.raw) && r.parsed?.document ? r : null);
const lecturaDe = (r: Buena, hoy: string): Lectura => leerFactura(r.parsed as unknown as LecturaModelo, { hoy });

function clavesDe(r: Buena, hoy: string): Claves {
  const f = lecturaDe(r, hoy).factura;
  // El signo del abono lo pone la app: no es una diferencia de lectura.
  return { nif: f.proveedor.nif, numero: f.numeroClave, fecha: f.fecha, total: f.total == null ? null : Math.abs(Math.round(f.total * 100)), moneda: f.moneda ?? 'EUR' };
}
/** NOC1 · Que algo NO es una factura lo tienen que decir dos lecturas: si no, no lo dice ninguna (y se trata como una factura). */
function conClaseConfirmada(r: Leida, otras: (Leida | null)[]): Leida {
  const b = buena(r);
  const f = (b?.parsed as unknown as LecturaModelo | undefined)?.factura;
  const clase = queEsLeido(f?.document_kind);
  if (!b || !clase || clase === 'factura' || otras.some((o) => queEsLeido((buena(o)?.parsed as unknown as LecturaModelo | undefined)?.factura?.document_kind) === clase)) return r;
  return { ...b, parsed: { ...b.parsed, factura: { ...f, document_kind: null } } as unknown as ParsedDoc };
}
const distintosDe = (a: Claves, otras: Claves[]): Campo[] => CAMPOS.filter((k) => !otras.some((o) => o[k] === a[k]));

function motivosDe(r: Leida, hoy: string): Motivo[] {
  if ('error' in r) return ['fallo'];
  const b = buena(r);
  return b ? motivosDeRepaso(b.parsed, validate(b.parsed!), lecturaDe(b, hoy).confianza) : ['sin_lectura'];
}

export async function leerConRepaso(x: { leer: (modelo: string, que: Que) => Promise<Leida>; primero: string; repaso: string; hoy: string }): Promise<Resultado> {
  const llamadas: Llamada[] = [];
  let caida: unknown = null;
  const leer = async (modelo: string, que: Que): Promise<Leida> => {
    try {
      const r = await x.leer(modelo, que);
      llamadas.push({ modelo, que, usage: 'raw' in r ? (r.raw as { usage?: Uso } | null)?.usage ?? null : null });
      return r;
    } catch (e) {
      if (e instanceof EsperaLote) throw e; // LOT1: no ha fallado, aún no ha llegado
      caida = e; return { error: String(e), status: 0 };
    }
  };

  const [entera, cabecera] = await Promise.all([leer(x.primero, 'entera'), leer(x.primero, 'cabecera')]);
  const cortada = 'raw' in entera && esCortada(entera.raw) ? entera.raw : null;
  // De una cortada vale la cabecera, y la confirma otra cabecera.
  const una = cortada ? cabecera : entera;
  const dos = cortada ? await leer(x.primero, 'cabecera') : cabecera;
  const baratas = [una, dos].map(buena).filter((b): b is Buena => !!b).map((b) => clavesDe(b, x.hoy));

  const motivos = motivosDe(una, x.hoy);
  const distintos = baratas.length === 2 ? distintosDe(baratas[0], [baratas[1]]) : [];
  if (distintos.length) motivos.push('no_coincide');
  else if (buena(una) && !buena(dos)) motivos.push('no_coincide');
  if (!motivos.length) return { r: conClaseConfirmada(una, [dos]), modelo: x.primero, cortada, motivos, distintos: [], sinConfirmar: false, llamadas };

  const otra = await leer(x.repaso, cortada ? 'cabecera' : 'entera');
  // Con el de repaso también puede no caber: entonces, su cabecera.
  const cortadaDos = 'raw' in otra && esCortada(otra.raw) && !cortada ? otra.raw : null;
  const ultima = cortadaDos ? await leer(x.repaso, 'cabecera') : otra;
  const b = buena(ultima);
  if (b) {
    const c = clavesDe(b, x.hoy);
    return { r: conClaseConfirmada(ultima, [una, dos]), modelo: x.repaso, cortada: cortada ?? cortadaDos, motivos, distintos: baratas.length ? distintosDe(c, baratas) : [], sinConfirmar: !baratas.length, llamadas };
  }
  // El repaso no ha podido: vale la barata si la hay, con lo que no coincidía a la vista.
  if (buena(una)) return { r: conClaseConfirmada(una, [dos]), modelo: x.primero, cortada, motivos, distintos, sinConfirmar: baratas.length < 2, llamadas };
  if (caida && 'error' in ultima && ultima.status === 0) throw caida;
  return { r: ultima, modelo: x.repaso, cortada: null, motivos, distintos: [], sinConfirmar: true, llamadas };
}

/** Lo que no se ha confirmado, a la lectura: distinto es «duda» y sin confirmar, «probable». Con ninguna de las dos se guarda sola. */
export function conLoNoConfirmado(l: Lectura, x: { distintos: Campo[]; sinConfirmar: boolean }): Lectura {
  if (!x.distintos.length && !x.sinConfirmar) return l;
  const grave = x.distintos.length > 0;
  const texto = grave
    ? `He leído la factura más de una vez y no me sale lo mismo en ${x.distintos.map((k) => NOMBRE[k]).join(', ').replace(/, ([^,]*)$/, ' y $1')}: compruébalo en el papel.`
    : 'Solo he podido leerla una vez: comprueba el número, la fecha y el total en el papel.';
  return {
    ...l,
    comprobaciones: [...l.comprobaciones, { id: grave ? 'lecturas_distintas' : 'una_lectura', ok: false, grave, texto }],
    confianza: grave || l.confianza === 'duda' ? 'duda' : 'probable',
    porque: l.confianza === 'seguro' ? [texto] : [...l.porque, texto],
  };
}
