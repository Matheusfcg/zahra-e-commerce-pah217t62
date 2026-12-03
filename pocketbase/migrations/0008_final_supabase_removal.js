migrate(
  (app) => {
    // 0008 — Migração final Supabase → PocketBase:
    // 1) campos de perfil/endereço direto na coleção users (substitui a tabela
    //    user_profiles do Supabase — o perfil do cliente passa a viver no auth nativo);
    // 2) campo de arquivo file_value em site_settings para uploads de imagens
    //    (hero do site, capas de categoria) que antes usavam o storage do Supabase.
    const users = app.findCollectionByNameOrId('users')
    const userFields = [
      'phone',
      'birth_date',
      'document_number',
      'zip_code',
      'street',
      'number',
      'complement',
      'neighborhood',
      'city',
      'state',
    ]
    userFields.forEach((name) => {
      if (!users.fields.getByName(name)) {
        users.fields.add(new TextField({ name }))
      }
    })
    app.save(users)

    const settings = app.findCollectionByNameOrId('site_settings')
    if (!settings.fields.getByName('file_value')) {
      settings.fields.add(
        new FileField({
          name: 'file_value',
          maxSelect: 20,
          maxSize: 10485760,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        }),
      )
    }
    app.save(settings)
  },
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    ;[
      'phone',
      'birth_date',
      'document_number',
      'zip_code',
      'street',
      'number',
      'complement',
      'neighborhood',
      'city',
      'state',
    ].forEach((name) => {
      const f = users.fields.getByName(name)
      if (f) users.fields.removeByName(name)
    })
    app.save(users)

    const settings = app.findCollectionByNameOrId('site_settings')
    if (settings.fields.getByName('file_value')) {
      settings.fields.removeByName('file_value')
    }
    app.save(settings)
  },
)
