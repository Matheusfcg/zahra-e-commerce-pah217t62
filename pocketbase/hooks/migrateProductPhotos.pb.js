/// <reference path="../pb_data/types.d.ts" />
// Rota de migração/diagnóstico das FOTOS dos produtos do storage público do Supabase
// (projeto Zahra) para o campo file `photos` da coleção products no Skip Cloud.
// GET /backend/v1/meyves/migrate-product-photos?token=<MEYVES_MIGRATION_TOKEN>&dryrun=1
// - Protegida por token (env MEYVES_MIGRATION_TOKEN) — sem auth de usuário.
// - ?dryrun=1 lista o que seria baixado, sem gravar nada.
// - Lê products + product_images do Supabase (chave publishable, somente leitura),
//   casa produto por slug e baixa cada imagem com $filesystem.fileFromURL.
// - Retorna relatório por produto para diagnóstico.
// Cron temporário (remove-se após a migração): roda a migração direto no servidor
// a cada 5 min, enquanto o token de env não chega via $os.getenv no hook.
cronAdd('migrate-product-photos-cron', '*/5 * * * *', () => {
  console.log('cron migrate-product-photos: iniciando (dryrun=0)')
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
    if (pRes.statusCode !== 200) throw new Error('products ' + pRes.statusCode)
    productsRows = pRes.json

    const iRes = $http.send({
      url:
        SUPABASE_URL +
        '/rest/v1/product_images?select=product_id,url,display_order&order=display_order.asc&limit=2000',
      method: 'GET',
      headers: headers,
      timeout: 30,
    })
    if (iRes.statusCode !== 200) throw new Error('product_images ' + iRes.statusCode)
    imageRows = iRes.json
  } catch (err) {
    console.error('cron migrate-product-photos: Supabase indisponível: ' + err)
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

  const local = $app.findRecordsByFilter('products', "slug != ''", '', 1000, 0)
  let downloaded = 0
  let failed = 0
  for (const rec of local) {
    const slug = rec.getString('slug')
    const existing = rec.getStringSlice('photos') || []
    if (existing.length > 0) {
      console.log(
        'cron migrate-product-photos: ' + slug + ' ja_tem_fotos (' + existing.length + ')',
      )
      continue
    }
    const imgs = imagesBySlug[slug] || []
    if (imgs.length === 0) {
      console.log('cron migrate-product-photos: ' + slug + ' sem_imagem_no_supabase')
      continue
    }
    const files = []
    for (const img of imgs) {
      try {
        files.push($filesystem.fileFromURL(img.url, 60))
        downloaded++
      } catch (err) {
        failed++
        console.error(
          'cron migrate-product-photos: ' + slug + ' erro_download ' + img.url + ' :: ' + err,
        )
      }
    }
    if (files.length > 0) {
      rec.set('photos', files)
      $app.save(rec)
      console.log('cron migrate-product-photos: ' + slug + ' migrado (' + files.length + ' fotos)')
    }
  }
  console.log('cron migrate-product-photos: fim — downloaded=' + downloaded + ', failed=' + failed)
})

routerAdd('GET', '/backend/v1/meyves/migrate-product-photos', (e) => {
  const info = e.requestInfo()
  let token = $os.getenv('MEYVES_MIGRATION_TOKEN') || ''
  if (!token && $secrets.has && $secrets.has('MEYVES_MIGRATION_TOKEN')) {
    try {
      token = $secrets.get('MEYVES_MIGRATION_TOKEN') || ''
    } catch (_) {}
  }
  if (!token || info.query['token'] !== token) {
    console.error(
      'migrate-product-photos: 403 — token_len=' +
        token.length +
        ', expected_len configurada no env',
    )
    return e.json(403, { error: 'Token inválido ou não configurado' })
  }
  console.log('migrate-product-photos: token OK, dryrun=' + (info.query['dryrun'] === '1'))

  const SUPABASE_URL = 'https://onfkaptmtujiihiunsnu.supabase.co'
  const SUPABASE_KEY = 'sb_publishable_krxgyxMeIpivXVt2uhswkQ_WqXZg-R7'
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
  const dryrun = info.query['dryrun'] === '1'

  let productsRows = []
  let imageRows = []
  let supabaseErr = ''
  try {
    const pRes = $http.send({
      url: SUPABASE_URL + '/rest/v1/products?select=id,slug&limit=2000',
      method: 'GET',
      headers: headers,
      timeout: 30,
    })
    if (pRes.statusCode !== 200) throw new Error('products ' + pRes.statusCode)
    productsRows = pRes.json

    const iRes = $http.send({
      url:
        SUPABASE_URL +
        '/rest/v1/product_images?select=product_id,url,display_order&order=display_order.asc&limit=2000',
      method: 'GET',
      headers: headers,
      timeout: 30,
    })
    if (iRes.statusCode !== 200) throw new Error('product_images ' + iRes.statusCode)
    imageRows = iRes.json
  } catch (err) {
    supabaseErr = '' + err
  }

  if (supabaseErr !== '') {
    return e.json(502, { error: 'Supabase indisponível', detail: supabaseErr })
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

  const local = $app.findRecordsByFilter('products', "slug != ''", '', 1000, 0)
  let downloaded = 0
  let failed = 0
  const report = []
  for (const rec of local) {
    const slug = rec.getString('slug')
    const existing = rec.getStringSlice('photos') || []
    if (existing.length > 0) {
      report.push({ slug: slug, status: 'ja_tem_fotos', photos: existing.length })
      continue
    }
    const imgs = imagesBySlug[slug] || []
    if (imgs.length === 0) {
      report.push({ slug: slug, status: 'sem_imagem_no_supabase' })
      continue
    }
    if (dryrun) {
      report.push({ slug: slug, status: 'dryrun', baixaria: imgs.length })
      continue
    }

    const files = []
    for (const img of imgs) {
      try {
        files.push($filesystem.fileFromURL(img.url, 60))
        downloaded++
      } catch (err) {
        failed++
        report.push({ slug: slug, status: 'erro_download', url: img.url, erro: '' + err })
      }
    }
    if (files.length > 0) {
      rec.set('photos', files)
      $app.save(rec)
      report.push({ slug: slug, status: 'migrado', photos: files.length })
    }
  }

  return e.json(200, { downloaded: downloaded, failed: failed, products: report })
})
