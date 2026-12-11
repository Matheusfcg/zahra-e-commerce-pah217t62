import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'

export type ProductColor = {
  id: string
  name: string
  hex_value: string
  image_url: string
}

export type ProductImage = {
  id: string
  url: string
  display_order: number
  is_cover?: boolean
}

export type ProductSize = {
  id: string
  size_name: string
  quantity: number
}

export type ProductVariant = {
  id: string
  size_name: string
  color_name: string
  quantity: number
}

export type Product = {
  id: string
  slug: string
  name: string
  price: number
  quantity: number
  description: string
  composition: string
  measurements: string
  is_promotion: boolean
  is_featured?: boolean
  show_in_carousel?: boolean
  category?: string
  weight_g?: number
  height_cm?: number
  width_cm?: number
  length_cm?: number
  product_colors: ProductColor[]
  product_images: ProductImage[]
  product_sizes?: ProductSize[]
  product_variants?: ProductVariant[]
  // Registro bruto do PocketBase (nomes dos arquivos em photos etc.)
  _raw?: any
}

const CACHE_TTL = 5 * 60 * 1000 // 5 minutes
const cache = new Map<string, { data: any; timestamp: number }>()

export function clearProductsCache() {
  cache.clear()
}

async function fetchWithCache<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const cached = cache.get(key)
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data
  }
  const data = await fetcher()
  cache.set(key, { data, timestamp: Date.now() })
  return data
}

const fileUrl = (rec: any, filename: string, thumb?: string) => {
  if (!filename) return null
  const base = `${pb.baseUrl}/api/files/${rec.collectionId}/${rec.id}/${filename}`
  return thumb ? `${base}?thumb=${thumb}` : base
}

// Paleta de apoio: no Skip Cloud as cores são texto livre em product_variants.color
// (sem hex). Mapeamos os nomes usados pela loja para um tom aproximado.
const COLOR_HEX: Record<string, string> = {
  preto: '#1c1c1c',
  preta: '#1c1c1c',
  branco: '#f5f2ec',
  branca: '#f5f2ec',
  'off white': '#f1ede4',
  marrom: '#6b4a2f',
  'marrom café': '#4b3221',
  caramelo: '#b06f2d',
  marsala: '#8e4a4f',
  verde: '#3f6b4a',
  'verde oliva': '#6b6b3a',
  'verde militar': '#556049',
  jeans: '#46658c',
  bege: '#d9c7a9',
  nude: '#e3c9b3',
  rosa: '#e0a3b0',
  vermelho: '#a83232',
  vinho: '#6e2434',
  azul: '#33456b',
  'azul marinho': '#22304d',
  cinza: '#8a8a8a',
  amarelo: '#d9b23a',
  laranja: '#c4762f',
  roxo: '#5c3a6e',
  lilás: '#a58ad1',
  dourado: '#c8a24b',
  prata: '#b8b8b8',
}

const normColorName = (name: string) => (name || '').trim().toLowerCase()

const colorHexFor = (name: string) => COLOR_HEX[normColorName(name)] || '#cbbfae'

export { normColorName }

// Tamanhos reconhecíveis da grade: PP/P/M/G/GG e numeração. Qualquer outro valor
// preenchido no campo size é tratado como NOME DE COR (a migração gravou o
// estoque de cada cor no campo size: color vazio + size "Marrom café" + stock 2).
const SIZE_TOKEN_RE =
  /^(pp|p|m|g|gg|ggg|xpp|xgg|único|unico|u|tamanho\s*único|tamanho\s*unico|one\s*size)$/i

export const colorLikeSize = (size: string): string => {
  const s = (size || '').trim()
  if (!s) return ''
  if (SIZE_TOKEN_RE.test(s)) return ''
  if (/^\d{1,3}(\.\d)?$/.test(s)) return '' // numeração (36, 40, 42...)
  return s
}

// Deriva as cores do produto a partir das variantes (campo "color" do PocketBase).
// Também aceita cores gravadas no campo size (color vazio + size = nome de cor).
// Cores sem registro na grade continuam sendo listadas — o bloqueio por estoque é
// decidido na tela, pela regra do Estoque Total.
const deriveColors = (variants: ProductVariant[], coverUrl?: string): ProductColor[] => {
  const seen = new Map<string, ProductColor>()
  for (const v of variants) {
    const rawName = v.color_name.trim() || colorLikeSize(v.size_name)
    const key = normColorName(rawName)
    if (!key || seen.has(key)) continue
    seen.set(key, {
      id: `color-${key.replace(/\s+/g, '-')}`,
      name: rawName,
      hex_value: colorHexFor(rawName),
      image_url: coverUrl || '',
    })
  }
  return Array.from(seen.values())
}

// Normaliza um registro products (+ product_variants expandidas) no formato Product da UI.
// image_urls (JSON, migrado do Supabase) é usado quando o produto ainda não tem fotos
// nativas no storage do Skip Cloud.
export const mapProduct = (rec: any): Product => {
  const imageUrls: string[] = Array.isArray(rec.image_urls) ? rec.image_urls : []
  const photos: string[] = Array.isArray(rec.photos) ? rec.photos : []

  const product_images: ProductImage[] =
    photos.length > 0
      ? photos.map((f, i) => ({
          id: `${rec.id}-photo-${i}`,
          url: fileUrl(rec, f),
          display_order: i,
          is_cover: i === 0,
        }))
      : imageUrls.map((u, i) => ({
          id: `${rec.id}-img-${i}`,
          url: u,
          display_order: i,
          is_cover: i === 0,
        }))

  // A relação product_variants aponta da variante para o produto (variant.product),
  // então o PocketBase só expande a BACK-RELATION "product_variants_via_product".
  // "expand=product_variants" no produto volta vazio (bug da v0.0.293).
  const variants: ProductVariant[] = (
    rec.expand?.product_variants_via_product ||
    rec.expand?.product_variants ||
    []
  ).map((v: any) => {
    let size = (v.size || '').trim()
    let color = (v.color || '').trim()
    // Migração gravou o estoque por cor no campo size (color vazio, size = cor).
    // Normaliza: vira cor + "Tamanho Único" para a grade funcionar na vitrine.
    if (!color && colorLikeSize(size)) {
      color = size
      size = 'Tamanho Único'
    }
    return {
      id: v.id,
      size_name: size,
      color_name: color,
      quantity: v.stock ?? 0,
    }
  })

  // Regra de estoque: grade zerada + Estoque Total positivo => produto DISPONÍVEL.
  const totalVariantStock = variants.reduce((acc, v) => acc + (v.quantity || 0), 0)
  const effectiveQuantity =
    totalVariantStock === 0 && (rec.stock_total ?? 0) > 0
      ? rec.stock_total
      : variants.reduce(
          (acc, v) => acc + (v.quantity || 0),
          (rec.stock_total ?? 0) > 0 && totalVariantStock === 0 ? 0 : 0,
        ) ||
        (rec.stock_total ?? 0)

  return {
    id: rec.id,
    slug: rec.slug,
    name: rec.name,
    price: Number(rec.price || 0),
    quantity: effectiveQuantity,
    description: rec.description || '',
    composition: rec.composition || '',
    measurements: rec.measurements || '',
    is_promotion: !!rec.is_promotion,
    is_featured: !!rec.is_featured,
    show_in_carousel: !!rec.show_in_carousel,
    category: rec.category || '',
    weight_g: rec.weight_g || 0,
    height_cm: rec.height_cm || 0,
    width_cm: rec.width_cm || 0,
    length_cm: rec.length_cm || 0,
    product_colors: deriveColors(variants, product_images[0]?.url),
    product_images,
    product_sizes: [],
    product_variants: variants,
    _raw: rec,
  }
}

const EXPAND = 'product_variants_via_product'

const mapAll = (recs: any[]): Product[] => recs.map(mapProduct)

export async function getFeaturedProducts() {
  return fetchWithCache('featured', async () => {
    try {
      const recs = await pb.collection('products').getList(1, 4, {
        filter: 'is_featured = true',
        sort: '-created',
        expand: EXPAND,
        requestKey: null,
      })
      return mapAll(recs.items)
    } catch (err) {
      console.error('getFeaturedProducts:', getErrorMessage(err))
      return []
    }
  })
}

export async function getProducts(category?: string, isPromotion?: boolean) {
  const key = `products-${category || 'all'}-${isPromotion || 'all'}`
  return fetchWithCache(key, async () => {
    try {
      const filters: string[] = []
      const params: Record<string, unknown> = {}
      if (category) {
        filters.push('category ~ {:cat}')
        params.cat = category
      }
      if (isPromotion) {
        filters.push('is_promotion = true')
      }
      const recs = await pb.collection('products').getFullList({
        filter: filters.join(' && ') || undefined,
        sort: '-created',
        expand: EXPAND,
        requestKey: null,
      })
      return mapAll(recs)
    } catch (err) {
      console.error('getProducts:', getErrorMessage(err))
      return []
    }
  })
}

export async function getProductBySlug(slug: string) {
  return fetchWithCache(`product-slug-${slug}`, async () => {
    const recs = await pb.collection('products').getFullList({
      filter: pb.filter('slug = {:s}', { s: slug }),
      expand: EXPAND,
      limit: 1,
      requestKey: null,
    })
    if (!recs.length) throw new Error('Produto não encontrado')
    return mapProduct(recs[0])
  })
}

export async function getProductByName(name: string) {
  return fetchWithCache(`product-name-${name}`, async () => {
    try {
      const recs = await pb.collection('products').getFullList({
        filter: pb.filter('name ~ {:n}', { n: name }),
        expand: EXPAND,
        limit: 1,
        requestKey: null,
      })
      return recs.length ? mapProduct(recs[0]) : null
    } catch (err) {
      console.error('getProductByName:', getErrorMessage(err))
      return null
    }
  })
}

export async function getCarouselProducts() {
  return fetchWithCache('carousel', async () => {
    try {
      const recs = await pb.collection('products').getList(1, 5, {
        filter: 'show_in_carousel = true',
        sort: '-created',
        expand: EXPAND,
        requestKey: null,
      })
      return mapAll(recs.items)
    } catch (err) {
      console.error('getCarouselProducts:', getErrorMessage(err))
      return []
    }
  })
}

export async function getHighlightedProducts() {
  return fetchWithCache('highlighted', async () => {
    try {
      const recs = await pb.collection('products').getList(1, 8, {
        filter: 'show_in_carousel = true || is_featured = true',
        sort: '-created',
        expand: EXPAND,
        requestKey: null,
      })
      return mapAll(recs.items)
    } catch (err) {
      console.error('getHighlightedProducts:', getErrorMessage(err))
      return []
    }
  })
}

export async function getMixedCollectionProducts() {
  return fetchWithCache('mixed-collection', async () => {
    try {
      const recs = await pb.collection('products').getList(1, 20, {
        sort: '-created',
        expand: EXPAND,
        requestKey: null,
      })
      const uniqueProducts: Product[] = []
      const names = new Set<string>()
      for (const product of mapAll(recs.items)) {
        if (!names.has(product.name)) {
          names.add(product.name)
          uniqueProducts.push(product)
        }
      }
      return uniqueProducts.slice(0, 6)
    } catch (err) {
      console.error('getMixedCollectionProducts:', getErrorMessage(err))
      return []
    }
  })
}

export async function getTopStockProducts() {
  return fetchWithCache('top-stock', async () => {
    try {
      const recs = await pb.collection('products').getList(1, 5, {
        sort: '-stock_total',
        expand: EXPAND,
        requestKey: null,
      })
      return mapAll(recs.items)
    } catch (err) {
      console.error('getTopStockProducts:', getErrorMessage(err))
      return []
    }
  })
}

export async function getHomepageProducts() {
  return fetchWithCache('homepage-products', async () => {
    try {
      const recs = await pb.collection('products').getList(1, 8, {
        filter: 'is_featured = true || show_in_carousel = true',
        sort: '-created',
        expand: EXPAND,
        requestKey: null,
      })
      return mapAll(recs.items)
    } catch (err) {
      console.error('getHomepageProducts:', getErrorMessage(err))
      return []
    }
  })
}
