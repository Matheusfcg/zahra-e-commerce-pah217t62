/// <reference path="../pb_data/types.d.ts" />
// Adiciona os campos de frete (pesos e medidas) à coleção products,
// que o ProductForm do admin edita e o cálculo do Melhor Envio usa.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('products')

    const shippingFields = [
      { name: 'weight_g', ctor: (n) => new NumberField({ name: n, min: 0 }) },
      { name: 'height_cm', ctor: (n) => new NumberField({ name: n, min: 0 }) },
      { name: 'width_cm', ctor: (n) => new NumberField({ name: n, min: 0 }) },
      { name: 'length_cm', ctor: (n) => new NumberField({ name: n, min: 0 }) },
    ]

    for (const f of shippingFields) {
      if (!collection.fields.getByName(f.name)) {
        collection.fields.add(f.ctor(f.name))
      }
    }
    app.save(collection)
  },
  (app) => {
    // Rollback: remove os campos se existirem
    const collection = app.findCollectionByNameOrId('products')
    for (const name of ['weight_g', 'height_cm', 'width_cm', 'length_cm']) {
      if (collection.fields.getByName(name)) {
        collection.fields.removeByName(name)
      }
    }
    app.save(collection)
  },
)
