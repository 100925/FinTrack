function Input({ title, name, ...rest }) {
  return (
    <label>
      {title}
      <input name={name} required {...rest} />
    </label>
  );
}
function Amount({ title = "Amount (₹)", ...props }) {
  return (
    <Input
      title={title}
      name="amount"
      type="number"
      inputMode="decimal"
      min=".01"
      step=".01"
      max="999999999"
      {...props}
    />
  );
}
function Category({ value }) {
  return (
    <Input
      title="Category"
      name="category"
      maxLength={50}
      list="category-options"
      defaultValue={value || "Food"}
    />
  );
}

export { Input, Amount, Category };
