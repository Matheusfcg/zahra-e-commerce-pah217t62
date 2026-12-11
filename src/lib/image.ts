/**
 * Image optimization helper utility for Meyves E-commerce
 *
 * Estratégia de carregamento:
 * - Storage do PocketBase (Skip Cloud): as fotos ficam no campo `photos` dos
 *   produtos e são servidas via /api/files/{collection}/{id}/{arquivo}. Pedimos
 *   a versão redimensionada com o parâmetro ?thumb={w}x{h}0 (ex. 600x900):
 *   o servidor gera e cacheia o thumb uma vez e a original pesada nunca chega
 *   ao visitante na vitrine. A original só é usada onde o detalhe importa
 *   (zoom na página do produto).
 * - Curling CDN: mantém resize dinâmico via /p/{w}/{h}.
 * - Lazy loading real fica no componente ProgressiveImage (loading="lazy" +
 *   decoding="async" + fade-in), com priority/eager apenas no hero.
 */

export interface OptimizeImageOptions {
  width?: number
  height?: number
  quality?: number
  format?: 'webp' | 'origin'
  resize?: 'cover' | 'contain' | 'fill'
}

/**
 * Optimizes image URLs by appending transform parameters or resizing hints.
 * Supports:
 * 1. Supabase Storage URLs: converts `/storage/v1/object/public/` to `/storage/v1/render/image/public/`
 *    with query params ?width=&quality=&height=&resize=
 * 2. Curling CDN URLs: rewrites dimensions in pathname /p/{w}/{h}
 */
export function optimizeImage(
  url: string | null | undefined,
  options: OptimizeImageOptions = {},
): string {
  if (!url) return ''

  const { width, height, quality = 80, resize, format } = options

  // Handle relative asset paths that don't exist directly or might 404
  if (url.startsWith('/assets/')) {
    return 'https://img.usecurling.com/p/800/1000?q=high%20fashion%20clothing&color=white'
  }

  // Handle Supabase Storage public URLs
  // Supabase Storage Pro on-the-fly image transformations (/render/image/) return 403 / 404
  // if image transformations are not enabled or when using standard public buckets.
  // Serving clean `/storage/v1/object/public/` URLs ensures maximum speed, reliable browser
  // HTTP caching (Cache-Control), no 403 errors, and instant visual load without freezing.
  if (url.includes('/storage/v1/render/image/public/')) {
    try {
      const cleanUrl = url
        .split('?')[0]
        .replace('/storage/v1/render/image/public/', '/storage/v1/object/public/')
      return cleanUrl
    } catch {
      return url
    }
  }

  if (url.includes('/storage/v1/object/public/')) {
    // Keep clean storage URL without broken transform endpoints or bust parameters
    try {
      const cleanUrl = url.split('?')[0]
      return cleanUrl
    } catch {
      return url
    }
  }

  // Handle PocketBase file URLs (/api/files/...): pede a versão redimensionada
  // do storage (?thumb=LARGURAxALTURA0). height=0 preserva a proporção.
  if (url.includes('/api/files/')) {
    try {
      const parsed = new URL(url, window.location.origin)
      if (width || height) {
        const w = width || Math.round((height || 800) * 0.8)
        const h = height ? height : 0
        parsed.searchParams.set('thumb', `${w}x${h}`)
      }
      return parsed.toString()
    } catch {
      return url
    }
  }

  // Handle Curling CDN URLs (e.g., https://img.usecurling.com/p/800/1000?q=...)
  if (url.includes('img.usecurling.com/p/')) {
    try {
      const parsed = new URL(url)
      const pathParts = parsed.pathname.split('/') // ['','p','800','1000']
      if (pathParts.length >= 4) {
        if (width) pathParts[2] = width.toString()
        if (height) pathParts[3] = height.toString()
        else if (width) pathParts[3] = Math.round(width * 1.25).toString()
        parsed.pathname = pathParts.join('/')
      }
      return parsed.toString()
    } catch {
      return url
    }
  }

  return url
}

/**
 * Generates an HTML srcset string for responsive images across device pixel ratios and viewports.
 * Returns empty string if the URL is not optimizable (e.g. data URI or unrecognized external URL).
 *
 * - PocketBase files (/api/files/): um thumb por largura do srcset — o servidor
 *   do storage gera cada variante uma vez e a serve cacheada.
 * - Curling CDN: resize dinâmico /p/{w}/{h}.
 * - Storage Supabase legado (fallback image_urls): sem srcset — uma única URL
 *   limpa para todo mundo.
 */
export function getOptimizedSrcSet(
  url: string | null | undefined,
  widths: number[] = [320, 480, 640, 800, 1024, 1200],
  options: Omit<OptimizeImageOptions, 'width'> = {},
): string {
  if (!url) return ''
  // Curling CDN supports dynamic /p/{w}/{h} dimensions
  if (url.includes('img.usecurling.com/p/')) {
    return widths.map((w) => `${optimizeImage(url, { ...options, width: w })} ${w}w`).join(', ')
  }

  // PocketBase file URL: um thumb por largura (height=0 preserva proporção)
  if (url.includes('/api/files/')) {
    return widths.map((w) => `${optimizeImage(url, { ...options, width: w })} ${w}w`).join(', ')
  }

  // Supabase Storage (URL direta): sem srcset — uma única URL limpa para todo mundo.
  if (url.includes('/storage/v1/')) {
    return ''
  }

  return ''
}

/**
 * Returns original un-transformed URL (for graceful fallback if transform is unavailable)
 */
export function getOriginalStorageUrl(url: string | null | undefined): string {
  if (!url) return ''
  if (url.includes('/storage/v1/render/image/public/')) {
    const withoutParams = url.split('?')[0]
    return withoutParams.replace('/storage/v1/render/image/public/', '/storage/v1/object/public/')
  }
  return url
}

/**
 * Safe image URL resolver:
 * 1. Resolves legacy relative broken paths like '/assets/image-5e348.png' or '/assets/image-*.png'
 *    to either the valid local asset or a robust fallback so images never show 404 / 403 / broken box.
 * 2. Cleans corrupted render/image URLs.
 */
export function resolveSafeImageUrl(
  url: string | null | undefined,
  fallback: string = 'https://img.usecurling.com/p/800/1000?q=high%20fashion%20clothing&color=white',
): string {
  if (!url || typeof url !== 'string' || url.trim() === '') {
    return fallback
  }

  const trimmed = url.trim()

  // Supabase render/image fallback
  if (trimmed.includes('/storage/v1/render/image/public/')) {
    return trimmed
      .split('?')[0]
      .replace('/storage/v1/render/image/public/', '/storage/v1/object/public/')
  }

  return trimmed
}
