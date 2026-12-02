import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'

export interface EmailTemplate {
  id: string
  slug: string
  name: string
  subject: string
  body_html: string
  allowed_variables: string[]
  description: string | null
  created_at?: string
  updated_at?: string
}

export type EmailTemplateInput = {
  slug: string
  name: string
  subject: string
  body_html: string
  allowed_variables: string[]
  description?: string | null
}

const normalizeTemplate = (rec: any): EmailTemplate => ({
  id: rec.id,
  slug: rec.slug,
  name: rec.name,
  subject: rec.subject,
  body_html: rec.body_html,
  allowed_variables: Array.isArray(rec.allowed_variables)
    ? rec.allowed_variables
    : typeof rec.allowed_variables === 'string'
      ? JSON.parse(rec.allowed_variables || '[]')
      : [],
  description: rec.description || null,
  created_at: rec.created,
  updated_at: rec.updated,
})

export async function fetchEmailTemplates(): Promise<{ data: EmailTemplate[] | null; error: any }> {
  try {
    const recs = await pb
      .collection('email_templates')
      .getFullList({ sort: 'name', requestKey: null })
    return { data: recs.map(normalizeTemplate), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function createEmailTemplate(
  input: EmailTemplateInput,
): Promise<{ data: EmailTemplate | null; error: any }> {
  try {
    const rec = await pb.collection('email_templates').create({
      slug: input.slug,
      name: input.name,
      subject: input.subject,
      body_html: input.body_html,
      allowed_variables: input.allowed_variables,
      description: input.description || '',
    })
    return { data: normalizeTemplate(rec), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function updateEmailTemplate(
  id: string,
  input: Partial<EmailTemplateInput>,
): Promise<{ data: EmailTemplate | null; error: any }> {
  const payload: any = {}
  if (input.name !== undefined) payload.name = input.name
  if (input.slug !== undefined) payload.slug = input.slug
  if (input.subject !== undefined) payload.subject = input.subject
  if (input.body_html !== undefined) payload.body_html = input.body_html
  if (input.allowed_variables !== undefined) payload.allowed_variables = input.allowed_variables
  if (input.description !== undefined) payload.description = input.description

  try {
    const rec = await pb.collection('email_templates').update(id, payload)
    return { data: normalizeTemplate(rec), error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function deleteEmailTemplate(id: string): Promise<{ error: any }> {
  try {
    await pb.collection('email_templates').delete(id)
    return { error: null }
  } catch (err) {
    return { error: { message: getErrorMessage(err) } }
  }
}

export interface EmailLogEntry {
  id: string
  template_slug: string | null
  recipient_email: string
  recipient_name: string | null
  subject: string | null
  from_address: string | null
  status: string
  resend_id: string | null
  error_message: string | null
  attempts: number
  metadata: any
  created_at: string
}

export async function fetchRecentEmailLogs(
  limit = 20,
): Promise<{ data: EmailLogEntry[] | null; error: any }> {
  try {
    const recs = await pb.collection('email_logs').getList(1, limit, {
      sort: '-created',
      requestKey: null,
    })
    const data = recs.items.map((rec: any) => ({
      id: rec.id,
      template_slug: rec.template_slug || null,
      recipient_email: rec.recipient_email,
      recipient_name: rec.recipient_name || null,
      subject: rec.subject || null,
      from_address: rec.from_address || null,
      status: rec.status,
      resend_id: rec.resend_id || null,
      error_message: rec.error_message || null,
      attempts: rec.attempts ?? 0,
      metadata: rec.metadata || null,
      created_at: rec.created,
    }))
    return { data, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function sendTestEmail(
  templateSlug: string,
  targetEmail: string,
  customVariables?: Record<string, string>,
) {
  try {
    const res = await pb.send('/api/meyves/email/test', {
      method: 'POST',
      body: {
        template_slug: templateSlug,
        recipient: targetEmail.trim(),
        variables: customVariables || {},
      },
    })
    return { data: res, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function processPendingEmailLogs(specificLogId?: string) {
  try {
    const res = await pb.send('/api/meyves/email/process-pending', {
      method: 'POST',
      body: { specific_log_id: specificLogId },
    })
    return { data: res, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

export async function checkDomainStatus() {
  try {
    const res = await pb.send('/api/meyves/email/check-domain', { method: 'POST', body: {} })
    return { data: res, error: null }
  } catch (err) {
    return { data: null, error: { message: getErrorMessage(err) } }
  }
}

/**
 * Utilitários para converter HTML para texto simples editável
 * e reconstruir o HTML com base no texto digitado pelo usuário.
 */

// Converte quebras e parágrafos do HTML para texto limpo legível
export function htmlToPlainText(html: string): string {
  if (!html) return ''

  // Se for apenas texto puro sem tags HTML
  if (!/<[a-z][\s\S]*>/i.test(html)) {
    return html.trim()
  }

  // Substitui quebras de linha e parágrafos, preservando placeholders {{variavel}}
  let text = html
    .replace(/<br\s*[/]?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")

  text = text.replace(/\n{3,}/g, '\n\n').trim()
  return text
}

// Constrói HTML estilizado para novos modelos ou atualizações a partir do texto puro
export function plainTextToHtml(plainText: string, originalHtml?: string): string {
  if (!plainText || !plainText.trim()) return ''

  const paragraphs = plainText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

  const htmlParagraphs = paragraphs.map((paragraph) => {
    const withLineBreaks = paragraph.replace(/\n/g, '<br />')

    // Blocos estruturais {{itens_pedido}} etc. não são englobados em <p>
    if (/^\{\{[a-z0-9_]+\}\}$/i.test(paragraph.trim())) {
      return paragraph.trim()
    }

    return `<p style="font-size: 15px; line-height: 1.6; color: #333333; margin: 0 0 16px;">\n  ${withLineBreaks}\n</p>`
  })

  return htmlParagraphs.join('\n\n')
}
