/**
 * cafeService.js : règles de gestion de la cafétéria.
 * Conforme aux règles RG-01 à RG-11.
 *
 * createCafeService({ repository, mailer })
 *
 * repository : accès aux données
 * mailer : service d'envoi d'e-mails
 *
 * Les montants du repository sont en centimes.
 */

const { CafeError } = require('./cafeError');
const { computeTotal } = require('../domain/pricing');
const { receiptText } = require('../domain/format');

const MIN_TOPUP = 5;
const MAX_TOPUP = 20;
const MAX_BALANCE_CENTS = 50 * 100;
const MAX_ARTICLES = 5;
const PROMO_CODE = 'ETU10';

// RG-01 : validation et normalisation de l'e-mail
function normalizeEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) {
    throw new CafeError(400, 'E-mail invalide');
  }

  return email.trim().toLowerCase();
}

function createCafeService({ repository, mailer }) {

  // RG-02 : recharger une carte
  async function topUp({ email: rawEmail, amount }) {
    const email = normalizeEmail(rawEmail);

    // Montant entier compris entre 5 et 20 inclus
    if (
      !Number.isInteger(amount) ||
      amount < MIN_TOPUP ||
      amount > MAX_TOPUP
    ) {
      throw new CafeError(400, 'Montant invalide');
    }

    const card = await repository.findCard(email);

    const newBalance =
      (card ? card.balanceCents : 0) + amount * 100;

    // Un solde exactement égal à 50 TND est accepté
    if (newBalance > MAX_BALANCE_CENTS) {
      throw new CafeError(409, 'Plafond du solde dépassé');
    }

    await repository.saveCard({
      email,
      balanceCents: newBalance,
      promoUsed: card ? card.promoUsed : false,
    });

    return {
      email,
      balance: newBalance / 100,
    };
  }

  // RG-01 : retrouver une carte existante
  async function findExistingCard(rawEmail) {
    const email = normalizeEmail(rawEmail);

    const card = await repository.findCard(email);

    if (!card) {
      throw new CafeError(404, 'Carte inconnue');
    }

    return card;
  }

  // Consulter le solde d'une carte
  async function getCard({ email }) {
    const card = await findExistingCard(email);

    return {
      email: card.email,
      balance: card.balanceCents / 100,
    };
  }

  // RG-03 à RG-08 : passer une commande
  async function placeOrder({
    email: rawEmail,
    items,
    promoCode,
  }) {

    const card = await findExistingCard(rawEmail);

    // RG-03 : commande non vide
    if (!Array.isArray(items) || items.length === 0) {
      throw new CafeError(400, 'Commande vide');
    }

    // RG-03 : quantités entières positives
    if (
      !items.every(
        (item) =>
          item &&
          Number.isInteger(item.quantity) &&
          item.quantity >= 1
      )
    ) {
      throw new CafeError(400, 'Quantité invalide');
    }

    // RG-03 : maximum 5 articles au total
    const totalArticles = items.reduce(
      (sum, item) => sum + item.quantity,
      0
    );

    if (totalArticles > MAX_ARTICLES) {
      throw new CafeError(
        400,
        'Maximum 5 articles par commande'
      );
    }

    // RG-03 : interdire les plats en double
    if (
      new Set(items.map((item) => item.dishId)).size !==
      items.length
    ) {
      throw new CafeError(400, 'Plat en double');
    }

    // RG-04 : disponibilité et stock
    const lines = [];

    for (const item of items) {
      const dish = await repository.findDish(item.dishId);

      if (!dish) {
        throw new CafeError(404, 'Plat inconnu');
      }

      // Quantité égale au stock acceptée
      if (item.quantity > dish.stock) {
        throw new CafeError(409, 'Stock insuffisant');
      }

      lines.push({
        dishId: dish.id,
        type: dish.type,
        priceCents: dish.priceCents,
        quantity: item.quantity,
      });
    }

    // RG-06 : validation du code promo
    const promoApplied =
      promoCode !== undefined &&
      promoCode !== null &&
      promoCode !== '';

    if (promoApplied && promoCode !== PROMO_CODE) {
      throw new CafeError(400, 'Code promo inconnu');
    }

    if (promoApplied && card.promoUsed) {
      throw new CafeError(
        400,
        'Code promo déjà utilisé'
      );
    }

    // RG-05 et RG-06 : calcul du prix
    const pricing = computeTotal({
      lines,
      promoApplied,
    });

    // RG-07 : vérifier le solde
    if (pricing.total > card.balanceCents) {
      throw new CafeError(409, 'Solde insuffisant');
    }

    // Enregistrer la commande
    const order = await repository.placeOrder({
      email: card.email,
      lines,
      totalCents: pricing.total,
      promoUsed: promoApplied,
    });

    // RG-08 : envoi du reçu
    let emailSent = true;

    try {
      await mailer.send({
        to: card.email,
        subject: `Commande ${order.id} confirmée`,
        text: receiptText({
          totalCents: pricing.total,
          balanceCents:
            card.balanceCents - pricing.total,
        }),
      });
    } catch {
      // La commande reste valide même si l'e-mail échoue
      emailSent = false;
    }

    return {
      id: order.id,
      email: card.email,
      total: pricing.total / 100,
      status: 'preparing',
      emailSent,
    };
  }

  // Retrouver une commande existante
  async function findExistingOrder(id) {
    const order = await repository.findOrder(id);

    if (!order) {
      throw new CafeError(
        404,
        'Commande introuvable'
      );
    }

    return order;
  }

  // RG-09 : servir une commande
  async function serveOrder({ id }) {
    const order = await findExistingOrder(id);

    if (order.status !== 'preparing') {
      throw new CafeError(
        409,
        'La commande ne peut plus changer de statut'
      );
    }

    await repository.setStatus(id, 'served');

    return {
      id,
      status: 'served',
    };
  }

  // RG-10 : annuler une commande
  async function cancelOrder({ id }) {
    const order = await findExistingOrder(id);

    if (order.status === 'served') {
      throw new CafeError(
        409,
        'Commande déjà servie'
      );
    }

    if (order.status === 'cancelled') {
      throw new CafeError(
        409,
        'Commande déjà annulée'
      );
    }

    await repository.cancelOrder(id);

    return {
      id,
      status: 'cancelled',
      refund: order.totalCents / 100,
    };
  }

  // RG-11 : historique des commandes
  async function listOrders({ email }) {
    const card = await findExistingCard(email);

    const orders = await repository.listOrdersByCard(
      card.email
    );

    return orders.map((order) => ({
      id: order.id,
      total: order.totalCents / 100,
      status: order.status,
    }));
  }

  return {
    topUp,
    getCard,
    placeOrder,
    serveOrder,
    cancelOrder,
    listOrders,
  };
}

module.exports = { createCafeService };