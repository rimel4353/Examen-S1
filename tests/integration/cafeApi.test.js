const request = require('supertest');
const { Pool } = require('pg');
const { PostgreSqlContainer } = require('@testcontainers/postgresql');

const { createApp } = require('../../src/app');
const { initDb } = require('../../src/db/init');

describe('BuvetteCampus - Tests integration API PostgreSQL', () => {
  let container;
  let pool;
  let app;

  const mailer = {
    send: jest.fn(async () => {})
  };

  // Démarrer une vraie base PostgreSQL
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .start();

    pool = new Pool({
      connectionString: container.getConnectionUri()
    });

    app = createApp({ pool, mailer });
  }, 120000);

  // Réinitialiser la base avant chaque test
  beforeEach(async () => {
    await initDb(pool);
    mailer.send.mockClear();
  });

  // Fermer les connexions
  afterAll(async () => {
    if (pool) {
      await pool.end();
    }

    if (container) {
      await container.stop();
    }
  });

  // =====================================
  // TEST 1 : MENU
  // =====================================

  test('GET /menu retourne les 4 produits', async () => {
    const response = await request(app)
      .get('/menu');

    expect(response.status).toBe(200);

    expect(response.body).toHaveLength(4);

    expect(response.body[0]).toMatchObject({
      id: 1,
      name: 'Sandwich thon',
      price: 4,
      stock: 20
    });

    expect(response.body[3]).toMatchObject({
      id: 4,
      name: 'Café',
      price: 1.5,
      stock: 50
    });
  });

  // =====================================
  // TEST 2 : RECHARGE
  // =====================================

  test('POST /cards/:email/topups recharge la carte', async () => {
    const response = await request(app)
      .post('/cards/Sara@Test.tn/topups')
      .send({ amount: 10 });

    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      email: 'sara@test.tn',
      balance: 10
    });

    // Vérifier directement dans PostgreSQL
    const result = await pool.query(
      'SELECT balance FROM cards WHERE email = $1',
      ['sara@test.tn']
    );

    expect(Number(result.rows[0].balance)).toBe(10);
  });

  // =====================================
  // TEST 3 : COMMANDE
  // =====================================

  test('POST /orders crée une commande et débite la carte', async () => {
    // Créer une carte de 20 TND
    await request(app)
      .post('/cards/test@test.tn/topups')
      .send({ amount: 20 })
      .expect(200);

    // Commander un sandwich
    const response = await request(app)
      .post('/orders')
      .send({
        email: 'test@test.tn',
        items: [
          { dishId: 1, quantity: 1 }
        ]
      });

    expect(response.status).toBe(201);

    expect(response.body).toMatchObject({
      email: 'test@test.tn',
      total: 4,
      status: 'preparing',
      emailSent: true
    });

    // Vérifier le nouveau solde
    const card = await pool.query(
      'SELECT balance FROM cards WHERE email = $1',
      ['test@test.tn']
    );

    expect(Number(card.rows[0].balance)).toBe(16);

    // Vérifier le stock
    const dish = await pool.query(
      'SELECT stock FROM dishes WHERE id = 1'
    );

    expect(dish.rows[0].stock).toBe(19);

    // Vérifier l'envoi du reçu
    expect(mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'test@test.tn',
        text: expect.stringContaining('Total payé : 4.00 TND')
      })
    );
  });

  // =====================================
  // TEST 4 : ANNULATION
  // =====================================

  test('DELETE /orders/:id rembourse et restaure le stock', async () => {
    // Recharger une carte
    await request(app)
      .post('/cards/annulation@test.tn/topups')
      .send({ amount: 20 })
      .expect(200);

    // Créer une commande
    const created = await request(app)
      .post('/orders')
      .send({
        email: 'annulation@test.tn',
        items: [
          { dishId: 1, quantity: 2 }
        ]
      })
      .expect(201);

    expect(created.body.total).toBe(8);

    // Annuler la commande
    const cancelled = await request(app)
      .delete(`/orders/${created.body.id}`);

    expect(cancelled.status).toBe(200);

    expect(cancelled.body).toMatchObject({
      status: 'cancelled',
      refund: 8
    });

    // Vérifier le remboursement PostgreSQL
    const card = await pool.query(
      'SELECT balance FROM cards WHERE email = $1',
      ['annulation@test.tn']
    );

    expect(Number(card.rows[0].balance)).toBe(20);

    // Vérifier la restitution du stock
    const dish = await pool.query(
      'SELECT stock FROM dishes WHERE id = 1'
    );

    expect(dish.rows[0].stock).toBe(20);
  });

});