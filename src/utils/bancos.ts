export interface BancoOpcion {
  valor: string
  etiqueta: string
  codigo?: string
}

export const BANCOS_CATALOGO: BancoOpcion[] = [
  { valor: 'Banco de la Nacion Argentina', etiqueta: 'Banco de la Nación Argentina' },
  { valor: 'Banco Provincia', etiqueta: 'Banco Provincia' },
  { valor: 'Banco Ciudad', etiqueta: 'Banco Ciudad' },
  { valor: 'BBVA', etiqueta: 'BBVA' },
  { valor: 'Santander', etiqueta: 'Santander' },
  { valor: 'Banco Galicia', etiqueta: 'Banco Galicia' },
  { valor: 'Banco Macro', etiqueta: 'Banco Macro' },
  { valor: 'Banco Credicoop', etiqueta: 'Banco Credicoop' },
  { valor: 'ICBC', etiqueta: 'ICBC' },
  { valor: 'HSBC', etiqueta: 'HSBC' },
  { valor: 'Banco Patagonia', etiqueta: 'Banco Patagonia' },
  { valor: 'Banco Supervielle', etiqueta: 'Banco Supervielle' },
  { valor: 'Banco Comafi', etiqueta: 'Banco Comafi' },
  { valor: 'Banco Hipotecario', etiqueta: 'Banco Hipotecario' },
  { valor: 'Banco de Cordoba', etiqueta: 'Banco de Córdoba' },
  { valor: 'Banco de Santa Fe', etiqueta: 'Banco de Santa Fe' },
  { valor: 'Banco de San Juan', etiqueta: 'Banco de San Juan' },
  { valor: 'Banco de Entre Rios', etiqueta: 'Banco de Entre Ríos' },
  { valor: 'Banco del Chaco', etiqueta: 'Banco del Chaco' },
  { valor: 'Banco de Corrientes', etiqueta: 'Banco de Corrientes' },
  { valor: 'Banco de Neuquen', etiqueta: 'Banco de Neuquén' },
  { valor: 'Otro', etiqueta: 'Otro' },
]

export const normalizarBanco = (b: any): BancoOpcion => {
  const nombre = String(
    b.CB_DESCRI || b.CB_BANCO || b.CB_DESCRIP || b.CB_NOMBRE || b.BA_DESCRI || b.BA_NOMBRE || b.DESCRI || b.BANCO || ''
  ).trim()
  const nroCta = String(b.CB_NUMCTA || b.CB_NROCUE || b.CB_NUMERO || b.CB_CUENTA || '').trim()
  const codigo = String(b.CB_CODIGO || b.BA_CODIGO || b.BC_CODIGO || '').trim()

  const etiqueta = nombre && nroCta ? `${nombre} (Cta: ${nroCta})` : nombre || `Cuenta #${codigo}`
  const valor = nombre || etiqueta
  return { valor, etiqueta, codigo }
}

export const construirMapaBancos = (bancos: BancoOpcion[]): Record<string, string> =>
  bancos.reduce((mapa: Record<string, string>, banco: BancoOpcion) => {
    if (banco.codigo) {
      mapa[banco.codigo] = banco.valor
      const codigoNumerico = Number(banco.codigo)
      if (Number.isFinite(codigoNumerico)) mapa[String(codigoNumerico)] = banco.valor
    }
    return mapa
  }, {})