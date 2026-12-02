migrate(
  (app) => {
    // 1) Colunas extras do catálogo (idempotentes).
    const products = app.findCollectionByNameOrId('products')
    const addField = (field) => {
      if (!products.fields.getByName(field.name)) products.fields.add(field)
    }
    addField(new BoolField({ name: 'is_featured' }))
    addField(new BoolField({ name: 'show_in_carousel' }))
    addField(new BoolField({ name: 'is_promotion' }))
    addField(new TextField({ name: 'composition', max: 1000 }))
    addField(new TextField({ name: 'measurements', max: 300 }))
    addField(
      new FileField({
        name: 'photos',
        maxSelect: 20,
        maxSize: 10485760,
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
      }),
    )
    app.save(products)

    // 2) Importação única dos dados do Supabase Zahra (somente leitura).
    // Se o Supabase estiver indisponível, registra no log e segue: o site não quebra.
    const SUPABASE_URL = 'https://onfkaptmtujiihiunsnu.supabase.co'
    const SUPABASE_KEY = 'sb_publishable_krxgyxMeIpivXVt2uhswkQ_WqXZg-R7'

    const sbGet = (path) => {
      const res = $http.send({
        url: SUPABASE_URL + '/rest/v1/' + path,
        method: 'GET',
        headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY },
        timeout: 30,
      })
      if (res.statusCode !== 200) throw new Error('Supabase ' + res.statusCode + ' em ' + path)
      return res.json
    }

    try {
      const productRows = sbGet(
        'products?select=id,slug,name,price,quantity,description,composition,measurements,is_promotion,is_featured,show_in_carousel,category&limit=1000',
      )
      const imageRows = sbGet(
        'product_images?select=product_id,url,display_order&order=display_order.asc&limit=1000',
      )
      const sizeRows = sbGet('product_sizes?select=product_id,size_name,quantity&limit=1000')
      const colorRows = sbGet('product_colors?select=product_id,name&limit=1000')
      const variants = app.findCollectionByNameOrId('product_variants')

      for (const p of productRows) {
        try {
          try {
            app.findFirstRecordByData('products', 'slug', p.slug)
            continue // já importado
          } catch (_) {}

          const record = new Record(products)
          record.set('name', p.name)
          record.set('slug', p.slug)
          record.set('description', p.description || '')
          record.set('category', p.category || '')
          record.set('price', Number(p.price) || 0)
          record.set('stock_total', Number(p.quantity) || 0)
          record.set('active', true)
          record.set('is_featured', !!p.is_featured)
          record.set('show_in_carousel', !!p.show_in_carousel)
          record.set('is_promotion', !!p.is_promotion)
          record.set('composition', p.composition || '')
          record.set('measurements', p.measurements || '')

          // Fotos: baixa do storage público do Supabase e grava no storage do Skip Cloud.
          const files = []
          const imgs = imageRows.filter((i) => i.product_id === p.id)
          for (let idx = 0; idx < imgs.length; idx++) {
            try {
              const r = $http.send({ url: imgs[idx].url, method: 'GET', timeout: 60 })
              if (r.statusCode !== 200) continue
              const clean = imgs[idx].url.split('?')[0]
              const ext = (clean.split('.').pop() || 'jpg').toLowerCase()
              files.push($filesystem.fileFromBytes(r.body, p.slug + '-' + idx + '.' + ext))
            } catch (err) {
              console.log('[import] foto ignorada de ' + p.slug + ': ' + err)
            }
          }
          if (files.length > 0) record.set('photos', files)
          app.save(record)

          // Grade: tamanhos com estoque e cores (sem estoque próprio no Supabase).
          for (const s of sizeRows.filter((x) => x.product_id === p.id)) {
            const v = new Record(variants)
            v.set('product', record.id)
            v.set('size', s.size_name || '')
            v.set('stock', Number(s.quantity) || 0)
            app.save(v)
          }
          for (const c of colorRows.filter((x) => x.product_id === p.id)) {
            const v = new Record(variants)
            v.set('product', record.id)
            v.set('color', c.name || '')
            app.save(v)
          }
        } catch (err) {
          console.log('[import] produto ignorado ' + p.slug + ': ' + err)
        }
      }
    } catch (err) {
      console.log('[import] Supabase indisponível, importação pulada: ' + err)
    }
  },
  (app) => {
    // Remove apenas os produtos importados (as colunas extras ficam; são inofensivas).
    try {
      const products = app.findCollectionByNameOrId('products')
      const records = app.findRecordsByFilter('products', "slug != ''", '', 1000, 0)
      for (const r of records) app.delete(r)
      void products
    } catch (_) {}
  },
)
