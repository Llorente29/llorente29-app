// src/modules/conta/lib/signoRecibida.ts
//
// ABO2 (27/12) · El signo con que se ENSEÑA una recibida. Un abono de proveedor se guarda de dos formas: el leído de su PDF, en
// negativo; el traído de ERP10 en estimación, en positivo y con su clase («credit_note»). Los libros, el 303, el 130 y el 347 ya
// le dan la vuelta (ABO1); las listas que leen el importe tal cual lo sumaban. Por este número se multiplican sus importes.

export function signoRecibida(clase: unknown, total: unknown): 1 | -1 {
  return clase === 'credit_note' && Number(total ?? 0) > 0 ? -1 : 1
}
