// Migra os dados de marca/textos, categorias, e-mails e usuários do Supabase externo
// para o Skip Cloud. Idempotente: pode rodar quantas vezes for preciso.

const SUPABASE_REST = 'https://onfkaptmtujiihiunsnu.supabase.co/rest/v1'
const SUPABASE_KEY = $os.getenv('SUPABASE_PUBLISHABLE_KEY') || ''

const $http = require('http').default

async function sbGet(table, query) {
  const url = `${SUPABASE_REST}/${table}?${query}`
  const res = await $http.send({
    url,
    method: 'GET',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  })
  if (res.status >= 400) throw new Error(`Supabase ${table}: HTTP ${res.status} - ${res.raw}`)
  return JSON.parse(res.raw)
}

migrate(
  async (app) => {
    if (!SUPABASE_KEY) {
      console.warn('meyves_0004: SUPABASE_PUBLISHABLE_KEY ausente, migração de dados ignorada')
      return
    }

    const findSetting = (key) => {
      try {
        return app.findFirstRecordByFilter('site_settings', 'key = {:k}', { k: key })
      } catch (_) {
        return null
      }
    }

    const saveSetting = (key, value) => {
      let rec = findSetting(key)
      if (!rec) {
        rec = new Record(app.findCollectionByNameOrId('site_settings'))
        rec.set('key', key)
      }
      rec.set('value', value)
      app.save(rec)
    }

    // ---------- 1. Marca / conteúdo do site ----------
    try {
      const brand = await sbGet('site_content', 'select=data,content,key&limit=50')
      const rows = Array.isArray(brand) ? brand : []
      const merged = {}
      for (const row of rows) {
        const k = row.key || row.content?.key || 'brand'
        if (k === 'brand' || k === 'brand_settings') {
          merged.brand = { ...(row.data || row.content || {}) }
        } else {
          merged[k] = row.data || row.content || row
        }
      }
      if (merged.brand) {
        // nome "Meyve" sem S e subtítulo removível
        if (merged.brand.name === undefined) merged.brand.name = 'Meyve'
        if (merged.brand.subtitle === undefined) merged.brand.subtitle = ''
        saveSetting('brand', merged.brand)
        console.log(`meyves_0004: marca migrada (${rows.length} linhas site_content)`)
      } else {
        console.log('meyves_0004: nenhuma linha site_content/brand encontrada, mantendo default')
      }
    } catch (e) {
      console.warn('meyves_0004: site_content: ' + e)
    }

    // ---------- 2. Categorias ----------
    try {
      const cats = await sbGet(
        'categories',
        'select=id,name,subtitle,display_order&order=display_order.asc&limit=100',
      )
      saveSetting('categories', cats)
      console.log(`meyves_0004: ${cats.length} categorias migradas`)
    } catch (e) {
      console.warn('meyves_0004: categories: ' + e)
    }

    // ---------- 3. Modelos de e-mail ----------
    try {
      const templates = await sbGet('email_templates', 'select=*&limit=50')
      saveSetting('email_templates', templates)
      console.log(`meyves_0004: ${templates.length} modelos de e-mail migrados`)
    } catch (e) {
      console.warn('meyves_0004: email_templates: ' + e)
    }

    // ---------- 4. Configurações Melhor Envio / Resend ----------
    for (const [setting, table] of [
      ['melhor_envio', 'melhor_envio_settings'],
      ['resend', 'resend_settings'],
    ]) {
      try {
        const rows = await sbGet(table, 'select=*&limit=10')
        if (rows.length) saveSetting(setting, rows[0])
        console.log(`meyves_0004: ${setting} migrado`)
      } catch (e) {
        console.warn(`meyves_0004: ${table}: ${e}`)
      }
    }

    // ---------- 5. Usuários (idempotente) ----------
    const upsertUser = (email, password, role, name) => {
      if (!email || !password) return
      try {
        const existing = app.findAuthRecordByEmail('_pb_users_auth_', email)
        existing.set('role', role)
        if (name) existing.set('name', name)
        app.save(existing)
        return
      } catch (_) {}
      const rec = new Record(app.findCollectionByNameOrId('_pb_users_auth_'))
      rec.setEmail(email)
      rec.setPassword(password)
      rec.setVerified(true)
      rec.set('name', name)
      rec.set('role', role)
      app.save(rec)
      console.log(`meyves_0004: usuário ${email} criado (${role})`)
    }

    upsertUser(
      $os.getenv('MEYVES_CLIENT_EMAIL'),
      $os.getenv('MEYVES_CLIENT_PASSWORD'),
      'customer',
      'Matheus',
    )
    upsertUser(
      $os.getenv('MEYVES_ADMIN_EMAIL'),
      $os.getenv('MEYVES_ADMIN_PASSWORD'),
      'admin',
      'Meyves',
    )
  },
  (app) => {},
)
