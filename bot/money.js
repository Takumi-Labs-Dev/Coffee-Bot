// Adds up free-text prices like "$10", "₱50", "100 robux" so the amount can be pre-filled.
function parsePrice(text) {
  const match = String(text || '').trim().match(/^([^\d]*?)\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([^\d]*)$/);
  if (!match) return null;
  const [, prefix, whole, decimals = '', suffix] = match;
  return { value: Number(whole.replace(/,/g, '') + decimals), prefix: prefix.trim(), suffix: suffix.trim() };
}

// lines: [{ price, qty }]. Returns '' unless every price parses in the same currency.
function totalFor(lines) {
  const parsed = lines.map((l) => ({ ...parsePrice(l.price), qty: l.qty }));
  if (!parsed.length || parsed.some((p) => p.value === undefined)) return '';
  const unit = (p) => `${p.prefix.toLowerCase()}|${p.suffix.toLowerCase()}`;
  if (parsed.some((p) => unit(p) !== unit(parsed[0]))) return '';
  const sum = Math.round(parsed.reduce((t, p) => t + p.value * p.qty, 0) * 100) / 100;
  const { prefix, suffix } = parsed[0];
  const number = sum.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const gap = /[a-z]$/i.test(prefix) ? ' ' : '';
  return `${prefix}${gap}${number}${suffix ? ` ${suffix}` : ''}`;
}

module.exports = { parsePrice, totalFor };
