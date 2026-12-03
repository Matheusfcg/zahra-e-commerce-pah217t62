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

export type CreateOrderInput = {
  customer_name: string
  customer_email: string
  customer_phone?: string
  items: Array<{
    product_name: string
    product_image?: string
    size?: string
    color?: string
    quantity: number
    price: number
  }>
  shipping_address: Record<string, string>
  subtotal: number
  shipping_cost: number
  total_amount: number
  payment_method: string
  status?: string
  shipping_method?: string
  delivery_days?: number | null
  user?: string
}

// Normaliza um registro de orders do PocketBase no formato Order usado pela UI.
// items e shipping_address chegam como JSON no próprio registro.
export const mapOrder = (rec: any): Order => {
  const items: OrderItem[] = (rec.items || []).map((it: any, idx: number) => ({
    id: it.id || `item-${idx}`,
    quantity: it.quantity ?? 0,
    price_at_purchase: it.price ?? it.price_at_purchase ?? 0,
    product_id: it.product_id || null,
    product_name: it.product_name || null,
    product_image: it.product_image || null,
    size: it.size || null,
    color: it.color || null,
  }))
  const addr =
    rec.shipping_address && typeof rec.shipping_address === 'object' ? rec.shipping_address : {}
  return {
    id: rec.id,
    created: rec.created,
    status: rec.status,
    total_amount: rec.total_amount,
    payment_method: rec.payment_method,
    customer_name: rec.customer_name,
    customer_email: rec.customer_email,
    customer_phone: rec.customer_phone,
    user: rec.user || null,
    invoice_url: rec.invoice_url,
    tracking_code: rec.tracking_code,
    carrier_name: rec.carrier_name,
    shipping_method: rec.shipping_method,
    shipping_cost: rec.shipping_cost,
    delivery_days: rec.delivery_days,
    shipping_zip_code: addr.zip_code || null,
    shipping_street: addr.street || null,
    shipping_number: addr.number || null,
    shipping_complement: addr.complement || null,
    shipping_neighborhood: addr.neighborhood || null,
    shipping_city: addr.city || null,
    shipping_state: addr.state || null,
    estimated_delivery_date: rec.estimated_delivery_date,
    items,
  }
}

// Cria o pedido diretamente na coleção orders (items e shipping_address em JSON).
// Convidado: user fica ausente e a regra create da collection permite anônimo.
export async function createOrder(input: CreateOrderInput) {
  try {
    const payload: Record<string, any> = {
      customer_name: input.customer_name,
      customer_email: input.customer_email,
      customer_phone: input.customer_phone || '',
      items: input.items,
      shipping_address: input.shipping_address,
      subtotal: input.subtotal,
      shipping_cost: input.shipping_cost,
      total_amount: input.total_amount,
      payment_method: input.payment_method,
      status: input.status || 'pending',
      shipping_method: input.shipping_method || 'A calcular',
      delivery_days: input.delivery_days ?? 0,
    }
    if (input.user) payload.user = input.user
    const rec = await pb.collection('orders').create(payload)
    return rec
  } catch (err) {
    throw new Error(getErrorMessage(err))
  }
}

const ORDER_SORT = '-created'

export async function fetchOrder(orderId: string) {
  try {
    const rec = await pb.collection('orders').getOne(orderId, { requestKey: null })
    return { data: mapOrder(rec) as unknown as Order, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function fetchAllOrders() {
  try {
    const recs = await pb.collection('orders').getFullList({
      sort: ORDER_SORT,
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
