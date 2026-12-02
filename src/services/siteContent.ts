import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'

const MEMORY_CACHE = new Map<string, { data: any; expiresAt: number }>()
const DEFAULT_TTL_MS = 10 * 60 * 1000 // 10 minutes

/**
 * Generic storage & memory cache utility for lightning-fast synchronous cache hits
 */
export const smartCache = {
  get<T>(key: string, storage: 'session' | 'local' = 'session'): T | null {
    // 1. Check in-memory map
    const inMem = MEMORY_CACHE.get(key)
    if (inMem && Date.now() < inMem.expiresAt) {
      return inMem.data as T
    }

    // 2. Check web storage
    try {
      const store = storage === 'local' ? window.localStorage : window.sessionStorage
      const raw = store.getItem(key)
      if (!raw) return null

      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && 'data' in parsed && 'expiresAt' in parsed) {
        if (Date.now() < parsed.expiresAt) {
          // Warm up in-memory cache
          MEMORY_CACHE.set(key, { data: parsed.data, expiresAt: parsed.expiresAt })
          return parsed.data as T
        } else {
          store.removeItem(key)
          return null
        }
      }
      return parsed as T
    } catch {
      return null
    }
  },

  set<T>(
    key: string,
    data: T,
    ttlMs: number = DEFAULT_TTL_MS,
    storage: 'session' | 'local' = 'session',
  ): void {
    const expiresAt = Date.now() + ttlMs
    MEMORY_CACHE.set(key, { data, expiresAt })

    try {
      const store = storage === 'local' ? window.localStorage : window.sessionStorage
      store.setItem(key, JSON.stringify({ data, expiresAt }))
    } catch {
      // Ignore quota exceeded errors
    }
  },

  remove(key: string, storage: 'session' | 'local' = 'session'): void {
    MEMORY_CACHE.delete(key)
    try {
      const store = storage === 'local' ? window.localStorage : window.sessionStorage
      store.removeItem(key)
    } catch {
      // Ignore
    }
  },

  clearAll(): void {
    MEMORY_CACHE.clear()
    try {
      sessionStorage.clear()
    } catch {
      // Ignore
    }
  },
}

const CACHE_KEYS = {
  SITE_CONTENT: 'site_content_cache_v6',
  FEATURED_CATEGORIES: 'featured_categories_cache_v5',
  ALL_CATEGORIES: 'all_categories_cache_v5',
  EXCHANGE_POLICY: 'exchange_policy_cache_v5',
  BRAND_INFO: 'brand_info_cache_v3',
}

// Chave 'site_content' em site_settings guarda um JSON { section_key: content_value }
const fetchSiteContentMap = async (): Promise<Record<string, string>> => {
  const recs = await pb.collection('site_settings').getFullList({
    filter: pb.filter('key = {:k}', { k: 'site_content' }),
    requestKey: null,
  })
  return (recs[0]?.value as Record<string, string>) || {}
}

/**
 * Fetch all CMS site_content entries with persistent cache & background stale-while-revalidate
 */
export async function getSiteContentCached(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh) {
    const cached = smartCache.get<Record<string, string>>(CACHE_KEYS.SITE_CONTENT)
    if (cached && Object.keys(cached).length > 0) {
      return cached
    }
  }

  try {
    const map = await fetchSiteContentMap()
    if (Object.keys(map).length > 0) {
      smartCache.set(CACHE_KEYS.SITE_CONTENT, map, 15 * 60 * 1000)
      return map
    }
  } catch (e) {
    console.warn('Failed to fetch site_content:', getErrorMessage(e))
  }

  return smartCache.get<Record<string, string>>(CACHE_KEYS.SITE_CONTENT) || {}
}

/**
 * Fetch featured categories for homepage with cache.
 * As categorias migram para site_settings.key='categories' (array de objetos).
 */
export async function getFeaturedCategoriesCached(forceRefresh = false): Promise<any[]> {
  if (!forceRefresh) {
    const cached = smartCache.get<any[]>(CACHE_KEYS.FEATURED_CATEGORIES)
    if (cached && cached.length > 0) {
      return cached
    }
  }

  try {
    const recs = await pb.collection('site_settings').getFullList({
      filter: pb.filter('key = {:k}', { k: 'categories' }),
      requestKey: null,
    })
    const cats = (recs[0]?.value as any[]) || []
    const featured = cats.filter((c) => c.is_featured)
    if (featured.length > 0 || cats.length > 0) {
      smartCache.set(CACHE_KEYS.FEATURED_CATEGORIES, featured, 15 * 60 * 1000)
      return featured
    }
  } catch (e) {
    console.warn('Failed to fetch featured categories:', getErrorMessage(e))
  }

  return smartCache.get<any[]>(CACHE_KEYS.FEATURED_CATEGORIES) || []
}

/**
 * Fetch all category names for header menu with cache
 */
export async function getCategoriesCached(forceRefresh = false): Promise<string[]> {
  if (!forceRefresh) {
    const cached = smartCache.get<string[]>(CACHE_KEYS.ALL_CATEGORIES)
    if (cached && cached.length > 0) {
      return cached
    }
  }

  try {
    const recs = await pb.collection('site_settings').getFullList({
      filter: pb.filter('key = {:k}', { k: 'categories' }),
      requestKey: null,
    })
    const cats = (recs[0]?.value as any[]) || []
    const names = cats.map((c: any) => c.name).sort()
    if (names.length > 0) {
      smartCache.set(CACHE_KEYS.ALL_CATEGORIES, names, 15 * 60 * 1000)
      return names
    }
  } catch (e) {
    console.warn('Failed to fetch categories:', getErrorMessage(e))
  }

  return smartCache.get<string[]>(CACHE_KEYS.ALL_CATEGORIES) || []
}

/**
 * Fetch exchange & return policy with cache
 */
export async function getExchangePolicyCached(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh) {
    const cached = smartCache.get<string>(CACHE_KEYS.EXCHANGE_POLICY)
    if (cached) {
      return cached
    }
  }

  try {
    const content = await getSiteContentCached(forceRefresh)
    const value = content.exchange_return_policy || null
    if (value) {
      smartCache.set(CACHE_KEYS.EXCHANGE_POLICY, value, 30 * 60 * 1000)
      return value
    }
  } catch (e) {
    console.warn('Failed to fetch exchange policy:', getErrorMessage(e))
  }

  return smartCache.get<string>(CACHE_KEYS.EXCHANGE_POLICY) || null
}

export interface BrandSettings {
  brandName: string
  brandColor?: string
  brandFontSize?: string
  emailHeaderBrandName?: string
  emailHeaderTagline?: string
}

/**
 * Invalidate all site_content and brand cache so edits reflect instantly
 */
export function invalidateSiteContentCache(): void {
  smartCache.remove(CACHE_KEYS.SITE_CONTENT, 'session')
  smartCache.remove(CACHE_KEYS.SITE_CONTENT, 'local')
  smartCache.remove(CACHE_KEYS.BRAND_INFO, 'session')
  smartCache.remove(CACHE_KEYS.BRAND_INFO, 'local')
  // Notify any active listeners in the window
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('brand_name_changed'))
  }
}

/**
 * Fetch brand info with persistent caching and fallback to default "Meyve"
 */
export async function getBrandInfoCached(forceRefresh = false): Promise<BrandSettings> {
  const fallback: BrandSettings = {
    brandName: 'Meyve',
    brandColor: '#2D0B0B',
    brandFontSize: '32px',
    emailHeaderTagline: '',
  }

  if (!forceRefresh) {
    const cached = smartCache.get<BrandSettings>(CACHE_KEYS.BRAND_INFO)
    if (cached && cached.brandName) {
      return cached
    }
  }

  try {
    const content = await getSiteContentCached(forceRefresh)
    // Distingue undefined (usa fallback) de string vazia definida explicitamente
    const emailHeaderBrandName =
      content.email_header_brand_name !== undefined
        ? content.email_header_brand_name
        : content.brand_name !== undefined
          ? content.brand_name
          : fallback.brandName

    const result: BrandSettings = {
      brandName: content.brand_name?.trim() || fallback.brandName,
      brandColor: content.brand_color?.trim() || fallback.brandColor,
      brandFontSize: content.brand_font_size?.trim() || fallback.brandFontSize,
      emailHeaderBrandName,
      emailHeaderTagline:
        content.email_header_tagline !== undefined ? content.email_header_tagline : '',
    }
    smartCache.set(CACHE_KEYS.BRAND_INFO, result, 15 * 60 * 1000)
    return result
  } catch (e) {
    console.warn('Failed to fetch brand info:', getErrorMessage(e))
    return fallback
  }
}

/**
 * Salva o mapa de conteúdo do site (usado pelo admin de textos).
 * Cria a chave 'site_content' em site_settings se ainda não existir.
 */
export async function saveSiteContentMap(map: Record<string, string>): Promise<void> {
  const recs = await pb.collection('site_settings').getFullList({
    filter: pb.filter('key = {:k}', { k: 'site_content' }),
    requestKey: null,
  })
  if (recs.length) {
    await pb.collection('site_settings').update(recs[0].id, { value: map })
  } else {
    await pb.collection('site_settings').create({ key: 'site_content', value: map })
  }
  smartCache.set(CACHE_KEYS.SITE_CONTENT, map, 15 * 60 * 1000)
}

/**
 * Salva a lista de categorias em site_settings.key='categories'.
 */
export async function saveCategories(cats: any[]): Promise<void> {
  const recs = await pb.collection('site_settings').getFullList({
    filter: pb.filter('key = {:k}', { k: 'categories' }),
    requestKey: null,
  })
  if (recs.length) {
    await pb.collection('site_settings').update(recs[0].id, { value: cats })
  } else {
    await pb.collection('site_settings').create({ key: 'categories', value: cats })
  }
  smartCache.remove(CACHE_KEYS.ALL_CATEGORIES, 'session')
  smartCache.remove(CACHE_KEYS.FEATURED_CATEGORIES, 'session')
}
