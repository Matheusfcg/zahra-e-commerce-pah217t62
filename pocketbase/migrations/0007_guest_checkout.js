migrate(
  (app) => {
    // 0007 — Checkout de convidado: a regra create da coleção orders exigia
    // login (@request.auth.id != ''), o que rejeitava pedido sem conta.
    // Nova regra: qualquer visitante pode criar um pedido, desde que o payload
    // carregue os dados mínimos do cliente. Demais regras permanecem intactas.
    const orders = app.findCollectionByNameOrId('orders')
    orders.createRule =
      "@request.body.customer_email != '' && @request.body.items != '' && @request.body.total_amount != 0"
    app.save(orders)
  },
  (app) => {
    // Revert: volta a exigir autenticação para criar pedido.
    const orders = app.findCollectionByNameOrId('orders')
    orders.createRule = "@request.auth.id != ''"
    app.save(orders)
  },
)
