// Migra os dados de marca/textos, categorias, modelos de e-mail e usuários do
// Supabase externo para o Skip Cloud. Idempotente: pode rodar quantas vezes for preciso.
//
// Nota da rodada de correção: a versão anterior desta migration usava
// require('http')/$http, que NÃO existe no runtime goja das migrations do
// PocketBase (só em hooks). A leitura do Supabase externo foi movida para uma
// rodada futura (ferramenta própria); aqui ficam apenas valores iniciais
// seguros, preservando o que já existe no banco.

migrate(
  (app) => {
    // ---------- 1. Marca / conteúdo do site (site_settings.key='site_content') ----------
    try {
      app.findFirstRecordByFilter('site_settings', "key = 'site_content'")
      console.log('meyves_0004: site_content já existe, preservado')
    } catch (_) {
      const rec = new Record(app.findCollectionByNameOrId('site_settings'))
      rec.set('key', 'site_content')
      // Nome "Meyve" sem S e subtítulo removível — valores iniciais do site.
      rec.set('value', {
        brand_name: 'Meyve',
        brand_color: '#2D0B0B',
        brand_font_size: '32px',
        email_header_brand_name: 'Meyve',
        email_header_tagline: '',
      })
      app.save(rec)
      console.log('meyves_0004: site_content criado com valores iniciais')
    }

    // ---------- 2. Categorias (site_settings.key='categories') ----------
    try {
      app.findFirstRecordByFilter('site_settings', "key = 'categories'")
      console.log('meyves_0004: categories já existe, preservado')
    } catch (_) {
      const rec = new Record(app.findCollectionByNameOrId('site_settings'))
      rec.set('key', 'categories')
      rec.set('value', [])
      app.save(rec)
      console.log('meyves_0004: categories criado vazio (migração do Supabase em rodada futura)')
    }

    // ---------- 3. Modelos de e-mail (coleção email_templates, seed dos placeholders) ----------
    // A estrutura da coleção já vem da migration 0003; aqui apenas garantimos os
    // modelos padrão quando a coleção ainda não tem nenhum registro.
    try {
      const existing = app.findRecordsByFilter('email_templates', '', '', 1, 0)
      if (existing.length > 0) {
        console.log('meyves_0004: email_templates já possui registros, preservados')
        return
      }

      const defaults = [
        ['order_confirmation', 'Confirmação de Pedido', 'Pedido confirmado'],
        ['order_shipped', 'Pedido Enviado', 'Seu pedido foi enviado'],
        ['order_delivered', 'Pedido Entregue', 'Seu pedido foi entregue'],
        ['order_canceled', 'Pedido Cancelado', 'Seu pedido foi cancelado'],
        ['order_ready', 'Pedido Separado', 'Seu pedido está em separação'],
        ['welcome', 'Boas-vindas', 'Bem-vindo à Meyve'],
        ['newsletter', 'Newsletter', 'Novidades da Meyve'],
        ['password_reset', 'Recuperação de Senha', 'Redefinição de senha'],
        ['test', 'E-mail de Teste', 'Teste de envio'],
      ]
      for (const [slug, name, subject] of defaults) {
        const rec = new Record(app.findCollectionByNameOrId('email_templates'))
        rec.set('slug', slug)
        rec.set('name', name)
        rec.set('subject', subject)
        rec.set(
          'body_html',
          '<html><body><h1>{{header_name}}</h1><p>' + subject + '</p></body></html>',
        )
        rec.set('allowed_variables', [])
        rec.set('description', '')
        app.save(rec)
      }
      console.log('meyves_0004: 9 modelos de e-mail padrão criados')
    } catch (e) {
      console.warn('meyves_0004: email_templates: ' + e)
    }
  },
  (app) => {},
)
