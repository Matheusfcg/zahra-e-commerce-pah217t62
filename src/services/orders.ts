import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'

export const ORDER_STATUSES = [
  { value: 'pending', label: 'Pendente' },
  { value: 'processing', label: 'Em Processamento' },
  { value: 'paid', label: 'Pago' },
  { value: 'shipped', label: 'Enviado' },
  { value: 'delivered', label: 'Entregue' },
  { value: 'canceled', label: 'Cancelado' },
] as const

export const getStatusLabel = (status: string): string => {
  const found = ORDER_STATUSES.find((s) => s.value === status)
  return found?.label || status
}

export type OrderItem = {
  id?: string
  quantity: number
  price_at_purchase: number
  product_id: string | null
  product_name?: string | null
  product_image?: string | null
  size: string | null
  color: string | null
}

export type Order = {
  id: string
  created: string
  status: string
  total_amount: number
  payment_method: string | null
  customer_name: string | null
  customer_email: string
  customer_phone: string | null
  user: string | null
  invoice_url: string | null
  tracking_code: string | null
  carrier_name: string | null
  shipping_method: string | null
  shipping_cost: number | null
  delivery_days: number | null
  shipping_zip_code: string | null
  shipping_street: string | null
  shipping_number: string | null
  shipping_complement: string | null
  shipping_neighborhood: string | null
  shipping_city: string | null
  shipping_state: string | null
  estimated_delivery_date: string | null
  items: OrderItem[]
  expand?: { items?: OrderItem[] }
}

// Normaliza um registro de orders do PocketBase no formato Order usado pela UI.
export const mapOrder = (rec: any): Order => {
  const raw = typeof rec.raw === 'function' ? undefined : rec
  const items: OrderItem[] = (raw?.items || []).map((it: any) => {
    const e = it.expand?.product
    const firstImage =
      Array.isArray(e?.photos) && e.photos.length
        ? `${pb.baseUrl}/api/files/${e.collectionId}/${e.id}/${e.photos[0]}`
        : null
    return {
      id: it.id,
      quantity: it.quantity ?? 0,
      price_at_purchase: it.price_at_purchase ?? it.price ?? 0,
      product_id: it.product || null,
      product_name: e?.name || it.product_name || null,
      product_image: firstImage,
      size: it.size || null,
      color: it.color || null,
    }
  })
  return {
    id: rec.id,
    created: rec.created,
    status: rec.status,
    total_amount: rec.total_amount,
    payment_method: rec.payment_method,
    customer_name: rec.customer_name,
    customer_email: rec.customer_email,
    customer_phone: rec.customer_phone,
    user: rec.user,
    invoice_url: rec.invoice_url,
    tracking_code: rec.tracking_code,
    carrier_name: rec.carrier_name,
    shipping_method: rec.shipping_method,
    shipping_cost: rec.shipping_cost,
    delivery_days: rec.delivery_days,
    shipping_zip_code: rec.shipping_zip_code,
    shipping_street: rec.shipping_street,
    shipping_number: rec.shipping_number,
    shipping_complement: rec.shipping_complement,
    shipping_neighborhood: rec.shipping_neighborhood,
    shipping_city: rec.shipping_city,
    shipping_state: rec.shipping_state,
    estimated_delivery_date: rec.estimated_delivery_date,
    items,
  }
}

const ORDER_SORT = '-created'

export async function fetchOrder(orderId: string) {
  try {
    const rec = await pb.collection('orders').getOne(orderId, {
      expand: 'items.product',
      requestKey: null,
    })
    return { data: mapOrder(rec) as unknown as Order, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function fetchAllOrders() {
  try {
    const recs = await pb.collection('orders').getFullList({
      sort: ORDER_SORT,
      expand: 'items.product',
      requestKey: null,
    })
    return { data: recs.map(mapOrder) as unknown as Order[], error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function fetchUserOrders(userId: string) {
  try {
    const recs = await pb.collection('orders').getFullList({
      sort: ORDER_SORT,
      filter: pb.filter('user = {:uid}', { uid: userId }),
      expand: 'items.product',
      requestKey: null,
    })
    return { data: recs.map(mapOrder) as unknown as Order[], error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function updateOrderStatus(orderId: string, status: string) {
  try {
    const rec = await pb.collection('orders').update(orderId, { status })
    return { data: rec, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function updateOrderInvoice(orderId: string, invoiceUrl: string) {
  try {
    const rec = await pb.collection('orders').update(orderId, { invoice_url: invoiceUrl })
    return { data: rec, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function updateOrderTracking(
  orderId: string,
  trackingCode: string,
  carrierName: string,
) {
  try {
    const rec = await pb.collection('orders').update(orderId, {
      tracking_code: trackingCode,
      carrier_name: carrierName,
    })
    return { data: rec, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function updateOrderEstimatedDelivery(orderId: string, estimatedDate: string | null) {
  try {
    const rec = await pb
      .collection('orders')
      .update(orderId, { estimated_delivery_date: estimatedDate })
    return { data: rec, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

// Reenvio de e-mail do pedido: o envio agora é feito pelo hook server-side
// (pocketbase/hooks/orders.js) através da rota /api/meyves/orders/{id}/resend-email.
export async function resendOrderEmail(
  orderId: string,
  eventType:
    | 'order_created'
    | 'status_changed'
    | 'invoice_added'
    | 'resend_confirmation' = 'order_created',
  options?: {
    newStatus?: string
    estimatedDeliveryDate?: string
  },
) {
  try {
    const res = await pb.send(`/api/meyves/orders/${orderId}/resend-email`, {
      method: 'POST',
      body: {
        event_type: eventType,
        new_status: options?.newStatus,
        estimated_delivery_date: options?.estimatedDeliveryDate,
      },
    })
    return { data: res, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}
