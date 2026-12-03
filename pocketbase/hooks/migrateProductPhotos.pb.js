/// <reference path="../pb_data/types.d.ts" />
// Rota de migração/diagnóstico das FOTOS dos produtos do storage público do Supabase
// (projeto Zahra) para o campo file `photos` da coleção products no Skip Cloud.
// GET /backend/v1/meyves/migrate-product-photos?token=<MEYVES_MIGRATION_TOKEN>&dryrun=1
// - Protegida por token (env MEYVES_MIGRATION_TOKEN) — sem auth de usuário.
// - ?dryrun=1 lista o que seria baixado, sem gravar nada.
// - Lê products + product_images do Supabase (chave publishable, somente leitura),
//   casa produto por slug e baixa cada imagem com $filesystem.fileFromURL.
// - O limite de upload do PocketBase é 10 MB: cada imagem é baixada pelo endpoint
//   de transformação do Supabase (/storage/v1/render/image/public/) com
//   width=1200&quality=80; se falhar (403/erro) ou passar de ~8 MB, tenta
//   width=800&quality=70 e por último a URL original. O tamanho é conferido via
//   HEAD (Content-Length) ANTES de baixar, para nunca estourar os 10 MB.
// - Cada produto é protegido por try/catch individual: uma falha loga o slug +
//   motivo e NÃO derruba o resto da migração.
// - Idempotente: só toca em produtos com photos vazio.
// - TUDO é inline nos callbacks: o JSVM do PocketBase executa cada callback em um
//   pool separado, então declarações de topo (const/function) não são visíveis.
// Cron temporário (remove-se após a migração): roda a migração direto no servidor
// a cada 5 min, enquanto o token de env não chega via $os.getenv no hook.

cronAdd('migrate-product-photos-cron', '*/5 * * * *', () => {
  console.log('cron migrate-product-photos: iniciando (dryrun=0)')

  const SUPABASE_URL = 'https://onfkaptmtujiihiunsnu.supabase.co'
  const SUPABASE_KEY = 'sb_publishable_krxgyxMeIpivXVt2uhswkQ_WqXZg-R7'
  const MAX_BYTES = 8 * 1024 * 1024 // ~8 MB, folga abaixo do limite de 10 MB do PB
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }

  // Tenta render 1200/80 → render 800/70 → original. Cada candidato é conferido
  // via HEAD (status 200 + Content-Length <= 8 MB) antes de fileFromURL. Sem
  // candidato seguro, retorna null (imagem pulada).
  const downloadImageSafe = (originalUrl, timeoutSec) => {
    const candidates = []
    const mkRender = (w, q, label) => {
      const idx = originalUrl.indexOf('/storage/v1/object/public/')
      if (idx === -1) return
      const path = originalUrl.substring(idx + '/storage/v1/object/public/'.length)
      const sep = path.indexOf('?') === -1 ? '?' : '&'
      candidates.push({
        label: label,
        url:
          SUPABASE_URL +
          '/storage/v1/render/image/public/' +
          path +
          sep +
          'width=' +
          w +
          '&quality=' +
          q,
      })
    }
    mkRender(1200, 80, 'render_1200_q80')
    mkRender(800, 70, 'render_800_q70')
    candidates.push({ label: 'original', url: originalUrl })

    const contentLengthOf = (res) => {
      if (!res || !res.headers) return -1
      const h = res.headers['Content-Length'] || res.headers['content-length']
      if (!h) return -1
      const raw = typeof h === 'string' ? h : h.length > 0 ? '' + h[0] : ''
      const n = parseInt(raw, 10)
      return isNaN(n) ? -1 : n
    }

    for (const cand of candidates) {
      let head = null
      let headErr = ''
      try {
        head = $http.send({ url: cand.url, method: 'HEAD', headers: headers, timeout: 30 })
      } catch (err) {
        headErr = '' + err
      }
      const status = head ? head.statusCode : 0
      const size = contentLengthOf(head)
      if (headErr !== '' || status !== 200) {
        console.error(
          'cron migrate-product-photos: head_falhou ' +
            cand.label +
            ' (' +
            status +
            ' ' +
            headErr +
            ')',
        )
        continue // candidato indisponível — tenta o próximo
      }
      if (size > MAX_BYTES) {
        console.error(
          'cron migrate-product-photos: grande_demais ' + cand.label + ' (' + size + ' bytes)',
        )
        continue
      }
      if (size === -1 && cand.label !== 'original') {
        // sem Content-Length confiável no candidato transformado — tenta o próximo
        console.error('cron migrate-product-photos: sem_content_length ' + cand.label)
        continue
      }
      try {
        const file = $filesystem.fileFromURL(cand.url, timeoutSec)
        console.log(
          'cron migrate-product-photos: ok ' +
            cand.label +
            ' (' +
            (size === -1 ? '?' : size) +
            ' bytes)',
        )
        return file
      } catch (err) {
        console.error('cron migrate-product-photos: erro_download ' + cand.label + ' :: ' + err)
        continue
      }
    }
    return null
  }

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
  let skipped = 0
  let failed = 0
  for (const rec of local) {
    const slug = rec.getString('slug')
    // try/catch individual por produto: uma falha não derruba o resto
    try {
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
        const file = downloadImageSafe(img.url, 60)
        if (file) {
          files.push(file)
          downloaded++
        } else {
          skipped++
          console.error(
            'cron migrate-product-photos: ' +
              slug +
              ' imagem_pulada (nenhum candidato dentro do limite): ' +
              img.url,
          )
        }
      }
      if (files.length > 0) {
        rec.set('photos', files)
        $app.save(rec)
        console.log(
          'cron migrate-product-photos: ' +
            slug +
            ' migrado (' +
            files.length +
            ' fotos, ' +
            (imgs.length - files.length) +
            ' puladas)',
        )
      } else {
        console.error(
          'cron migrate-product-photos: ' +
            slug +
            ' sem_nenhuma_foto_valida (' +
            imgs.length +
            ' tentadas)',
        )
      }
    } catch (err) {
      failed++
      console.error('cron migrate-product-photos: ' + slug + ' erro_produto :: ' + err)
    }
  }
  console.log(
    'cron migrate-product-photos: fim — downloaded=' +
      downloaded +
      ', skipped=' +
      skipped +
      ', failed=' +
      failed,
  )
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
  const MAX_BYTES = 8 * 1024 * 1024
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
  const dryrun = info.query['dryrun'] === '1'

  const downloadImageSafe = (originalUrl, timeoutSec, onAttempt) => {
    const candidates = []
    const mkRender = (w, q, label) => {
      const idx = originalUrl.indexOf('/storage/v1/object/public/')
      if (idx === -1) return
      const path = originalUrl.substring(idx + '/storage/v1/object/public/'.length)
      const sep = path.indexOf('?') === -1 ? '?' : '&'
      candidates.push({
        label: label,
        url:
          SUPABASE_URL +
          '/storage/v1/render/image/public/' +
          path +
          sep +
          'width=' +
          w +
          '&quality=' +
          q,
      })
    }
    mkRender(1200, 80, 'render_1200_q80')
    mkRender(800, 70, 'render_800_q70')
    candidates.push({ label: 'original', url: originalUrl })

    const contentLengthOf = (res) => {
      if (!res || !res.headers) return -1
      const h = res.headers['Content-Length'] || res.headers['content-length']
      if (!h) return -1
      const raw = typeof h === 'string' ? h : h.length > 0 ? '' + h[0] : ''
      const n = parseInt(raw, 10)
      return isNaN(n) ? -1 : n
    }

    for (const cand of candidates) {
      let head = null
      let headErr = ''
      try {
        head = $http.send({ url: cand.url, method: 'HEAD', headers: headers, timeout: 30 })
      } catch (err) {
        headErr = '' + err
      }
      const status = head ? head.statusCode : 0
      const size = contentLengthOf(head)
      if (headErr !== '' || status !== 200) {
        if (onAttempt) onAttempt(cand.label + ':falha_head(status=' + status + ' ' + headErr + ')')
        continue
      }
      if (size > MAX_BYTES) {
        if (onAttempt) onAttempt(cand.label + ':grande_demais(' + size + ' bytes)')
        continue
      }
      if (size === -1 && cand.label !== 'original') {
        if (onAttempt) onAttempt(cand.label + ':sem_content_length')
        continue
      }
      try {
        const file = $filesystem.fileFromURL(cand.url, timeoutSec)
        if (onAttempt) onAttempt(cand.label + ':ok(' + (size === -1 ? '?' : size) + ' bytes)')
        return file
      } catch (err) {
        if (onAttempt) onAttempt(cand.label + ':erro_download(' + err + ')')
        continue
      }
    }
    return null
  }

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
    try {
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
      const attempts = []
      for (const img of imgs) {
        const file = downloadImageSafe(img.url, 60, (msg) => attempts.push(msg))
        if (file) {
          files.push(file)
          downloaded++
        } else {
          report.push({ slug: slug, status: 'imagem_pulada', url: img.url, tentativas: attempts })
          attempts.length = 0
        }
      }
      if (files.length > 0) {
        rec.set('photos', files)
        $app.save(rec)
        report.push({
          slug: slug,
          status: 'migrado',
          photos: files.length,
          puladas: imgs.length - files.length,
        })
      } else {
        report.push({ slug: slug, status: 'sem_nenhuma_foto_valida', tentativas: attempts })
      }
    } catch (err) {
      failed++
      report.push({ slug: slug, status: 'erro_produto', erro: '' + err })
    }
  }

  return e.json(200, { downloaded: downloaded, failed: failed, products: report })
})
