import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'

export type Favorite = {
  id: string
  user_id: string
  product_id: string
  created_at: string
  product?: any
}

const mapFavorite = (rec: any): Favorite => ({
  id: rec.id,
  user_id: rec.user,
  product_id: rec.product,
  created_at: rec.created,
  product: rec.expand?.product || null,
})

export async function getFavorites(userId: string) {
  try {
    const recs = await pb.collection('favorites').getFullList({
      filter: pb.filter('user = {:uid}', { uid: userId }),
      expand: 'product',
      sort: '-created',
      requestKey: null,
    })
    return { data: recs.map(mapFavorite), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function getFavoriteIds(userId: string): Promise<string[]> {
  const { data } = await getFavorites(userId)
  return data ? data.map((f) => f.product_id) : []
}

export async function addFavorite(userId: string, productId: string) {
  try {
    // idempotente: se já existe, apenas devolve
    const existing = await pb.collection('favorites').getFullList({
      filter: pb.filter('user = {:uid} && product = {:pid}', { uid: userId, pid: productId }),
      requestKey: null,
    })
    if (existing.length) return { data: mapFavorite(existing[0]), error: null }
    const rec = await pb.collection('favorites').create({ user: userId, product: productId })
    return { data: mapFavorite(rec), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function removeFavorite(userId: string, productId: string) {
  try {
    const recs = await pb.collection('favorites').getFullList({
      filter: pb.filter('user = {:uid} && product = {:pid}', { uid: userId, pid: productId }),
      requestKey: null,
    })
    if (recs.length) await pb.collection('favorites').delete(recs[0].id)
    return { error: null }
  } catch (err) {
    return { error: { message: getErrorMessage(err) } }
  }
}
