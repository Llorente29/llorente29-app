// supabase/functions/_shared/limiteIa.ts
//
// LEC3 · La IA rechaza con un 400 tanto un documento que no entiende como una cuenta sin saldo o que ha llegado a su límite de gasto. Lo segundo no es
// culpa del documento: se para, no se le gasta el intento y se sigue cuando vuelva (31/12: el límite de diciembre dio por ilegibles cartas buenas).
export const sinSaldo = (mensaje: string): boolean => /credit|billing|usage limit|spend(ing)? limit/i.test(mensaje)
export const AVISO_LIMITE = 'La IA ha llegado a su límite de gasto. Lo pendiente se lee solo cuando se renueve o se suba.'
