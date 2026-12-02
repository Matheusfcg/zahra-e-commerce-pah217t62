import { useState, useEffect } from 'react'
import { CartItem } from '@/contexts/CartContext'
import { getProductBySlug } from '@/services/products'

export function useCartProductImages(items: CartItem[]) {
  const [imagesMap, setImagesMap] = useState<Record<string, string[]>>({})

  useEffect(() => {
    async function fetchImages() {
      const slugs = Array.from(new Set(items.map((i) => i.id)))
      if (slugs.length === 0) return

      const newMap: Record<string, string[]> = {}
      await Promise.all(
        slugs.map(async (slug) => {
          const item = items.find((i) => i.id === slug)
          try {
            const product = await getProductBySlug(slug)
            const allImages = Array.from(new Set(product.product_images.map((i) => i.url)))
            newMap[`${slug}-${item?.color || ''}`] =
              allImages.length > 0 ? allImages : [item?.image || '']
          } catch {
            newMap[`${slug}-${item?.color || ''}`] = [item?.image || '']
          }
        }),
      )
      setImagesMap(newMap)
    }

    fetchImages()
  }, [items])

  return imagesMap
}
