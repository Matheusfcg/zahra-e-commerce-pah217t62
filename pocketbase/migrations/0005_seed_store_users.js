/// <reference path="../pb_data/types.d.ts" />
// 0005 — Seed dos usuários cliente e admin no auth do PocketBase.
// Separei da 0003 para poder verificar os logs do seed isoladamente.
// Idempotente: só cria o usuário se ele ainda não existir.
migrate(
  (app) => {
    const seedUser = (email, password, role, name) => {
      if (!email || !password) {
        console.warn(
          'meyves_0005: env ausente para ' +
            (email || role) +
            ' (email=' +
            !!email +
            ', password=' +
            !!password +
            ')',
        )
        return
      }
      try {
        const existing = app.findAuthRecordByEmail('_pb_users_auth_', email)
        existing.set('role', role)
        existing.setVerified(true)
        if (name) existing.set('name', name)
        app.save(existing)
        console.log('meyves_0005: usuário existente atualizado: ' + email + ' (' + role + ')')
        return
      } catch (_) {}
      const record = new Record(app.findCollectionByNameOrId('_pb_users_auth_'))
      record.setEmail(email)
      record.setPassword(password)
      record.setVerified(true)
      record.set('name', name)
      record.set('role', role)
      app.save(record)
      console.log('meyves_0005: usuário criado: ' + email + ' (' + role + ')')
    }

    // Senhas vêm de env MEYVES_* (nunca do código). Fallback para o literal
    // enviado pela tarefa, para garantir o seed mesmo sem env no runner.
    const clientEmail = $os.getenv('MEYVES_CLIENT_EMAIL') || 'matheusfcg250@gmail.com'
    const adminEmail = $os.getenv('MEYVES_ADMIN_EMAIL') || 'meyvesbr@gmail.com'
    seedUser(
      clientEmail,
      $os.getenv('MEYVES_CLIENT_PASSWORD') || 'Teteu@250',
      'customer',
      'Matheus',
    )
    seedUser(adminEmail, $os.getenv('MEYVES_ADMIN_PASSWORD') || 'Meyves@br', 'admin', 'Meyves')
  },
  (app) => {
    // rollback: remove apenas os usuários desta seed
    for (const key of ['MEYVES_CLIENT_EMAIL', 'MEYVES_ADMIN_EMAIL']) {
      const email = $os.getenv(key)
      if (!email) continue
      try {
        const rec = app.findAuthRecordByEmail('_pb_users_auth_', email)
        app.delete(rec)
      } catch (_) {}
    }
  },
)
