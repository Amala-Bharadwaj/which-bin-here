const NAMES = { toronto: "Toronto", hawkesbury: "Hawkesbury", brisbane: "Brisbane" };
const PLACE = { recycling: "recycling", organics: "organics", garbage: "garbage", "drop-off": "not a curbside bin" };
const pct = x => `${Math.round(x * 100)}%`;
const slides = [...document.querySelectorAll(".slide")];
const dots = document.getElementById("dots");

function show(i) {
  i = Math.max(1, Math.min(slides.length, i));
  slides.forEach((s, k) => s.classList.toggle("active", k === i - 1));
  dots.querySelectorAll("button").forEach((d, k) => d.setAttribute("aria-current", k === i - 1));
  if (location.hash !== `#${i}`) history.replaceState(null, "", `#${i}`);
  return i;
}

slides.forEach((_, k) => {
  const d = document.createElement("button");
  d.type = "button";
  d.textContent = k + 1;
  d.onclick = () => (current = show(k + 1));
  dots.appendChild(d);
});

let current = show(parseInt(location.hash.slice(1)) || 1);
addEventListener("keydown", e => {
  if (e.key === "ArrowRight" || e.key === " ") current = show(current + 1);
  if (e.key === "ArrowLeft") current = show(current - 1);
});
addEventListener("hashchange", () => (current = show(parseInt(location.hash.slice(1)) || 1)));

const r = await fetch("data/results.json").then(x => x.json());

const pairs = Object.values(r.matched_pairs).reduce((a, p) => ({ pairs: a.pairs + p.pairs, disagree: a.disagree + p.disagree }), { pairs: 0, disagree: 0 });
document.getElementById("flipShare").textContent = `${pairs.disagree} of ${pairs.pairs}`;
document.getElementById("flipNote").textContent = `We paired every item that two of the three cities list under the same words. In ${pct(pairs.disagree / pairs.pairs)} of those ${pairs.pairs} pairs, the two cities' own lists send it to different places.`;
const pick = ["juice boxes", "coffee grounds", "shredded paper", "plastic shopping bags", "food waste", "Tupperware", "grass clippings", "Palm fronds"];
const list = document.getElementById("flipList");
for (const name of pick) {
  const d = r.disagreements.find(x => x.a_name === name);
  if (!d) continue;
  const row = document.createElement("div");
  row.className = "flip-row";
  row.innerHTML = `<b></b><span class="a"></span><span class="b"></span>`;
  row.querySelector("b").textContent = d.a_name;
  row.querySelector(".a").textContent = `${NAMES[d.a_city]}: ${PLACE[d.a_label]}`;
  row.querySelector(".b").textContent = `${NAMES[d.b_city]}: ${PLACE[d.b_label]}`;
  list.appendChild(row);
}

const series = [
  ["majority", "Always guess the most common answer"],
  ["other", "Use the other two cities' rules"],
  ["nearest", "Search box (closest listed name)"],
  ["adapted", "Which Bin Here model"],
];
const bars = document.getElementById("bars");
for (const [city, res] of Object.entries(r.within_city)) {
  const col = document.createElement("div");
  col.className = "bar-city";
  col.innerHTML = `<h3>${NAMES[city]} <small>${res.items} items</small></h3>`;
  for (const [k, label] of series) {
    const row = document.createElement("div");
    row.className = "bar-row" + (k === "adapted" ? " ours" : "");
    row.innerHTML = `<span class="bar-label"></span><span class="bar-track"><span class="bar-fill" style="width:${res[k] * 100}%"></span></span><span class="bar-num">${pct(res[k])}</span>`;
    row.querySelector(".bar-label").textContent = label;
    col.appendChild(row);
  }
  bars.appendChild(col);
}

const abst = document.getElementById("abst");
for (const [city, curve] of Object.entries(r.abstain)) {
  const all = curve[0];
  const cut = curve.find(c => c.threshold === 0.75);
  const card = document.createElement("div");
  card.className = "abst-card";
  card.innerHTML = `<h3>${NAMES[city]}</h3>
    <div class="abst-row"><span>Answer everything</span><b>${pct(all.accuracy)} right</b></div>
    <div class="abst-row ours"><span>Answer only when 75% sure</span><b>${pct(cut.accuracy)} right</b></div>
    <div class="abst-row"><span>Share it still answers</span><b>${pct(cut.answered)}</b></div>`;
  abst.appendChild(card);
}
