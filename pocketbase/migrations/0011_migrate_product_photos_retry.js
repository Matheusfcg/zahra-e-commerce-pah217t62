// 0011 — Migra as FOTOS dos produtos do storage público do Supabase (projeto Zahra,
// onfkaptmtujiihiunsnu) para o campo file `photos` da coleção products no Skip Cloud.
//
// Contexto: a importação original (0002) tentou baixar as imagens mas falhou — os
// registros ficaram com photos=[] e image_urls=∅. O 0010 (tentativa anterior) rodou
// antes do mapeamento slug→product_id estar correto e não baixou nada. Esta migração
// relê `products` e `product_images` do Supabase via REST (chave publishable, somente
// leitura), casa produto por slug e baixa cada imagem com $filesystem.fileFromURL,
// anexando ao campo photos. Idempotente: produtos que já têm fotos são pulados. Se o
// Supabase estiver indisponível, registra no log e não falha (o site continua no ar).
migrate(
  (app) => {
    const SUPABASE_URL = 'https://onfkaptmtujiihiunsnu.supabase.co'
    const SUPABASE_KEY = 'sb_publishable_krxgyxMeIpivXVt2uhswkQ_WqXZg-R7'

    const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }

    let productsRows = []
    let imageRows = []
    try {
      const pRes = $http.send({
        url: SUPABASE_URL + '/rest/v1/products?select=id,slug&limit=2000',
        method: 'GET',
        headers: headers,
        timeout: 30,
      })
      if (pRes.statusCode !== 200) throw new Error('Supabase products ' + pRes.statusCode)
      productsRows = pRes.json

      const iRes = $http.send({
        url:
          SUPABASE_URL +
          '/rest/v1/product_images?select=product_id,url,display_order&order=display_order.asc&limit=2000',
        method: 'GET',
        headers: headers,
        timeout: 30,
      })
      if (iRes.statusCode !== 200) throw new Error('Supabase product_images ' + iRes.statusCode)
      imageRows = iRes.json
    } catch (err) {
      app.logger().error('meyves_fotos: Supabase indisponível, migração pulada', 'erro', '' + err)
      return
    }

    const imagesByProductId = {}
    for (const row of imageRows) {
      if (!imagesByProductId[row.product_id]) imagesByProductId[row.product_id] = []
      imagesByProductId[row.product_id].push(row)
    }

    const imagesBySlug = {}
    for (const p of productsRows) {
      imagesBySlug[p.slug] = imagesByProductId[p.id] || []
    }

    const local = app.findRecordsByFilter('products', "slug != ''", '', 1000, 0)
    let withPhotos = 0
    let withoutImages = 0
    let downloaded = 0
    for (const rec of local) {
      if ((rec.getString('photos') || '') !== '') {
        withPhotos++
        continue
      }
      const imgs = imagesBySlug[rec.getString('slug')] || []
      if (imgs.length === 0) {
        withoutImages++
        continue
      }

      const files = []
      for (const img of imgs) {
        try {
          files.push($filesystem.fileFromURL(img.url, 60))
          downloaded++
        } catch (err) {
          app.logger().error('meyves_fotos: falha ao baixar', 'url', img.url, 'erro', '' + err)
        }
      }
      if (files.length > 0) {
        rec.set('photos', files)
        app.save(rec)
        withPhotos++
      }
    }
    app
      .logger()
      .info(
        'meyves_fotos: ' +
          downloaded +
          ' arquivos baixados; produtos com fotos: ' +
          withPhotos +
          ', sem imagem no Supabase: ' +
          withoutImages +
          ' de ' +
          local.length,
      )
  },
  (app) => {
    // Down: nada a desfazer (os arquivos já existentes não são removidos).
  },
)
