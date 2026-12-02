/// <reference path="../pb_data/types.d.ts" />
// Hook de pedidos: ao criar um pedido, grava logs de notificação (cliente +
// loja) em email_logs — o hook meyvesEmails envia via Resend se houver chave.
// Rota admin POST /meyves/emails/process — reenvia os logs pendentes.
// Nota de runtime: callbacks do JSVM rodam em pool separado — toda a lógica
// fica inline dentro de cada callback (sem funções/const de topo).

onRecordCreate((e) => {
  const order = e.record
  const logsCol = $app.findCollectionByNameOrId('email_logs')
  const from = $os.getenv('MEYVES_EMAIL_FROM') || 'Meyve <onboarding@resend.dev>'
  const storeEmail = $os.getenv('MEYVES_STORE_EMAIL') || 'meyvesbr@gmail.com'

  let tpl = null
  try {
    const found = $app.findRecordsByFilter(
      'email_templates',
      "slug = 'order_confirmation'",
      '',
      1,
      0,
    )
    if (found.length > 0) tpl = found[0]
  } catch (_) {}

  const items = order.get('items') || []
  let itemsHtml = ''
  for (const it of items) {
    itemsHtml +=
      '<li>' +
      (it.name || 'Item') +
      (it.size ? ' — tam. ' + it.size : '') +
      (it.color ? ' — cor ' + it.color : '') +
      ' x' +
      (it.quantity || 1) +
      ' — R$ ' +
      ((it.price || 0) * (it.quantity || 1)).toFixed(2).replace('.', ',') +
      '</li>'
  }

  const vars = {
    cliente_nome: order.get('customer_name') || '',
    pedido_id: order.id,
    pedido_total: 'R$ ' + (order.get('total_amount') || 0).toFixed(2).replace('.', ','),
    pedido_itens: '<ul>' + itemsHtml + '</ul>',
  }
  const renderVars = function (text) {
    let out = text || ''
    for (const k in vars) {
      out = out.split('{{' + k + '}}').join(vars[k])
    }
    return out
  }

  const subject = renderVars(tpl ? tpl.get('subject') : 'Pedido confirmado')
  const html = renderVars(tpl ? tpl.get('body_html') : '')

  const newLog = function (recipient, subj) {
    const rec = new Record(logsCol)
    rec.set('template_slug', tpl ? tpl.get('slug') : 'generic')
    rec.set('recipient_email', recipient)
    rec.set('recipient_name', vars.cliente_nome)
    rec.set('subject', subj)
    rec.set('from_address', from)
    rec.set('status', 'pending')
    rec.set('attempts', 0)
    rec.set('metadata', Object.assign({}, vars, { html: html }))
    return rec
  }

  if (order.get('customer_email')) {
    try {
      $app.save(newLog(order.get('customer_email'), subject))
    } catch (err) {
      console.warn('meyvesOrders: log cliente: ' + err)
    }
  }
  try {
    $app.save(newLog(storeEmail, 'Novo pedido #' + order.id))
  } catch (err) {
    console.warn('meyvesOrders: log loja: ' + err)
  }

  e.next()
}, 'orders')

routerAdd('POST', '/meyves/emails/process', (e) => {
  const info = e.requestInfo()
  const auth = info.auth
  if (!auth || auth.get('role') !== 'admin') {
    return e.json(403, { error: 'Somente admin' })
  }
  const key = $os.getenv('RESEND_API_KEY')
  if (!key) {
    return e.json(400, { error: 'RESEND_API_KEY não configurada' })
  }
  const pending = $app.findRecordsByFilter('email_logs', "status = 'pending'", '', 100, 0)
  let sent = 0
  let failed = 0
  for (const log of pending) {
    const metadata = log.get('metadata') || {}
    try {
      const res = $http.send({
        url: 'https://api.resend.com/emails',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: log.get('from_address') || 'Meyve <onboarding@resend.dev>',
          to: [log.get('recipient_email')],
          subject: log.get('subject'),
          html: metadata.html || '',
        }),
      })
      if (res.statusCode >= 200 && res.statusCode < 300) {
        log.set('status', 'sent')
        if (res.json && res.json.id) log.set('resend_id', res.json.id)
        log.set('error_message', '')
      } else {
        log.set('status', 'failed')
        log.set('error_message', ('Resend ' + res.statusCode).slice(0, 4900))
      }
    } catch (err) {
      log.set('status', 'failed')
      log.set('error_message', String(err).slice(0, 4900))
    }
    log.set('attempts', (log.get('attempts') || 0) + 1)
    $app.save(log)
    if (log.get('status') === 'sent') sent++
    else failed++
  }
  return e.json(200, { sent: sent, failed: failed })
})
