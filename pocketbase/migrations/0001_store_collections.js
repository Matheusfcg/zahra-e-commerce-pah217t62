migrate(
  (app) => {
    // Papel do usuário: 'customer' (cliente) ou 'admin' (acesso ao painel /admin)
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    if (!users.fields.getByName('role')) {
      users.fields.add(
        new SelectField({ name: 'role', values: ['customer', 'admin'], maxSelect: 1 }),
      )
      app.save(users)
    }

    // Produtos: leitura pública, escrita somente por admin
    const adminWrite = "@request.auth.id != '' && @request.auth.role = 'admin'"
    try {
      app.findCollectionByNameOrId('products')
    } catch (_) {
      const products = new Collection({
        name: 'products',
        type: 'base',
        listRule: '',
        viewRule: '',
        createRule: adminWrite,
        updateRule: adminWrite,
        deleteRule: adminWrite,
        fields: [
          { name: 'name', type: 'text', required: true, max: 200 },
          { name: 'slug', type: 'text', required: true, max: 200 },
          { name: 'description', type: 'text', max: 5000 },
          { name: 'category', type: 'text', max: 100 },
          { name: 'price', type: 'number', min: 0 },
          { name: 'stock_total', type: 'number', min: 0, onlyInt: true },
          { name: 'active', type: 'bool' },
          { name: 'image_urls', type: 'json', maxSize: 100000 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_products_slug ON products (slug)'],
      })
      app.save(products)
    }

    // Variantes de grade (tamanho/cor) de cada produto
    try {
      app.findCollectionByNameOrId('product_variants')
    } catch (_) {
      const productsCol = app.findCollectionByNameOrId('products')
      const variants = new Collection({
        name: 'product_variants',
        type: 'base',
        listRule: '',
        viewRule: '',
        createRule: adminWrite,
        updateRule: adminWrite,
        deleteRule: adminWrite,
        fields: [
          {
            name: 'product',
            type: 'relation',
            required: true,
            collectionId: productsCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'size', type: 'text', max: 30 },
          { name: 'color', type: 'text', max: 60 },
          { name: 'stock', type: 'number', min: 0, onlyInt: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(variants)
    }

    // Configurações de conteúdo/aparência do site (chave-valor em JSON)
    try {
      app.findCollectionByNameOrId('site_settings')
    } catch (_) {
      const settings = new Collection({
        name: 'site_settings',
        type: 'base',
        listRule: '',
        viewRule: '',
        createRule: adminWrite,
        updateRule: adminWrite,
        deleteRule: adminWrite,
        fields: [
          { name: 'key', type: 'text', required: true, max: 100 },
          { name: 'value', type: 'json', maxSize: 200000 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_site_settings_key ON site_settings (key)'],
      })
      app.save(settings)
    }

    // Contas iniciais (idempotentes). Senhas vêm de variáveis de ambiente, nunca do código.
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
    seed($os.getenv('MEYVES_ADMIN_EMAIL'), $os.getenv('MEYVES_ADMIN_PASSWORD'), 'admin', 'Meyves')
  },
  (app) => {
    for (const name of ['site_settings', 'product_variants', 'products']) {
      try {
        app.delete(app.findCollectionByNameOrId(name))
      } catch (_) {}
    }
  },
)
