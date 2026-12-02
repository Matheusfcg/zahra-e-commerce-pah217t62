/// <reference path="../pb_data/types.d.ts" />
// Hook de e-mails da Meyve:
// - onRecordCreate em email_logs: envia via Resend (se RESEND_API_KEY existir)
//   e atualiza o log (sent/failed). Sem chave, o log fica 'pending' (fallback:
//   reprocessamento manual pelo admin).
// Nota de runtime: callbacks do JSVM rodam em pool separado — toda a lógica
// fica inline dentro do callback (sem funções/const de topo).

onRecordCreate((e) => {
  const log = e.record
  if (log.get('status') !== 'pending') {
    e.next()
    return
  }
  const metadata = log.get('metadata') || {}
  const html = metadata.html || ''
  const subject = log.get('subject') || 'Meyve'
  const key = $os.getenv('RESEND_API_KEY')
  if (!key) {
    log.set('error_message', 'RESEND_API_KEY ausente — envio pendente de reprocessamento')
    e.next()
    return
  }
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
        subject: subject,
        html: html,
      }),
    })
    if (res.statusCode >= 200 && res.statusCode < 300) {
      log.set('status', 'sent')
      if (res.json && res.json.id) log.set('resend_id', res.json.id)
      log.set('error_message', '')
    } else {
      log.set('status', 'failed')
      log.set('error_message', ('Resend ' + res.statusCode + ': ' + (res.raw || '')).slice(0, 4900))
    }
  } catch (err) {
    log.set('status', 'failed')
    log.set('error_message', String(err).slice(0, 4900))
  }
  log.set('attempts', (log.get('attempts') || 0) + 1)
  e.next()
}, 'email_logs')
