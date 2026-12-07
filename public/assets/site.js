"use strict";

const fundBar = document.getElementById("contribute");
const form = fundBar.querySelector("form");
const customAmount = form.elements.namedItem("custom_amount");
const choice = form.elements.namedItem("amount");
const attempt = form.elements.namedItem("attempt");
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
  attempt.value = "";
  renderAmount();
});

form.addEventListener("submit", (event) => {
  if (location.protocol === "file:" || document.body.hasAttribute("data-review")) {
    event.preventDefault();
    showCheckoutNotice("Review copy. Checkout is available on the deployed site.");
    return;
  }

  if (!attempt.value && typeof globalThis.crypto?.randomUUID === "function") {
    attempt.value = globalThis.crypto.randomUUID();
  }
  submit.disabled = true;
});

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
