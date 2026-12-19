export const CITIES = {
  toronto: {
    name: "Toronto", region: "Ontario, Canada", source: "Toronto Waste Wizard",
    bins: {
      recycling: { name: "Blue Bin", body: "#1f5fbf", lid: "#174a96" },
      organics: { name: "Green Bin", body: "#2f8a3e", lid: "#246b30" },
      garbage: { name: "Garbage Bin", body: "#3d3f44", lid: "#2a2c30" },
      "drop-off": { name: "Not a curbside bin", body: "#c9772b", lid: "#a35f20" },
    },
  },
  hawkesbury: {
    name: "Hawkesbury", region: "New South Wales, Australia", source: "Hawkesbury Waste Guide",
    bins: {
      recycling: { name: "Yellow lid recycling", body: "#4b4f55", lid: "#f2c230" },
      organics: { name: "Green lid garden organics", body: "#4b4f55", lid: "#3d9a4a" },
      garbage: { name: "Red lid general waste", body: "#4b4f55", lid: "#d2412f" },
      "drop-off": { name: "Not a kerbside bin", body: "#c9772b", lid: "#a35f20" },
    },
  },
  brisbane: {
    name: "Brisbane", region: "Queensland, Australia", source: "Brisbane What goes in my bins",
    bins: {
      recycling: { name: "Yellow bin", body: "#4b4f55", lid: "#f2c230" },
      organics: { name: "Green bin (garden)", body: "#4b4f55", lid: "#3d9a4a" },
      garbage: { name: "Red bin", body: "#4b4f55", lid: "#d2412f" },
      "drop-off": { name: "Not a kerbside bin", body: "#c9772b", lid: "#a35f20" },
    },
  },
};

export const SURE = 0.75;
const MATCH = 0.95;

function ngrams(text, [lo, hi]) {
  const out = [];
  for (const word of text.toLowerCase().split(/\s+/).filter(Boolean)) {
    const w = ` ${word} `;
    for (let n = lo; n <= hi; n++) {
      let offset = 0;
      out.push(w.slice(offset, offset + n));
      while (offset + n < w.length) {
        offset += 1;
        out.push(w.slice(offset, offset + n));
      }
      if (offset === 0) break;
    }
  }
  return out;
}

export function key(text) {
  return text.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean)
    .map(t => t.length > 4 && /(xes|ses|shes|ches)$/.test(t) ? t.slice(0, -2) : t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t)
    .join(" ");
}

export class Sorter {
  constructor(model, items) {
    this.model = model;
    this.items = {};
    for (const it of items) {
      it.vec = this.vectorize(it.name);
      it.key = key(it.name);
      (this.items[it.city] ??= []).push(it);
    }
  }

  vectorize(text) {
    const counts = new Map();
    for (const g of ngrams(text, this.model.ngram)) {
      const j = this.model.vocab[g];
      if (j !== undefined) counts.set(j, (counts.get(j) || 0) + 1);
    }
    let norm = 0;
    const vec = new Map();
    for (const [j, c] of counts) {
      const v = (1 + Math.log(c)) * this.model.idf[j];
      vec.set(j, v);
      norm += v * v;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [j, v] of vec) vec.set(j, v / norm);
    return vec;
  }

  predict(vec, city) {
    const w = this.model.weights[city];
    const logits = this.model.intercept[city].map((b, l) => {
      let s = b;
      for (const [j, v] of vec) s += w[l][j] * v;
      return s;
    });
    const top = Math.max(...logits);
    const exp = logits.map(z => Math.exp(z - top));
    const sum = exp.reduce((a, b) => a + b, 0);
    return exp.map(e => e / sum);
  }

  ranked(vec, city) {
    return this.items[city].map(it => {
      let s = 0;
      for (const [j, v] of vec) {
        const u = it.vec.get(j);
        if (u) s += u * v;
      }
      return { item: it, sim: s };
    }).sort((a, b) => b.sim - a.sim);
  }

  answer(text, city) {
    const vec = this.vectorize(text);
    const ranked = this.ranked(vec, city);
    const probs = this.predict(vec, city);
    const k = key(text);
    let listed = ranked.filter(r => r.item.key === k);
    if (!listed.length) listed = ranked.filter(r => r.sim >= MATCH).slice(0, 1);
    if (!listed.length) listed = ranked.filter(r => r.item.key.startsWith(k + " ") && k.length > 3).slice(0, 3);
    const close = ranked.slice(0, 3);
    if (listed.length) {
      const labels = new Set(listed.map(r => r.item.label));
      return { kind: labels.size > 1 ? "depends" : "listed", label: listed[0].item.label, listed: listed.map(r => r.item), probs, confidence: 1, close };
    }
    const top = probs.indexOf(Math.max(...probs));
    return { kind: probs[top] >= SURE ? "predicted" : "unsure", label: this.model.labels[top], probs, confidence: probs[top], listed: [], close };
  }
}
