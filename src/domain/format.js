/**
 * format.js : montants et texte du reçu (RG-08).
 * Les montants sont en centimes.
 *
 * formatAmount(cents)
 *   Renvoie le montant en TND avec 2 décimales.
 *
 * receiptText({ totalCents, balanceCents })
 *   Renvoie le total payé, le solde restant
 *   et la mention "Solde faible" si nécessaire.
 */

const LOW_BALANCE_CENTS = 500;

// Formater un montant avec deux décimales
function formatAmount(cents) {
  return (cents / 100).toFixed(2);
}

// Générer le texte du reçu
function receiptText({ totalCents, balanceCents }) {
  let text =
    `Total payé : ${formatAmount(totalCents)} TND. ` +
    `Solde restant : ${formatAmount(balanceCents)} TND.`;

  // RG-08 : avertissement si solde inférieur à 5 TND
  if (balanceCents < LOW_BALANCE_CENTS) {
    text += ' Solde faible.';
  }

  return text;
}

module.exports = { formatAmount, receiptText };