/// <reference path="../pb_data/types.d.ts" />
// Hooks de pedidos/e-mails da Meyve (rotas custom sob /api/):
// - POST /meyves/orders/{id}/resend-email — reenvio de e-mail do pedido (admin)
// - POST /meyves/emails/process           — processa logs de e-mail pendentes
// - POST /meyves/email/process-pending    — alias usado pelo painel admin
// - POST /meyves/email/test               — envio de e-mail de teste (admin)
// - POST /meyves/email/check-domain       — status do domínio Resend (admin)
// O envio real usa a API do Resend (RESEND_API_KEY via $os.getenv). Sem chave,
// os logs ficam 'pending' para reprocessamento posterior.
// IMPORTANTE (JSVM): callbacks rodam em pool separado — toda a lógica fica
// INLINE dentro de cada callback (sem funções/variáveis de topo).

routerAdd('POST', '/meyves/orders/{id}/resend-email', (e) => {
  const info = e.requestInfo()
  if (!info.auth || info.auth.get('role') !== 'admin') {
    return e.json(403, { error: 'Somente admin' })
  }

  const orderId = e.request.pathValue('id')
  let order
  try {
    order = $app.findRecordById('orders', orderId)
  } catch (_) {
    return e.json(404, { error: 'Pedido não encontrado' })
  }

  const body = info.body || {}
  const eventType = body.event_type || 'order_created'

  const rawStatus = body.new_status || order.get('status') || 'pending'
  const statusLabels = {
    pending: 'Pendente',
    processing: 'Em Processamento',
    paid: 'Pago',
    shipped: 'Enviado',
    delivered: 'Entregue',
    canceled: 'Cancelado',
  }
  const statusText = statusLabels[rawStatus] || rawStatus

  const from = $os.getenv('MEYVES_EMAIL_FROM') || 'Meyve <onboarding@resend.dev>'
  const storeEmail = $os.getenv('MEYVES_STORE_EMAIL') || 'meyvesbr@gmail.com'
  const apiKey = $os.getenv('RESEND_API_KEY')

  // Template pelo evento/status atual do pedido.
  let slug = 'order_confirmation'
  if (eventType === 'status_changed') {
    if (rawStatus === 'canceled') slug = 'order_canceled'
    else if (rawStatus === 'delivered') slug = 'order_delivered'
    else if (rawStatus === 'processing') slug = 'order_ready'
    else slug = 'order_shipped'
  } else if (eventType === 'invoice_added') {
    slug = 'order_shipped'
  }

  let tpl = null
  try {
    const found = $app.findRecordsByFilter('email_templates', "slug = '" + slug + "'", '', 1, 0)
    if (found.length > 0) tpl = found[0]
  } catch (_) {}

  // Linha de itens do pedido (items é JSON no próprio registro).
  const items = order.get('items') || []
  let itemsHtml = ''
  for (var i = 0; i < items.length; i++) {
    const it = items[i]
    const line = (it.price || it.price_at_purchase || 0) * (it.quantity || 1)
    itemsHtml +=
      '<li>' +
      (it.product_name || it.name || 'Item') +
      (it.size ? ' — tam. ' + it.size : '') +
      (it.color ? ' — cor ' + it.color : '') +
      ' x' +
      (it.quantity || 1) +
      ' — R$ ' +
      line.toFixed(2).replace('.', ',') +
      '</li>'
  }

  const customerName = order.get('customer_name') || ''
  const estimated = body.estimated_delivery_date || order.get('estimated_delivery_date') || ''
  const vars = {
    cliente_nome: customerName,
    pedido_id: order.id,
    pedido_total: 'R$ ' + (order.get('total_amount') || 0).toFixed(2).replace('.', ','),
    pedido_itens: '<ul>' + itemsHtml + '</ul>',
    pedido_status: statusText,
    nota_fiscal: order.get('invoice_url') || '',
    codigo_rastreio: order.get('tracking_code') || '',
    transportadora: order.get('carrier_name') || '',
    data_estimada: estimated,
  }

  const renderVars = function (text) {
    let out = text || ''
    for (var k in vars) {
      out = out.split('{{' + k + '}}').join(String(vars[k] == null ? '' : vars[k]))
    }
    return out
  }

  const subject = renderVars(tpl ? tpl.get('subject') : 'Pedido confirmado')
  const html = renderVars(tpl ? tpl.get('body_html') : '')

  const sendViaResend = function (to, fullSubject, fullHtml) {
    if (!apiKey) return { ok: false, error: 'RESEND_API_KEY ausente', id: '' }
    try {
      const res = $http.send({
        url: 'https://api.resend.com/emails',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: from, to: [to], subject: fullSubject, html: fullHtml }),
      })
      if (res.statusCode >= 200 && res.statusCode < 300) {
        let rid = ''
        try {
          if (res.json && res.json.id) rid = res.json.id
        } catch (_) {}
        return { ok: true, error: '', id: rid }
      }
      return {
        ok: false,
        error: ('Resend ' + res.statusCode + ': ' + (res.raw || '')).slice(0, 4900),
        id: '',
      }
    } catch (err) {
      return { ok: false, error: String(err).slice(0, 4900), id: '' }
    }
  }

  const logsCol = $app.findCollectionByNameOrId('email_logs')
  let queued = 0
  let sentNow = 0
  let failedNow = 0

  const sendTo = function (recipient, prefix) {
    const fullSubject = prefix ? prefix + subject : subject
    const rec = new Record(logsCol)
    rec.set('template_slug', tpl ? tpl.get('slug') : slug)
    rec.set('recipient_email', recipient)
    rec.set('recipient_name', customerName)
    rec.set('subject', fullSubject)
    rec.set('from_address', from)
    rec.set('status', 'pending')
    rec.set('attempts', 0)
    rec.set('error_message', '')
    const meta = {}
    for (var k in vars) meta[k] = vars[k]
    meta.html = html
    rec.set('metadata', meta)
    $app.save(rec)
    queued++

    // Envia imediatamente (o hook onRecordCreate de email_logs cobre o caso geral).
    const result = sendViaResend(recipient, fullSubject, html)
    rec.set('attempts', (rec.get('attempts') || 0) + 1)
    if (result.ok) {
      rec.set('status', 'sent')
      rec.set('resend_id', result.id)
      rec.set('error_message', '')
      sentNow++
    } else {
      rec.set('status', 'failed')
      rec.set('error_message', result.error)
      failedNow++
    }
    $app.save(rec)
  }

  const customerEmail = order.get('customer_email')
  if (customerEmail) sendTo(customerEmail, '')
  sendTo(storeEmail, '[Loja] ')

  return e.json(200, {
    success: true,
    event_type: eventType,
    template: slug,
    queued: queued,
    sent: sentNow,
    failed: failedNow,
    skipped_reason: apiKey ? null : 'RESEND_API_KEY ausente',
  })
})

// POST /meyves/emails/process — reprocessa logs pendentes (uso interno/admin).
routerAdd('POST', '/meyves/emails/process', (e) => {
  const info = e.requestInfo()
  if (!info.auth || info.auth.get('role') !== 'admin') {
    return e.json(403, { error: 'Somente admin' })
  }
  const body = info.body || {}
  const specificLogId = body.specific_log_id || ''
  const filter = specificLogId ? "id = '" + specificLogId + "'" : "status = 'pending'"
  const pending = $app.findRecordsByFilter('email_logs', filter, '-created', 50, 0)
  let sent = 0
  let failed = 0
  const apiKey = $os.getenv('RESEND_API_KEY')
  for (var i = 0; i < pending.length; i++) {
    const log = pending[i]
    const metadata = log.get('metadata') || {}
    let ok = false
    let errMsg = ''
    let rid = ''
    if (apiKey) {
      try {
        const res = $http.send({
          url: 'https://api.resend.com/emails',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: log.get('from_address') || 'Meyve <onboarding@resend.dev>',
            to: [log.get('recipient_email')],
            subject: log.get('subject') || 'Meyve',
            html: metadata.html || '',
          }),
        })
        if (res.statusCode >= 200 && res.statusCode < 300) {
          ok = true
          try {
            if (res.json && res.json.id) rid = res.json.id
          } catch (_) {}
        } else {
          errMsg = ('Resend ' + res.statusCode + ': ' + (res.raw || '')).slice(0, 4900)
        }
      } catch (err) {
        errMsg = String(err).slice(0, 4900)
      }
    } else {
      errMsg = 'RESEND_API_KEY ausente'
    }
    log.set('attempts', (log.get('attempts') || 0) + 1)
    if (ok) {
      log.set('status', 'sent')
      log.set('resend_id', rid)
      log.set('error_message', '')
      sent++
    } else {
      log.set('status', 'failed')
      log.set('error_message', errMsg)
      failed++
    }
    $app.save(log)
  }
  return e.json(200, { success: true, processed: pending.length, sent: sent, failed: failed })
})

// POST /meyves/email/process-pending — alias usado por processPendingEmailLogs().
routerAdd('POST', '/meyves/email/process-pending', (e) => {
  const info = e.requestInfo()
  if (!info.auth || info.auth.get('role') !== 'admin') {
    return e.json(403, { error: 'Somente admin' })
  }
  const body = info.body || {}
  const specificLogId = body.specific_log_id || ''
  const filter = specificLogId ? "id = '" + specificLogId + "'" : "status = 'pending'"
  const pending = $app.findRecordsByFilter('email_logs', filter, '-created', 50, 0)
  let sent = 0
  let failed = 0
  const apiKey = $os.getenv('RESEND_API_KEY')
  for (var i = 0; i < pending.length; i++) {
    const log = pending[i]
    const metadata = log.get('metadata') || {}
    let ok = false
    let errMsg = ''
    let rid = ''
    if (apiKey) {
      try {
        const res = $http.send({
          url: 'https://api.resend.com/emails',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: log.get('from_address') || 'Meyve <onboarding@resend.dev>',
            to: [log.get('recipient_email')],
            subject: log.get('subject') || 'Meyve',
            html: metadata.html || '',
          }),
        })
        if (res.statusCode >= 200 && res.statusCode < 300) {
          ok = true
          try {
            if (res.json && res.json.id) rid = res.json.id
          } catch (_) {}
        } else {
          errMsg = ('Resend ' + res.statusCode + ': ' + (res.raw || '')).slice(0, 4900)
        }
      } catch (err) {
        errMsg = String(err).slice(0, 4900)
      }
    } else {
      errMsg = 'RESEND_API_KEY ausente'
    }
    log.set('attempts', (log.get('attempts') || 0) + 1)
    if (ok) {
      log.set('status', 'sent')
      log.set('resend_id', rid)
      log.set('error_message', '')
      sent++
    } else {
      log.set('status', 'failed')
      log.set('error_message', errMsg)
      failed++
    }
    $app.save(log)
  }
  return e.json(200, { success: true, processed: pending.length, sent: sent, failed: failed })
})

// POST /meyves/email/test — envio de e-mail de teste (admin).
routerAdd('POST', '/meyves/email/test', (e) => {
  const info = e.requestInfo()
  if (!info.auth || info.auth.get('role') !== 'admin') {
    return e.json(403, { error: 'Somente admin' })
  }
  const body = info.body || {}
  const recipient = body.recipient || ''
  const slug = body.template_slug || 'test'
  if (!recipient) return e.json(400, { error: 'Destinatário ausente' })

  const apiKey = $os.getenv('RESEND_API_KEY')
  if (!apiKey) return e.json(200, { success: false, error: 'RESEND_API_KEY ausente' })

  const extraVars = body.variables || {}
  let tpl = null
  try {
    const found = $app.findRecordsByFilter('email_templates', "slug = '" + slug + "'", '', 1, 0)
    if (found.length > 0) tpl = found[0]
  } catch (_) {}

  const vars = {
    cliente_nome: extraVars.cliente_nome || 'Cliente Teste',
    pedido_id: extraVars.pedido_id || 'TESTE',
    pedido_total: extraVars.pedido_total || 'R$ 0,00',
    pedido_itens: '<ul><li>Item de teste x1</li></ul>',
    pedido_status: 'Teste',
  }
  const renderVars = function (text) {
    let out = text || ''
    for (var k in vars) {
      out = out.split('{{' + k + '}}').join(String(vars[k] == null ? '' : vars[k]))
    }
    return out
  }
  const subject = renderVars(tpl ? tpl.get('subject') : 'Teste de envio')
  const html = renderVars(tpl ? tpl.get('body_html') : '')
  const from = $os.getenv('MEYVES_EMAIL_FROM') || 'Meyve <onboarding@resend.dev>'

  try {
    const res = $http.send({
      url: 'https://api.resend.com/emails',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: from, to: [recipient], subject: subject, html: html }),
    })
    if (res.statusCode >= 200 && res.statusCode < 300) {
      let rid = ''
      try {
        if (res.json && res.json.id) rid = res.json.id
      } catch (_) {}
      return e.json(200, { success: true, resend_id: rid })
    }
    return e.json(200, {
      success: false,
      error: ('Resend ' + res.statusCode + ': ' + (res.raw || '')).slice(0, 4900),
    })
  } catch (err) {
    return e.json(200, { success: false, error: String(err).slice(0, 4900) })
  }
})

// POST /meyves/email/check-domain — status do domínio no Resend (admin).
routerAdd('POST', '/meyves/email/check-domain', (e) => {
  const info = e.requestInfo()
  if (!info.auth || info.auth.get('role') !== 'admin') {
    return e.json(403, { error: 'Somente admin' })
  }
  const key = $os.getenv('RESEND_API_KEY')
  if (!key) {
    return e.json(200, { success: true, configured: false, verified: false, domain: null })
  }
  try {
    const res = $http.send({
      url: 'https://api.resend.com/domains',
      method: 'GET',
      headers: { Authorization: 'Bearer ' + key },
    })
    let verified = false
    let domain = null
    try {
      const data = res.json || {}
      if (data.data && data.data.length > 0) {
        domain = data.data[0].name || null
        verified = data.data[0].status === 'verified'
      }
    } catch (_) {}
    return e.json(200, { success: true, configured: true, verified: verified, domain: domain })
  } catch (err) {
    return e.json(200, { success: false, error: String(err).slice(0, 300) })
  }
})
