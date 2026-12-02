import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'

export type NewsletterSubscriber = {
  id: string
  email: string
  name: string | null
  created_at: string
}

const mapSubscriber = (rec: any): NewsletterSubscriber => ({
  id: rec.id,
  email: rec.email,
  name: rec.name || null,
  created_at: rec.created,
})

export async function subscribeToNewsletter(email: string, name?: string) {
  try {
    const existing = await pb.collection('newsletter_subscribers').getFullList({
      filter: pb.filter('email = {:e}', { e: email }),
      requestKey: null,
    })
    if (existing.length) return { data: mapSubscriber(existing[0]), error: null }
    const rec = await pb.collection('newsletter_subscribers').create({ email, name: name || '' })
    return { data: mapSubscriber(rec), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function fetchSubscribers() {
  try {
    const recs = await pb
      .collection('newsletter_subscribers')
      .getFullList({ sort: '-created', requestKey: null })
    return { data: recs.map(mapSubscriber), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function deleteSubscriber(id: string) {
  try {
    await pb.collection('newsletter_subscribers').delete(id)
    return { error: null }
  } catch (err) {
    return { error: { message: getErrorMessage(err) } }
  }
}

export async function sendNewsletter(subject: string, html: string) {
  try {
    const res = await pb.send('/api/meyves/newsletter/send', {
      method: 'POST',
      body: { subject, html },
    })
    return { data: res, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}
