"use strict";

const fundBar = document.getElementById("contribute");
const form = fundBar.querySelector("form");
const customAmount = form.elements.namedItem("custom_amount");
const choice = form.elements.namedItem("amount");
const submit = form.querySelector(".fund-submit");
const amountDisplay = submit.querySelector("[data-amount-display]");
const notice = fundBar.querySelector("[data-checkout-notice]");
const publicUrl = document.querySelector('link[rel="canonical"]').href;

function showCheckoutNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function renderAmount() {
  const isCustom = choice.value === "custom";
  customAmount.required = isCustom;
  customAmount.disabled = !isCustom;

  const amount = isCustom ? customAmount.value : choice.value;
  const validFormat = /^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(amount);
  const validAmount = validFormat && Number(amount) >= 1;
  customAmount.setCustomValidity(isCustom && validFormat && !validAmount ? "Enter at least AU$1." : "");
  const decimals = amount.includes(".") ? 2 : 0;
  amountDisplay.textContent = validAmount
    ? `· $${Number(amount).toLocaleString("en-AU", { minimumFractionDigits: decimals })}`
    : "";
}

form.addEventListener("input", () => {
  renderAmount();
});

const dialog = document.querySelector(".checkout-dialog");
const status = dialog.querySelector(".checkout-state");
const retry = dialog.querySelector(".checkout-retry");
let stripeReady;
let checkout;
let sequence = 0;
let requestId;
let selectedCents;

function loadStripe() {
  if (window.Stripe) return Promise.resolve(window.Stripe);
  if (!stripeReady) {
    stripeReady = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/endive/stripe.js";
      script.onload = () => resolve(window.Stripe);
      script.onerror = () => {
        script.remove();
        stripeReady = undefined;
        reject(new Error("Stripe could not load. Check your connection and try again."));
      };
      document.head.append(script);
    });
  }
  return stripeReady;
}

async function openCheckout() {
  const run = ++sequence;
  retry.hidden = true;
  status.textContent = "Loading secure checkout…";
  if (!dialog.open) dialog.showModal();
  try {
    const Stripe = await loadStripe();
    if (run !== sequence) return;
    const response = await fetch(form.action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({amount: selectedCents, attempt: requestId})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Checkout could not start.");
    if (run !== sequence) return;
    const embedded = await Stripe(data.publishableKey).createEmbeddedCheckoutPage({
      fetchClientSecret: async () => data.clientSecret,
      onComplete: () => {
        if (run !== sequence) return;
        checkout?.destroy();
        checkout = undefined;
        requestId = undefined;
        status.textContent = "Contribution received. Thank you for backing Sparechips.";
      }
    });
    if (run !== sequence) { embedded.destroy(); return; }
    checkout = embedded;
    checkout.mount("#stripe-checkout");
    status.textContent = "";
  } catch (error) {
    if (run !== sequence) return;
    status.textContent = error.message?.startsWith("Please wait") ? error.message :
      "Secure checkout couldn’t load. Check your connection and try again.";
    retry.hidden = false;
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const raw = choice.value === "custom" ? customAmount.value : choice.value;
  if (!/^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(raw)) return;
  const [dollars, fraction = ""] = raw.split(".");
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents < 100 || dialog.open) return;
  selectedCents = cents;
  requestId = crypto.randomUUID();
  openCheckout();
});
dialog.querySelector("[data-close-checkout]").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  sequence++;
  checkout?.destroy();
  checkout = undefined;
  submit.focus({ preventScroll: true });
});
retry.addEventListener("click", openCheckout);

window.addEventListener("pageshow", () => {
  submit.disabled = false;
  renderAmount();
});

for (const link of document.querySelectorAll("[data-focus-fund]")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    form.querySelector('input[name="amount"]:checked').focus({ preventScroll: true });
  });
}

const currentUrl = new URL(location.href);
if (currentUrl.searchParams.get("checkout") === "cancelled") {
  showCheckoutNotice("Checkout cancelled. You can start again whenever you’re ready.");
  currentUrl.searchParams.delete("checkout");
  history.replaceState(null, "", currentUrl);
}

function reserveFundBarSpace() {
  document.documentElement.style.setProperty("--fund-height", `${fundBar.offsetHeight}px`);
}

renderAmount();
reserveFundBarSpace();
new ResizeObserver(reserveFundBarSpace).observe(fundBar);

const shareButton = document.querySelector("[data-share]");
const shareLabel = shareButton.querySelector("[data-share-label]");
const shareStatus = document.querySelector("[data-share-status]");
let shareReset;
shareButton.hidden = false;

shareButton.addEventListener("click", async () => {
  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, url: publicUrl });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }

  try {
    await navigator.clipboard.writeText(publicUrl);
    shareLabel.textContent = "Copied";
    shareStatus.textContent = "Sparechips link copied.";
    clearTimeout(shareReset);
    shareReset = setTimeout(() => {
      shareLabel.textContent = "Share";
      shareStatus.textContent = "";
    }, 2000);
  } catch {
    window.prompt("Copy the Sparechips link", publicUrl);
  }
});

const meter = fundBar.querySelector("progress");
const roundTotal = fundBar.querySelector("[data-round-total]");
let refreshingRound = false;

async function refreshRound() {
  if (refreshingRound || document.hidden) return;
  refreshingRound = true;
  try {
    const response = await fetch("/api/fundraising", {cache: "no-store"});
    if (!response.ok) return;
    const {total, target} = await response.json();
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(target) || target <= 0) return;
    const amount = (total / 100).toLocaleString("en-AU", {
      minimumFractionDigits: total % 100 ? 2 : 0, maximumFractionDigits: 2
    });
    roundTotal.textContent = "A$" + amount + " raised";
    meter.max = target / 100;
    meter.value = Math.min(total, target) / 100;
    meter.setAttribute("aria-valuetext", roundTotal.textContent + " towards A$100,000");
  } catch {
    // Keep the last confirmed reading while offline.
  } finally {
    refreshingRound = false;
  }
}
refreshRound();
setInterval(refreshRound, 15000);
document.addEventListener("visibilitychange", refreshRound);
