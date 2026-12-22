/**
 * pricing.js : calcul du total d'une commande (RG-05 et RG-06).
 * Tous les montants sont en centimes.
 *
 * computeTotal({ lines, promoApplied })
 *
 * subtotal       : somme des articles sans réduction
 * coffeeDiscount : prix du premier café offert
 * promoDiscount  : réduction de 10 % après la formule café
 * total          : montant final à payer
 */

function computeTotal({ lines, promoApplied }) {

  // Calcul du sous-total
  const subtotal = lines.reduce(
    (sum, line) => sum + line.priceCents * line.quantity,
    0
  );

  // Vérifier si la commande contient au moins un plat
  const hasMeal = lines.some(
    (line) => line.type === 'plat'
  );

  // Rechercher le café
  const coffee = lines.find(
    (line) => line.type === 'boisson'
  );

  // RG-05 : offrir seulement le premier café
  const coffeeDiscount =
    hasMeal && coffee ? coffee.priceCents : 0;

  // Total après la formule café
  const afterOffer = subtotal - coffeeDiscount;

  // RG-06 : appliquer ETU10 après la formule café
  const promoDiscount = promoApplied
    ? Math.round(afterOffer * 0.10)
    : 0;

  // Total final
  const total = afterOffer - promoDiscount;

  return {
    subtotal,
    coffeeDiscount,
    promoDiscount,
    total
  };
}

module.exports = { computeTotal };
