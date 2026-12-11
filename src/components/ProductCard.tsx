import { Link } from 'react-router-dom'
import { Heart, ShoppingBag } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Product } from '@/services/products'
import { ProgressiveImage } from '@/components/ui/ProgressiveImage'
import { optimizeImage, getOptimizedSrcSet } from '@/lib/image'
import { prefetchLink } from '@/lib/prefetch'

interface ProductCardProps {
  product: Product
  isFavorite?: boolean
  onToggleFavorite?: (id: string) => void
  priority?: boolean
}

export function ProductCard({
  product,
  isFavorite = false,
  onToggleFavorite,
  priority = false,
}: ProductCardProps) {
  const safeFallback =
    'https://img.usecurling.com/p/400/500?q=high%20fashion%20minimalist%20clothing'
  const rawImageUrl =
    product.product_images?.find((img) => img.is_cover)?.url ||
    product.product_images?.[0]?.url ||
    safeFallback

  const resolvedUrl =
    rawImageUrl.startsWith('/assets/image-5e348') || rawImageUrl === '/assets/image-5e348.png'
      ? safeFallback
      : rawImageUrl

  const optimizedImageUrl = optimizeImage(resolvedUrl, { width: 500, quality: 80, format: 'webp' })
  const responsiveSrcSet = getOptimizedSrcSet(resolvedUrl, [280, 400, 600, 800], {
    quality: 80,
    format: 'webp',
  })

  return (
    <div className="group flex flex-col gap-3 animate-fade-in">
      <div className="relative aspect-[3/4] overflow-hidden bg-[#f4f1ee]">
        <Link
          to={`/product/${product.slug}`}
          className="block w-full h-full"
          onMouseEnter={() => prefetchLink(`/product/${product.slug}`)}
          onFocus={() => prefetchLink(`/product/${product.slug}`)}
        >
          <ProgressiveImage
            src={optimizedImageUrl}
            srcSet={responsiveSrcSet || undefined}
            alt={product.name}
            priority={priority}
            loading={priority ? 'eager' : 'lazy'}
            decoding={priority ? 'sync' : 'async'}
            width={400}
            height={533}
            aspectRatio="3/4"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
        </Link>

        <button
          onClick={(e) => {
            e.preventDefault()
            onToggleFavorite?.(product.id)
          }}
          className="absolute top-4 right-4 z-10 p-1 text-gray-700 hover:text-red-500 transition-colors"
          aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        >
          <Heart
            className={cn(
              'w-5 h-5 transition-all duration-300',
              isFavorite ? 'fill-red-500 text-red-500 scale-110' : 'stroke-[1.5]',
            )}
          />
        </button>

        <button
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 p-2 text-gray-700 hover:text-black transition-colors"
          aria-label="Adicionar ao carrinho"
        >
          <ShoppingBag className="w-5 h-5 stroke-[1.5]" />
        </button>

        {(() => {
          const totalQty = product.quantity || 0
          // Linhas só com cor (tamanho vazio) são cadastro de cor — não contam estoque
          const stockVariants = (product.product_variants || []).filter(
            (v) => (v.size_name || '').trim() !== '',
          )
          const hasVariants = stockVariants.length > 0
          const hasSizes = Boolean(product.product_sizes && product.product_sizes.length > 0)
          const hasColors = Boolean(product.product_colors && product.product_colors.length > 0)

          // Se o estoque total é positivo, o produto NUNCA está esgotado
          if (totalQty > 0) {
            return false
          }

          // Se totalQty <= 0:
          // Verificar se alguma variante ou tamanho ainda tem estoque positivo
          const anyVariantPositive = hasVariants && stockVariants.some((v) => (v.quantity || 0) > 0)
          const anySizePositive =
            hasSizes && product.product_sizes!.some((s) => (s.quantity || 0) > 0)

          if (anyVariantPositive || anySizePositive) {
            return false
          }

          let isTotalOutOfStock = totalQty <= 0
          if (hasVariants) {
            const allVariantsZero = stockVariants.every((v) => (v.quantity || 0) <= 0)
            isTotalOutOfStock = allVariantsZero && totalQty <= 0
          } else if (hasSizes) {
            const allSizesZero = product.product_sizes!.every((s) => (s.quantity || 0) <= 0)
            isTotalOutOfStock = allSizesZero && totalQty <= 0
          }
          return isTotalOutOfStock
        })() && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-10 pointer-events-none">
            <span className="bg-white text-black px-6 py-1.5 text-xs uppercase tracking-widest font-medium">
              Esgotado
            </span>
          </div>
        )}
      </div>
      <div className="flex flex-col items-center text-center gap-1 mt-3 px-1">
        <h3 className="font-sans text-[13px] font-medium text-[#2D0B0B]">
          <Link
            to={`/product/${product.slug}`}
            className="hover:opacity-70 transition-opacity"
            onMouseEnter={() => prefetchLink(`/product/${product.slug}`)}
            onFocus={() => prefetchLink(`/product/${product.slug}`)}
          >
            {product.name}
          </Link>
        </h3>
        <span className="font-sans text-[14px] font-bold text-[#2D0B0B] mt-0.5">
          {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
            product.price,
          )}
        </span>
      </div>
    </div>
  )
}
