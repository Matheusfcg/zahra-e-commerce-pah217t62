/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const adminWrite = "@request.auth.id != '' && @request.auth.role = 'admin'"

    // 1) Usuários cliente e admin (idempotente, senhas via env)
    const seed = (email, password, role, name) => {
      if (!email || !password) return
      try {
        const existing = app.findAuthRecordByEmail('_pb_users_auth_', email)
        existing.set('role', role)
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
    seed(
      $os.getenv('MEYVES_CLIENT_EMAIL'),
      $os.getenv('MEYVES_CLIENT_PASSWORD'),
      'customer',
      'Matheus',
    )
    seed($os.getenv('MEYVES_ADMIN_EMAIL'), $os.getenv('MEYVES_ADMIN_PASSWORD'), 'admin', 'Meyve')

    const ensure = (name, build) => {
      try {
        app.findCollectionByNameOrId(name)
      } catch (_) {
        app.save(build(name))
      }
    }

    // 2) Favoritos
    ensure('favorites', () => {
      const users = app.findCollectionByNameOrId('_pb_users_auth_')
      const products = app.findCollectionByNameOrId('products')
      return new Collection({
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
      })
    })

    // 3) Pedidos (itens embutidos em JSON para manter paridade com o schema anterior)
    ensure('orders', () => {
      const users = app.findCollectionByNameOrId('_pb_users_auth_')
      return new Collection({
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
          { name: 'total', type: 'number' },
          { name: 'payment_method', type: 'text', max: 30 },
          {
            name: 'status',
            type: 'select',
            values: ['pending', 'paid', 'shipped', 'delivered', 'canceled'],
            maxSelect: 1,
          },
          { name: 'invoice_number', type: 'text', max: 100 },
          { name: 'tracking_code', type: 'text', max: 100 },
          { name: 'estimated_delivery', type: 'text', max: 60 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
    })

    // 4) Newsletter
    ensure(
      'newsletter_subscribers',
      () =>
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
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_newsletter_email ON newsletter_subscribers (email)'],
        }),
    )

    // 5) Modelos de e-mail (cabeçalho editável: nome "Meyve" sem S, subtítulo removível)
    ensure(
      'email_templates',
      () =>
        new Collection({
          name: 'email_templates',
          type: 'base',
          listRule: adminWrite,
          viewRule: adminWrite,
          createRule: adminWrite,
          updateRule: adminWrite,
          deleteRule: adminWrite,
          fields: [
            { name: 'key', type: 'text', required: true, max: 100 },
            { name: 'name', type: 'text', max: 200 },
            { name: 'subject', type: 'text', max: 300 },
            { name: 'html', type: 'text', maxSize: 200000 },
            { name: 'header_name', type: 'text', max: 100 },
            { name: 'header_subtitle', type: 'text', max: 200 },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_email_templates_key ON email_templates (key)'],
        }),
    )

    // 6) Logs de e-mail
    ensure(
      'email_logs',
      () =>
        new Collection({
          name: 'email_logs',
          type: 'base',
          listRule: adminWrite,
          viewRule: adminWrite,
          createRule: "@request.auth.id != '' && @request.auth.role = 'admin'",
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'template_key', type: 'text', max: 100 },
            { name: 'to_email', type: 'text', max: 200 },
            { name: 'subject', type: 'text', max: 300 },
            { name: 'status', type: 'select', values: ['pending', 'sent', 'failed'], maxSelect: 1 },
            { name: 'error', type: 'text', maxSize: 5000 },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          ],
        }),
    )

    // 7) Seed dos 9 modelos de e-mail (placeholders — copy final migrada depois do Supabase)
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
    for (const [key, name, subject] of defaults) {
      try {
        app.findFirstRecordByFilter('email_templates', "key = '" + key + "'")
      } catch (_) {
        const rec = new Record(app.findCollectionByNameOrId('email_templates'))
        rec.set('key', key)
        rec.set('name', name)
        rec.set('subject', subject)
        rec.set('header_name', 'Meyve')
        rec.set('header_subtitle', '')
        rec.set('html', '<html><body><h1>{{header_name}}</h1><p>' + subject + '</p></body></html>')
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
