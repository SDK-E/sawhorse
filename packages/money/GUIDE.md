# money

Sell once or monthly, pay back, invoice, pay others. More: `docs/money.md`.

    addOns: [money({ provider: yours, invoices: { seller: "Name\nAddress" } })]

    // in an action; send them to `url`
    const { url } = await checkout({ title: "Handbook", price: "29 EUR", reference: order.id, back: "/orders" });
    const { url } = await subscribe({ plan: "pro", title: "Pro", price: "9 EUR", every: "month" });
    await refundPayment(paymentId); // or a part: { price: "9.50 EUR" }

    listener({ name: "order-paid", on: payment.changed("status"), execute: ({ record }) => ship(record.reference) });

- Without a company, a stand-in takes it while one builds.
- The company calls `/api/webhooks/money-<its name>`.
