// Layout helpers for the forecast chart.

// Each model gets its own colour and dash so lines stay distinct without colour.
export const MODEL_STYLES = {
  model_a: { color: "#0f766e", dash: "" },
  model_b: { color: "#1d4ed8", dash: "8 4" },
  model_c: { color: "#7c3aed", dash: "2 3" },
  model_d: { color: "#c2410c", dash: "10 3 2 3" },
};

export const modelLabel = name => name.replace(/^model_/, "Model ").replace(/ ([a-z])$/, (_, c) => " " + c.toUpperCase());

// Move label centres apart so neighbours are at least `gap` apart, staying within [min, max].
export function spreadLabels(ys, gap, min = -Infinity, max = Infinity) {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + gap);
  const overflow = order.length ? order[order.length - 1].y - max : 0;
  if (overflow > 0) order.forEach(o => { o.y -= overflow; });
  for (let k = order.length - 2; k >= 0; k--) order[k].y = Math.min(order[k].y, order[k + 1].y - gap);
  if (order.length && order[0].y < min) {
    const shift = min - order[0].y;
    order.forEach(o => { o.y += shift; });
  }
  const out = Array(ys.length);
  order.forEach(o => { out[o.i] = o.y; });
  return out;
}
