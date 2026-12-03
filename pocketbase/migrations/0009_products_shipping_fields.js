/// <reference path="../pb_data/types.d.ts" />
// Adiciona os campos de frete (pesos e medidas) à coleção products,
// que o ProductForm do admin edita e o cálculo do Melhor Envio usa.
migrate(
  (db) => {
    const collection = findCollectionByNameOrId('products')
    if (!collection) return

    const fields = [
      { name: 'weight_g', type: 'number' },
      { name: 'height_cm', type: 'number' },
      { name: 'width_cm', type: 'number' },
      { name: 'length_cm', type: 'number' },
    ]

    const existing = new Set((collection.fields || []).map((f) => f.name))
    for (const f of fields) {
      if (!existing.has(f.name)) {
        collection.fields.add(new Field({ name: f.name, type: f.type }))
      }
    }
    daos().saveCollection(collection)
  },
  (db) => {
    // Rollback: remove os campos se existirem
    const collection = findCollectionByNameOrId('products')
    if (!collection) return
    const toRemove = ['weight_g', 'height_cm', 'width_cm', 'length_cm']
    const existing = new Set((collection.fields || []).map((f) => f.name))
    for (const name of toRemove) {
      if (existing.has(name)) {
        const field = collection.fields.getByName(name)
        if (field) collection.fields.removeByName(name)
      }
    }
    daos().saveCollection(collection)
  },
)
