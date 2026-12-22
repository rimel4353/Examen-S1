/**
 * cafet.js : interface utilisateur BuvetteCampus.
 * Gestion des cartes, des recharges et des commandes.
 */

const messageEl = document.getElementById("message");
const balanceEl = document.getElementById("balance");
const menuEl = document.getElementById("menu");

// Afficher un message
function showMessage(text, kind) {
  messageEl.textContent = text;
  messageEl.className = kind;
}

// Formater un montant en TND
function money(value) {
  return `${Number(value).toFixed(2)} TND`;
}

// Récupérer l'e-mail
function currentEmail() {
  return document.getElementById("email").value.trim();
}

// =====================================
// CHARGEMENT DU MENU
// =====================================

async function loadMenu() {
  try {
    const response = await fetch("/menu");

    if (!response.ok) {
      throw new Error("Impossible de charger le menu");
    }

    const dishes = await response.json();

    menuEl.innerHTML = "";

    for (const dish of dishes) {
      const item = document.createElement("li");

      item.dataset.dishId = dish.id;

      item.append(
        `${dish.name} : ${money(dish.price)} (stock : ${dish.stock})`,
      );

      const input = document.createElement("input");

      input.type = "number";
      input.min = "0";
      input.value = "0";

      input.setAttribute("aria-label", `Quantité ${dish.name}`);

      item.appendChild(input);
      menuEl.appendChild(item);
    }
  } catch (error) {
    showMessage(error.message, "error");
  }
}

// =====================================
// CONSULTATION DU SOLDE
// =====================================

async function refreshBalance() {
  const email = currentEmail();

  if (email === "") {
    showMessage("Veuillez saisir votre e-mail", "error");
    return;
  }

  try {
    const response = await fetch(`/cards/${encodeURIComponent(email)}`);

    const body = await response.json();

    if (!response.ok) {
      balanceEl.textContent = "Solde : aucune carte";

      showMessage(body.error || "Impossible de consulter la carte", "error");

      return;
    }

    balanceEl.textContent = `Solde : ${money(body.balance)}`;
  } catch {
    showMessage("Erreur de connexion au serveur", "error");
  }
}

// =====================================
// RECHARGE DE LA CARTE
// =====================================

async function topUp() {
  const email = currentEmail();

  const amount = Number(document.getElementById("amount").value);

  try {
    const response = await fetch(`/cards/${encodeURIComponent(email)}/topups`, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({ amount }),
    });

    const body = await response.json();

    if (!response.ok) {
      showMessage(body.error || "Erreur de recharge", "error");
      return;
    }

    showMessage(`Recharge effectuée : ${money(amount)}`, "ok");

    await refreshBalance();
  } catch {
    showMessage("Erreur de connexion au serveur", "error");
  }
}

// =====================================
// PASSER UNE COMMANDE
// =====================================

async function order() {
  const items = [];

  // Récupérer les quantités sélectionnées
  for (const item of menuEl.querySelectorAll("li")) {
    const quantity = Number(item.querySelector("input").value);

    if (quantity > 0) {
      items.push({
        dishId: Number(item.dataset.dishId),
        quantity,
      });
    }
  }

  // Récupérer le code promo
  const promoCode = document.getElementById("promo").value.trim();

  try {
    const response = await fetch("/orders", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        email: currentEmail(),
        items,

        // CORRECTION 1 :
        // Conserver le code promo en majuscules
        promoCode: promoCode === "" ? undefined : promoCode,
      }),
    });

    const body = await response.json();

    // CORRECTION 2 :
    // Afficher le véritable message de l'API
    if (!response.ok) {
      showMessage(body.error || "Une erreur est survenue", "error");
      return;
    }

    // Commande réussie
    showMessage(
      `Commande ${body.id} confirmée, total ${money(body.total)}`,
      "ok",
    );

    // Actualiser le solde
    await refreshBalance();

    // Actualiser le menu
    await loadMenu();
  } catch {
    showMessage("Erreur de connexion au serveur", "error");
  }
}

// =====================================
// ÉVÉNEMENTS
// =====================================

document
  .getElementById("show-balance")
  .addEventListener("click", refreshBalance);

document.getElementById("topup").addEventListener("click", topUp);

document.getElementById("order").addEventListener("click", order);

// Charger le menu au démarrage
loadMenu();
