import { CITIES, SURE, Sorter } from "./sorter.js";

const ORDER = ["recycling", "organics", "garbage", "drop-off"];
const CHIPS = ["juice box", "coffee grounds", "shredded paper", "pizza box", "banana peel", "plastic clamshell", "dead AA battery", "old t-shirt"];
const SVG = "http://www.w3.org/2000/svg";
const $ = id => document.getElementById(id);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const params = new URLSearchParams(location.search);
let city = CITIES[params.get("city")] ? params.get("city") : "toronto";
let sorter;
let lastText = "";

function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent?.appendChild(node);
  return node;
}

function drawBin(g, bin, x, label) {
  const group = el("g", { transform: `translate(${x},0)`, "data-label": label }, g);
  if (label === "drop-off") {
    el("rect", { x: -5, y: 70, width: 10, height: 135, fill: "#6d6a63" }, group);
    const sign = el("g", { class: "lid" }, group);
    el("rect", { x: -70, y: 52, width: 140, height: 62, rx: 6, fill: bin.lid }, sign);
    const t = el("text", { x: 0, y: 78, "text-anchor": "middle", class: "sign-text" }, sign);
    t.textContent = "DROP-OFF";
    const t2 = el("text", { x: 0, y: 100, "text-anchor": "middle", class: "sign-sub" }, sign);
    t2.textContent = "depot or special pickup";
  } else {
    el("path", { d: "M-58,92 L58,92 L50,198 L-50,198 Z", fill: bin.body, class: "body" }, group);
    el("path", { d: "M-46,108 L46,108", stroke: "rgba(255,255,255,.12)", "stroke-width": 3 }, group);
    el("circle", { cx: -40, cy: 204, r: 9, fill: "#1d1d1f" }, group);
    el("circle", { cx: 40, cy: 204, r: 9, fill: "#1d1d1f" }, group);
    const lid = el("g", { class: "lid" }, group);
    el("rect", { x: -64, y: 78, width: 128, height: 16, rx: 4, fill: bin.lid }, lid);
    el("rect", { x: -18, y: 72, width: 36, height: 8, rx: 3, fill: bin.lid }, lid);
  }
  const name = el("text", { x: 0, y: 238, "text-anchor": "middle", class: "bin-name" }, group);
  name.textContent = bin.name;
  return group;
}

function drawStreet() {
  const svg = $("street");
  svg.replaceChildren();
  el("rect", { x: 0, y: 212, width: 1000, height: 6, rx: 3, fill: "#b9b2a3" }, svg);
  const bins = CITIES[city].bins;
  ORDER.forEach((label, i) => drawBin(svg, bins[label], 140 + i * 240, label));
  el("g", { id: "token" }, svg);
}

function animate(duration, step) {
  return new Promise(done => {
    if (reduce) { step(1); return done(); }
    const t0 = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - t0) / duration);
      step(t);
      t < 1 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });
}
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

let dropId = 0;
async function dropInto(label, text, unsure) {
  const id = ++dropId;
  const svg = $("street");
  svg.classList.add("answered");
  svg.querySelectorAll("g[data-label]").forEach(g => {
    g.classList.toggle("on", g.dataset.label === label && !unsure);
    g.classList.toggle("maybe", g.dataset.label === label && unsure);
  });
  const token = svg.querySelector("#token");
  token.replaceChildren();
  const w = Math.min(260, 26 + text.length * 10.5);
  el("rect", { x: -w / 2, y: -20, width: w, height: 40, rx: 20, class: unsure ? "token unsure" : "token" }, token);
  const t = el("text", { x: 0, y: 6, "text-anchor": "middle", class: "token-text" }, token);
  t.textContent = text.length > 22 ? text.slice(0, 21) + "..." : text;
  const tx = 140 + ORDER.indexOf(label) * 240;
  const lid = svg.querySelector(`g[data-label="${label}"] .lid`);
  const pivot = label === "drop-off" ? "0 52" : "-64 86";
  if (unsure) {
    await animate(700, p => token.setAttribute("transform", `translate(${500 + (tx - 500) * ease(p)},${58 + 12 * ease(p)})`));
    return;
  }
  await animate(650, p => token.setAttribute("transform", `translate(${500 + (tx - 500) * ease(p)},58)`));
  if (id !== dropId) return;
  await animate(260, p => lid.setAttribute("transform", `rotate(${-38 * ease(p)} ${pivot})`));
  await animate(420, p => token.setAttribute("transform", `translate(${tx},${58 + 100 * ease(p)}) scale(${1 - 0.55 * ease(p)})`));
  if (id !== dropId) return;
  token.setAttribute("opacity", 0);
  await animate(260, p => lid.setAttribute("transform", `rotate(${-38 * (1 - ease(p))} ${pivot})`));
  token.removeAttribute("opacity");
  token.replaceChildren();
}

function describe(ans, c) {
  const bin = CITIES[c].bins[ans.label];
  const pct = Math.round(ans.confidence * 100);
  if (ans.kind === "listed") return { tag: "On the city list", head: bin.name, how: `${CITIES[c].name} lists "${ans.listed[0].display}" in its own sorting guide.` };
  if (ans.kind === "depends") return { tag: "Depends", head: "It depends", how: `${CITIES[c].name} lists more than one version of this item, and they go in different places.` };
  if (ans.kind === "predicted") return { tag: `Predicted, ${pct}% sure`, head: bin.name, how: `${CITIES[c].name}'s list does not have this exact item. The model learned ${CITIES[c].name}'s rules from its list and is ${pct}% sure.` };
  return { tag: "Not sure", head: "Not sure", how: `${CITIES[c].name}'s list does not have this exact item and the model is only ${pct}% sure. Best guess: ${bin.name}. Check with the city before you throw it in.` };
}

function renderDetail(ans) {
  const d = $("detail");
  d.replaceChildren();
  const rows = ans.listed.length ? ans.listed : [];
  for (const it of rows.slice(0, 3)) {
    const row = document.createElement("div");
    row.className = "rule";
    const b = CITIES[city].bins[it.label];
    row.innerHTML = `<span class="swatch" style="background:${b.lid}"></span><div><strong></strong><span class="rule-bin"></span><p></p></div>`;
    row.querySelector("strong").textContent = it.display;
    row.querySelector(".rule-bin").textContent = ` goes to ${b.name}`;
    row.querySelector("p").textContent = it.advice || "";
    d.appendChild(row);
  }
  if (!rows.length) {
    const near = document.createElement("div");
    near.className = "near";
    near.innerHTML = `<span class="near-label">Closest items on ${CITIES[city].name}'s list</span>`;
    for (const { item } of ans.close) {
      const b = CITIES[city].bins[item.label];
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "near-chip";
      chip.innerHTML = `<span class="swatch" style="background:${b.lid}"></span>`;
      chip.append(`${item.display} (${b.name})`);
      chip.onclick = () => run(item.name);
      near.appendChild(chip);
    }
    d.appendChild(near);
  }
}

function renderLine(text, mine) {
  const grid = $("lineGrid");
  grid.replaceChildren();
  const others = Object.keys(CITIES);
  let flips = 0;
  for (const c of others) {
    const ans = c === city ? mine : sorter.answer(text, c);
    const info = describe(ans, c);
    const bin = CITIES[c].bins[ans.label];
    const firm = ans.kind === "listed" || ans.kind === "predicted";
    const differs = c !== city && firm && (mine.kind === "listed" || mine.kind === "predicted") && ans.label !== mine.label;
    if (differs) flips++;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "city-card" + (c === city ? " mine" : "") + (differs ? " flip" : "");
    card.innerHTML = `
      <svg viewBox="0 0 60 64" class="mini" aria-hidden="true">
        <path d="M10,20 L50,20 L46,58 L14,58 Z" fill="${bin.body}"/>
        <rect x="6" y="12" width="48" height="9" rx="3" fill="${bin.lid}"/>
      </svg>
      <div class="cc-body">
        <div class="cc-city"></div>
        <div class="cc-bin"></div>
        <div class="cc-tag"></div>
      </div>
      ${differs ? '<span class="flip-badge">Different bin</span>' : ""}`;
    card.querySelector(".cc-city").textContent = CITIES[c].name + (c === city ? " (you)" : "");
    card.querySelector(".cc-bin").textContent = ans.kind === "depends" ? "It depends" : ans.kind === "unsure" ? "Not sure" : bin.name;
    card.querySelector(".cc-tag").textContent = ans.kind === "unsure" ? `Best guess ${bin.name}, ${Math.round(ans.confidence * 100)}%` : info.tag;
    card.onclick = () => setCity(c);
    grid.appendChild(card);
  }
  $("lineNote").textContent = flips
    ? `This item goes in a different place in ${flips === 1 ? "one other city" : "both other cities"}. Advice written for somewhere else would be wrong here.`
    : "The same item, checked against the other two cities' own lists.";
}

function run(text) {
  text = text.trim();
  if (!text || !sorter) return;
  lastText = text;
  $("q").value = text;
  const ans = sorter.answer(text, city);
  const info = describe(ans, city);
  $("verdict").textContent = info.head;
  $("verdict").className = ans.kind;
  $("how").textContent = info.how;
  const meter = $("meter");
  meter.hidden = false;
  $("meterFill").style.width = `${Math.round(ans.confidence * 100)}%`;
  $("meterFill").className = "meter-fill " + ans.kind;
  $("meterNum").textContent = ans.kind === "listed" || ans.kind === "depends" ? "City list" : `${Math.round(ans.confidence * 100)}%`;
  renderDetail(ans);
  renderLine(text, ans);
  const url = new URL(location.href);
  url.searchParams.set("city", city);
  url.searchParams.set("item", text);
  history.replaceState(null, "", url);
  dropInto(ans.label, text, ans.kind === "unsure" || ans.kind === "depends");
}

function setCity(c) {
  city = c;
  document.querySelectorAll(".city-pill").forEach(p => p.setAttribute("aria-pressed", p.dataset.city === c));
  $("cityRegion").textContent = `${CITIES[c].name}, ${CITIES[c].region}`;
  drawStreet();
  if (lastText) run(lastText);
}

function init() {
  const nav = $("cities");
  for (const [k, c] of Object.entries(CITIES)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "city-pill";
    b.dataset.city = k;
    b.innerHTML = `<span class="pill-name"></span><span class="pill-region"></span>`;
    b.querySelector(".pill-name").textContent = c.name;
    b.querySelector(".pill-region").textContent = c.region.split(",")[0];
    b.onclick = () => setCity(k);
    nav.appendChild(b);
  }
  for (const t of CHIPS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = t;
    b.onclick = () => run(t);
    $("chips").appendChild(b);
  }
  $("form").onsubmit = e => { e.preventDefault(); run($("q").value); };
  setCity(city);
}

init();
$("verdict").textContent = "Loading the three cities' rules...";
Promise.all([fetch("data/model.json").then(r => r.json()), fetch("data/items.json").then(r => r.json())]).then(([model, items]) => {
  sorter = new Sorter(model, items);
  document.body.dataset.ready = "1";
  $("verdict").textContent = "Pick a city and type an item.";
  const item = params.get("item");
  if (item) run(item);
  $("q").focus();
});

window.whichBin = { run, setCity, SURE };
