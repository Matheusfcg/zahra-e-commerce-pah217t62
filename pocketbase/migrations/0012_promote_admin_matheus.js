/// <reference path="../pb_data/types.d.ts" />
// 0012 — Promove matheusfcg250@gmail.com a admin da loja (role = 'admin').
// Idempotente: seleciona o usuário pelo e-mail e é no-op se ele já é admin.
migrate(
  (app) => {
    const email = 'matheusfcg250@gmail.com'
    try {
      const rec = app.findAuthRecordByEmail('_pb_users_auth_', email)
      const current = rec.getString('role')
      if (current === 'admin') {
        console.log('meyves_0012: ' + email + ' já é admin, nada a fazer')
        return
      }
      rec.set('role', 'admin')
      rec.setVerified(true)
      app.save(rec)
      console.log('meyves_0012: ' + email + ' promovido a admin (era ' + current + ')')
    } catch (e) {
      console.warn('meyves_0012: usuário ' + email + ' não encontrado: ' + e)
    }
  },
  (app) => {},
)
