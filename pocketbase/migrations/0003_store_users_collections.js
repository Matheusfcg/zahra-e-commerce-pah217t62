/// <reference path="../pb_data/types.d.ts" />
// 0003 — Usuários (cliente + admin) e coleções da loja: favorites, orders,
// newsletter_subscribers, email_templates, email_logs.
// Idempotente: seeds só criam registros que ainda não existem.
migrate(
  (app) => {
    const adminWrite = "@request.auth.id != '' && @request.auth.role = 'admin'"

    // 1) Usuários cliente e admin (senhas via env MEYVES_*; nunca no código)
    const seedUser = (email, password, role, name) => {
      if (!email || !password) {
        console.warn('meyves_0003: env de usuário ausente, seed ignorado para ' + (email || role))
        return
      }
      try {
        const existing = app.findAuthRecordByEmail('_pb_users_auth_', email)
        existing.set('role', role)
        existing.setVerified(true)
        app.save(existing)
        return
      } catch (_) {}
      const record = new Record(app.findCollectionByNameOrId('_pb_users_auth_'))
      record.setEmail(email)
      record.setPassword(password)
      record.setVerified(true)
      record.set('name', name)
      record.set('role', role)
      app.save(record)
    }
    seedUser(
      $os.getenv('MEYVES_CLIENT_EMAIL'),
      $os.getenv('MEYVES_CLIENT_PASSWORD'),
      'customer',
      'Matheus',
    )
    seedUser(
      $os.getenv('MEYVES_ADMIN_EMAIL'),
      $os.getenv('MEYVES_ADMIN_PASSWORD'),
      'admin',
      'Meyves',
    )

    // 1.1) Travar o campo role no autoatendimento: o usuário não pode se promover.
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const lockedUpdate = 'id = @request.auth.id && @request.body.role:changed = false'
    if (usersCol.updateRule !== lockedUpdate) {
      usersCol.updateRule = lockedUpdate
      app.save(usersCol)
    }

    // 2) Favoritos
    try {
      app.findCollectionByNameOrId('favorites')
    } catch (_) {
      const users = app.findCollectionByNameOrId('_pb_users_auth_')
      const products = app.findCollectionByNameOrId('products')
      app.save(
        new Collection({
          name: 'favorites',
          type: 'base',
          listRule: "@request.auth.id != '' && user = @request.auth.id",
          viewRule: "@request.auth.id != '' && user = @request.auth.id",
          createRule: "@request.auth.id != '' && @request.body.user = @request.auth.id",
          deleteRule: "@request.auth.id != '' && user = @request.auth.id",
          updateRule: null,
          fields: [
            {
              name: 'user',
              type: 'relation',
              required: true,
              collectionId: users.id,
              maxSelect: 1,
              cascadeDelete: true,
            },
            {
              name: 'product',
              type: 'relation',
              required: true,
              collectionId: products.id,
              maxSelect: 1,
              cascadeDelete: true,
            },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_fav_user_product ON favorites (user, product)'],
        }),
      )
    }

    // 3) Pedidos — campos alinhados com src/services/orders.ts (itens embutidos em JSON)
    try {
      app.findCollectionByNameOrId('orders')
    } catch (_) {
      const users = app.findCollectionByNameOrId('_pb_users_auth_')
      app.save(
        new Collection({
          name: 'orders',
          type: 'base',
          listRule: "@request.auth.id != '' && user = @request.auth.id",
          viewRule:
            "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'admin')",
          createRule: "@request.auth.id != ''",
          updateRule: adminWrite,
          deleteRule: null,
          fields: [
            {
              name: 'user',
              type: 'relation',
              required: false,
              collectionId: users.id,
              maxSelect: 1,
              cascadeDelete: false,
            },
            { name: 'customer_name', type: 'text', max: 200 },
            { name: 'customer_email', type: 'text', max: 200 },
            { name: 'customer_phone', type: 'text', max: 40 },
            { name: 'shipping_address', type: 'json', maxSize: 20000 },
            { name: 'items', type: 'json', maxSize: 200000 },
            { name: 'subtotal', type: 'number' },
            { name: 'shipping_cost', type: 'number' },
            { name: 'total_amount', type: 'number' },
            { name: 'payment_method', type: 'text', max: 30 },
            {
              name: 'status',
              type: 'select',
              values: ['pending', 'processing', 'paid', 'shipped', 'delivered', 'canceled'],
              maxSelect: 1,
            },
            { name: 'invoice_url', type: 'text', max: 300 },
            { name: 'tracking_code', type: 'text', max: 100 },
            { name: 'carrier_name', type: 'text', max: 120 },
            { name: 'shipping_method', type: 'text', max: 120 },
            { name: 'delivery_days', type: 'number' },
            { name: 'estimated_delivery_date', type: 'text', max: 60 },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
        }),
      )
    }

    // 4) Newsletter — alinhada com src/services/newsletter.ts
    try {
      app.findCollectionByNameOrId('newsletter_subscribers')
    } catch (_) {
      app.save(
        new Collection({
          name: 'newsletter_subscribers',
          type: 'base',
          listRule: adminWrite,
          viewRule: adminWrite,
          createRule: '',
          updateRule: null,
          deleteRule: adminWrite,
          fields: [
            { name: 'email', type: 'email', required: true },
            { name: 'name', type: 'text', max: 200 },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_newsletter_email ON newsletter_subscribers (email)'],
        }),
      )
    }

    // 5) Modelos de e-mail — campos alinhados com src/services/emailTemplates.ts
    try {
      app.findCollectionByNameOrId('email_templates')
    } catch (_) {
      app.save(
        new Collection({
          name: 'email_templates',
          type: 'base',
          listRule: adminWrite,
          viewRule: adminWrite,
          createRule: adminWrite,
          updateRule: adminWrite,
          deleteRule: adminWrite,
          fields: [
            { name: 'slug', type: 'text', required: true, max: 100 },
            { name: 'name', type: 'text', max: 200 },
            { name: 'subject', type: 'text', max: 300 },
            { name: 'body_html', type: 'text', maxSize: 200000 },
            { name: 'allowed_variables', type: 'json', maxSize: 20000 },
            { name: 'description', type: 'text', max: 500 },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_email_templates_slug ON email_templates (slug)'],
        }),
      )
    }

    // 6) Logs de e-mail — campos alinhados com fetchRecentEmailLogs
    try {
      app.findCollectionByNameOrId('email_logs')
    } catch (_) {
      app.save(
        new Collection({
          name: 'email_logs',
          type: 'base',
          listRule: adminWrite,
          viewRule: adminWrite,
          createRule: adminWrite,
          updateRule: adminWrite,
          deleteRule: adminWrite,
          fields: [
            { name: 'template_slug', type: 'text', max: 100 },
            { name: 'recipient_email', type: 'text', max: 200 },
            { name: 'recipient_name', type: 'text', max: 200 },
            { name: 'subject', type: 'text', max: 300 },
            { name: 'from_address', type: 'text', max: 200 },
            {
              name: 'status',
              type: 'select',
              values: ['pending', 'sent', 'failed'],
              maxSelect: 1,
            },
            { name: 'resend_id', type: 'text', max: 200 },
            { name: 'error_message', type: 'text', maxSize: 5000 },
            { name: 'attempts', type: 'number', onlyInt: true },
            { name: 'metadata', type: 'json', maxSize: 20000 },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          ],
        }),
      )
    }

    // 7) Seed idempotente dos 9 modelos de e-mail (placeholders — copy final do
    // Supabase será migrada em rodada futura)
    const defaults = [
      ['order_confirmation', 'Confirmação de Pedido', 'Pedido confirmado'],
      ['order_shipped', 'Pedido Enviado', 'Seu pedido foi enviado'],
      ['order_delivered', 'Pedido Entregue', 'Seu pedido foi entregue'],
      ['order_canceled', 'Pedido Cancelado', 'Seu pedido foi cancelado'],
      ['order_ready', 'Pedido Separado', 'Seu pedido está em separação'],
      ['welcome', 'Boas-vindas', 'Bem-vinda à Meyve'],
      ['newsletter', 'Newsletter', 'Novidades da Meyve'],
      ['password_reset', 'Recuperação de Senha', 'Redefinição de senha'],
      ['test', 'E-mail de Teste', 'Teste de envio'],
    ]
    const templatesCol = app.findCollectionByNameOrId('email_templates')
    for (const [slug, name, subject] of defaults) {
      try {
        app.findFirstRecordByFilter('email_templates', "slug = '" + slug + "'")
      } catch (_) {
        const rec = new Record(templatesCol)
        rec.set('slug', slug)
        rec.set('name', name)
        rec.set('subject', subject)
        rec.set('body_html', '<html><body><h1>Meyve</h1><p>' + subject + '</p></body></html>')
        rec.set('allowed_variables', ['cliente_nome', 'pedido_id', 'pedido_total'])
        rec.set('description', '')
        app.save(rec)
      }
    }
  },
  (app) => {
    // rollback: remove coleções criadas (mantém usuários)
    for (const name of [
      'email_logs',
      'email_templates',
      'newsletter_subscribers',
      'orders',
      'favorites',
    ]) {
      try {
        app.delete(app.findCollectionByNameOrId(name))
      } catch (_) {}
    }
  },
)
