const { createCafeService } = require("../../src/cafeteria/cafeService");
const { computeTotal } = require("../../src/domain/pricing");
const { receiptText } = require("../../src/domain/format");

// Faux dépôt de données et faux service d'e-mail
function setup() {
  const cards = new Map();

  const dishes = new Map([
    [1, { id: 1, type: "plat", priceCents: 400, stock: 20 }],
    [2, { id: 2, type: "plat", priceCents: 650, stock: 10 }],
    [4, { id: 4, type: "boisson", priceCents: 150, stock: 50 }],
  ]);

  const orders = new Map();
  let nextId = 1;

  const repository = {
    findCard: jest.fn(async (email) => cards.get(email) || null),

    saveCard: jest.fn(async (card) => {
      cards.set(card.email, { ...card });
    }),

    findDish: jest.fn(async (id) => dishes.get(id) || null),

    placeOrder: jest.fn(async ({ email, lines, totalCents, promoUsed }) => {
      const id = nextId++;
      const card = cards.get(email);

      card.balanceCents -= totalCents;
      card.promoUsed ||= promoUsed;

      for (const line of lines) {
        dishes.get(line.dishId).stock -= line.quantity;
      }

      orders.set(id, {
        id,
        email,
        totalCents,
        status: "preparing",
        lines,
      });

      return { id };
    }),

    findOrder: jest.fn(async (id) => orders.get(id) || null),

    setStatus: jest.fn(async (id, status) => {
      orders.get(id).status = status;
    }),

    cancelOrder: jest.fn(async (id) => {
      const order = orders.get(id);

      cards.get(order.email).balanceCents += order.totalCents;

      for (const line of order.lines) {
        dishes.get(line.dishId).stock += line.quantity;
      }

      order.status = "cancelled";
    }),

    listOrdersByCard: jest.fn(async (email) =>
      [...orders.values()]
        .filter((o) => o.email === email)
        .sort((a, b) => b.id - a.id),
    ),
  };

  const mailer = {
    send: jest.fn(async () => {}),
  };

  const service = createCafeService({
    repository,
    mailer,
  });

  return {
    cards,
    dishes,
    orders,
    repository,
    mailer,
    service,
  };
}

// Fonctions utilitaires
const item = (dishId = 1, quantity = 1) => [{ dishId, quantity }];

const order = (email = "etudiant@test.tn", items = item(), promoCode) => ({
  email,
  items,
  promoCode,
});

function card(
  env,
  email = "etudiant@test.tn",
  balanceCents = 2000,
  promoUsed = false,
) {
  env.cards.set(email, {
    email,
    balanceCents,
    promoUsed,
  });
}

async function failsWith(action, status) {
  await expect(action()).rejects.toMatchObject({ status });
}

describe("BuvetteCampus - Tests unitaires", () => {
  // ==============================
  // RG-01 : EMAIL
  // ==============================

  test("RG-01 : refuser un email sans @", async () => {
    const e = setup();

    await failsWith(
      () =>
        e.service.topUp({
          email: "incorrect",
          amount: 10,
        }),
      400,
    );
  });

  test("RG-01 : convertir email en minuscules", async () => {
    const e = setup();

    const result = await e.service.topUp({
      email: "Sara@Test.tn",
      amount: 10,
    });

    expect(result.email).toBe("sara@test.tn");

    const result2 = await e.service.getCard({
      email: "SARA@TEST.TN",
    });

    expect(result2.balance).toBe(10);
  });

  test("RG-01 : carte inconnue retourne 404", async () => {
    const e = setup();

    await failsWith(
      () =>
        e.service.getCard({
          email: "absent@test.tn",
        }),
      404,
    );
  });

  // ==============================
  // RG-02 : RECHARGE
  // ==============================

  test("RG-02 : accepter recharge de 5 TND", async () => {
    const e = setup();

    const result = await e.service.topUp({
      email: "a@b.tn",
      amount: 5,
    });

    expect(result.balance).toBe(5);
  });

  test("RG-02 : refuser montant non entier", async () => {
    const e = setup();

    await failsWith(
      () =>
        e.service.topUp({
          email: "a@b.tn",
          amount: 5.5,
        }),
      400,
    );
  });

  test("RG-02 : accepter solde exactement 50 TND", async () => {
    const e = setup();

    card(e, "a@b.tn", 4000);

    const result = await e.service.topUp({
      email: "a@b.tn",
      amount: 10,
    });

    expect(result.balance).toBe(50);
  });

  test("RG-02 : refuser solde supérieur à 50", async () => {
    const e = setup();

    card(e, "a@b.tn", 4500);

    await failsWith(
      () =>
        e.service.topUp({
          email: "a@b.tn",
          amount: 10,
        }),
      409,
    );

    expect(e.cards.get("a@b.tn").balanceCents).toBe(4500);
  });

  // ==============================
  // RG-03 : COMMANDE
  // ==============================

  test("RG-03 : refuser commande vide", async () => {
    const e = setup();
    card(e);

    await failsWith(
      () => e.service.placeOrder(order("etudiant@test.tn", [])),
      400,
    );
  });

  test("RG-03 : refuser quantité nulle", async () => {
    const e = setup();
    card(e);

    await failsWith(
      () => e.service.placeOrder(order("etudiant@test.tn", item(1, 0))),
      400,
    );
  });

  test("RG-03 : refuser 6 articles", async () => {
    const e = setup();
    card(e);

    await failsWith(
      () => e.service.placeOrder(order("etudiant@test.tn", item(1, 6))),
      400,
    );
  });

  test("RG-03 : refuser plat en double", async () => {
    const e = setup();
    card(e);

    await failsWith(
      () =>
        e.service.placeOrder(
          order("etudiant@test.tn", [
            { dishId: 1, quantity: 1 },
            { dishId: 1, quantity: 1 },
          ]),
        ),
      400,
    );
  });

  // ==============================
  // RG-04 : STOCK
  // ==============================

  test("RG-04 : refuser plat inconnu", async () => {
    const e = setup();
    card(e);

    await failsWith(
      () => e.service.placeOrder(order("etudiant@test.tn", item(999))),
      404,
    );
  });

  test("RG-04 : accepter quantité égale au stock", async () => {
    const e = setup();
    card(e);

    e.dishes.get(1).stock = 1;

    const result = await e.service.placeOrder(order());

    expect(result.status).toBe("preparing");
    expect(e.dishes.get(1).stock).toBe(0);
  });

  // ==============================
  // RG-05 : FORMULE CAFE
  // ==============================

  test("RG-05 : offrir seulement le premier café", () => {
    const result = computeTotal({
      lines: [
        {
          type: "plat",
          priceCents: 400,
          quantity: 1,
        },
        {
          type: "boisson",
          priceCents: 150,
          quantity: 2,
        },
      ],
      promoApplied: false,
    });

    expect(result.total).toBe(550);
  });

  // ==============================
  // RG-06 : CODE PROMO
  // ==============================

  test("RG-06 : appliquer ETU10 après café offert", () => {
    const result = computeTotal({
      lines: [
        {
          type: "plat",
          priceCents: 400,
          quantity: 1,
        },
        {
          type: "boisson",
          priceCents: 150,
          quantity: 1,
        },
      ],
      promoApplied: true,
    });

    expect(result.total).toBe(360);
  });

  test("RG-06 : refuser code promo déjà utilisé", async () => {
    const e = setup();

    card(e, "etudiant@test.tn", 2000, true);

    await failsWith(
      () => e.service.placeOrder(order("etudiant@test.tn", item(), "ETU10")),
      400,
    );
  });

  // ==============================
  // RG-07 : PAIEMENT
  // ==============================

  test("RG-07 : refuser solde insuffisant", async () => {
    const e = setup();

    card(e, "etudiant@test.tn", 100);

    await failsWith(() => e.service.placeOrder(order()), 409);

    expect(e.cards.get("etudiant@test.tn").balanceCents).toBe(100);

    expect(e.repository.placeOrder).not.toHaveBeenCalled();
  });

  // ==============================
  // RG-08 : RECU
  // ==============================

  test("RG-08 : afficher Solde faible", () => {
    const result = receiptText({
      totalCents: 585,
      balanceCents: 400,
    });

    expect(result).toContain("Solde faible");
  });

  test("RG-08 : afficher total réellement payé", async () => {
    const e = setup();
    card(e);

    await e.service.placeOrder(order("etudiant@test.tn", item(), "ETU10"));

    expect(e.mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("Total payé : 3.60 TND"),
      }),
    );
  });

  test("RG-08 : emailSent false si email échoue", async () => {
    const e = setup();
    card(e);

    e.mailer.send.mockRejectedValueOnce(new Error("SMTP indisponible"));

    const result = await e.service.placeOrder(order());

    expect(result.emailSent).toBe(false);
    expect(e.orders.size).toBe(1);
  });

  // ==============================
  // RG-09 : STATUT
  // ==============================

  test("RG-09 : interdire service commande annulée", async () => {
    const e = setup();
    card(e);

    const created = await e.service.placeOrder(order());

    await e.service.cancelOrder({
      id: created.id,
    });

    await failsWith(
      () =>
        e.service.serveOrder({
          id: created.id,
        }),
      409,
    );
  });

  // ==============================
  // RG-10 : ANNULATION
  // ==============================

  test("RG-10 : rembourser et restaurer stock", async () => {
    const e = setup();
    card(e);

    const created = await e.service.placeOrder(order());

    const result = await e.service.cancelOrder({
      id: created.id,
    });

    expect(result.refund).toBe(4);

    expect(e.cards.get("etudiant@test.tn").balanceCents).toBe(2000);

    expect(e.dishes.get(1).stock).toBe(20);
  });

  // ==============================
  // RG-11 : HISTORIQUE
  // ==============================

  test("RG-11 : historique de la carte, récent en premier", async () => {
    const e = setup();

    card(e);
    card(e, "autre@test.tn");

    const a = await e.service.placeOrder(order());

    await e.service.placeOrder(order("autre@test.tn"));

    const b = await e.service.placeOrder(order());

    const historique = await e.service.listOrders({
      email: "etudiant@test.tn",
    });

    expect(historique.map((o) => o.id)).toEqual([b.id, a.id]);
  });
});
