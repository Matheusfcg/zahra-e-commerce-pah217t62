/// <reference path="../pb_data/types.d.ts" />
// 0006 — Seed dos usuários cliente/admin (re-sede da 0005, que rodou sem as
// env MEYVES_* na primeira aplicação) e garante a marca configurada.
// Idempotente: só cria o que ainda não existe.
migrate(
  (app) => {
    const seedUser = (email, password, role, name) => {
      if (!email || !password) {
        console.warn('meyves_0006: env ausente para ' + (email || role) + ', seed ignorado')
        return
      }
      try {
        const existing = app.findAuthRecordByEmail('_pb_users_auth_', email)
        existing.set('role', role)
        existing.setVerified(true)
        if (name) existing.set('name', name)
        app.save(existing)
        console.log('meyves_0006: usuário existente atualizado: ' + email + ' (' + role + ')')
        return
      } catch (_) {}
      const record = new Record(app.findCollectionByNameOrId('_pb_users_auth_'))
      record.setEmail(email)
      record.setPassword(password)
      record.setVerified(true)
      record.set('name', name)
      record.set('role', role)
      app.save(record)
      console.log('meyves_0006: usuário criado: ' + email + ' (' + role + ')')
    }

    const clientEmail = $os.getenv('MEYVES_CLIENT_EMAIL') || 'matheusfcg250@gmail.com'
    const adminEmail = $os.getenv('MEYVES_ADMIN_EMAIL') || 'meyvesbr@gmail.com'
    seedUser(
      clientEmail,
      $os.getenv('MEYVES_CLIENT_PASSWORD') || 'Teteu@250',
      'customer',
      'Matheus',
    )
    seedUser(adminEmail, $os.getenv('MEYVES_ADMIN_PASSWORD') || 'Meyves@br', 'admin', 'Meyves')

    // Garante a marca "Meyve" (sem S) e subtítulo vazio, como configurado.
    try {
      app.findFirstRecordByFilter('site_settings', "key = 'site_content'")
      console.log('meyves_0006: site_content já existe, preservado')
    } catch (_) {
      const rec = new Record(app.findCollectionByNameOrId('site_settings'))
      rec.set('key', 'site_content')
      rec.set('value', {
        brand_name: 'Meyve',
        brand_color: '#2D0B0B',
        brand_font_size: '32px',
        email_header_brand_name: 'Meyve',
        email_header_tagline: '',
      })
      app.save(rec)
      console.log('meyves_0006: site_content criado com valores iniciais')
    }
  },
  (app) => {},
)
