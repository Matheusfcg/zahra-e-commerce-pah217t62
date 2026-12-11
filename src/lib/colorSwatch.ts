// Mapeia um nome de cor em texto livre (ex.: "Marrom café") para um tom visual
// usado no preview de bolinha de cor do admin. Aproximação por palavra-chave;
// fallback = tom neutro bege da loja.
const TONES: Array<[RegExp, string]> = [
  [/pret|negro|black/i, '#1c1917'],
  [/branc|white|off\s*white/i, '#fafaf9'],
  [/bege|cream|creme|nude|areia/i, '#e7dbc7'],
  [/marrom|brown|caf[eé]|chocolate|cacao|cacau/i, '#6b4226'],
  [/cinz|gray|grey/i, '#9ca3af'],
  [/azul|blue|jeans/i, '#3b5b92'],
  [/marinho|navy/i, '#1e2a4a'],
  [/verde|green|oliva/i, '#4d7c4f'],
  [/vermelh|red|vinho|bord[oô]|vinho/i, '#9b2c2c'],
  [/rosa|pink|rose/i, '#e8a0b4'],
  [/laranj|orange|terracota|terracotta|ferrugem/i, '#c26a3a'],
  [/amarel|yellow|dourad|gold|mostarda/i, '#d4a017'],
  [/roxo|purple|lil[aá]s|violet/i, '#7c5cad'],
  [/prata|silver|metalizad/i, '#c0c4c8'],
]

export const colorSwatchOf = (name: string): string => {
  const n = (name || '').trim()
  if (!n) return '#f4f1ee'
  for (const [re, hex] of TONES) if (re.test(n)) return hex
  return '#d8d1c8'
}
