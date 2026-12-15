const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
export function money(paise) {
  return inr.format(paise / 100);
}
