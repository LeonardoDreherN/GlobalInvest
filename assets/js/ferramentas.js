/*
 * Global Invest Brasil — calculadoras e conversores de /ferramentas/.
 * Cada página marca o bloco da ferramenta com data-tool="..."; só esse bloco é ativado.
 * Tudo roda no navegador: nenhum valor digitado sai do computador do visitante.
 */
(() => {
  const { $, $$, fmtNum, fmtIndicator, fmtChange, onIndicators } = window.GIB;

  /* Aceita "1.234,56", "1234,56", "10.000" (milhar, como se escreve no Brasil) e "2.5". */
  function parseNum(raw) {
    let s = String(raw ?? "").trim().replace(/\s|R\$|%/g, "");
    if (!s) return NaN;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    else if ((s.match(/\./g) || []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
    return Number(s);
  }
  // Mostra até `max` casas, sem zeros sobrando: 2,54 / 30 / 0,3937
  function nice(v, max = 4) {
    if (!isFinite(v)) return "—";
    const abs = Math.abs(v);
    const dec = abs !== 0 && abs < 0.01 ? 6 : max;
    return v.toLocaleString("pt-BR", { maximumFractionDigits: dec });
  }
  const money = (v) => "R$ " + fmtNum(v, 2);
  const onInput = (els, fn) => els.forEach((el) => el && el.addEventListener(el.tagName === "SELECT" ? "change" : "input", fn));
  const timeLabel = (ms) => ms ? new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

  /* ---------- Página de indicadores ---------- */
  function indicadores(root) {
    onIndicators((data) => {
      $$("[data-row]", root).forEach((tr) => {
        const item = data.items?.[tr.dataset.row];
        const val = $("[data-val]", tr), chg = $("[data-chg]", tr), when = $("[data-when]", tr);
        if (!item) { val.textContent = "indisponível"; return; }
        val.textContent = fmtIndicator(item, true);
        if (chg) {
          const c = fmtChange(item.change);
          chg.textContent = c.text || "—";
          chg.className = "num " + (c.cls ? "chg-" + c.cls : "");
        }
        if (when) when.textContent = item.date ? item.date.split("-").reverse().join("/") : timeLabel(item.time);
      });
      const up = $("[data-updated]", root);
      if (up && data.updated) up.textContent = "Consulta feita em " + new Date(data.updated).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) + ".";
    });
  }

  /* ---------- Conversor de moedas ---------- */
  function moedas(root) {
    const amount = $("[name=amount]", root), from = $("[name=from]", root), to = $("[name=to]", root);
    const out = $("[data-out]", root), note = $("[data-note]", root);
    let rates = { BRL: 1 }, times = {};
    const names = {};
    $$("option", from).forEach((o) => { names[o.value] = o.textContent; });

    const calc = () => {
      const v = parseNum(amount.value);
      const a = rates[from.value], b = rates[to.value];
      if (!isFinite(v) || !a || !b) { out.textContent = a && b ? "Digite um valor" : "Carregando cotações…"; return; }
      const r = (v * a) / b;
      const dec = to.value === "BTC" ? 8 : r !== 0 && Math.abs(r) < 1 ? 4 : 2;
      out.innerHTML = `${nice(v, 2)} ${from.value} = <em>${fmtNum(r, 2, dec)} ${to.value}</em>`;
      const unit = a / b;
      note.textContent = `1 ${from.value} = ${fmtNum(unit, 2, unit < 1 ? 6 : 4)} ${to.value}` +
        (times[from.value] || times[to.value] ? ` · cotação de ${timeLabel(times[from.value] || times[to.value])}` : "");
    };
    onInput([amount, from, to], calc);
    $("[data-swap]", root)?.addEventListener("click", () => { [from.value, to.value] = [to.value, from.value]; calc(); });
    $$("[data-amount]", root).forEach((b) => b.addEventListener("click", () => { amount.value = b.dataset.amount; calc(); }));

    onIndicators((data) => {
      Object.entries(data.items || {}).forEach(([k, it]) => { if (it.kind === "brl") { rates[k] = it.value; times[k] = it.time; } });
      calc();
      $$("[data-fx]", root.closest("main") || document).forEach((tr) => {
        const it = data.items?.[tr.dataset.fx];
        if (!it) return;
        $("[data-val]", tr).textContent = fmtIndicator(it, true);
        const c = fmtChange(it.change);
        const chg = $("[data-chg]", tr);
        chg.textContent = c.text || "—";
        chg.className = "num " + (c.cls ? "chg-" + c.cls : "");
      });
    });
    calc();
  }

  /* ---------- Polegadas e centímetros ---------- */
  function polegadas(root) {
    const inch = $("[name=inch]", root), cm = $("[name=cm]", root), out = $("[data-out]", root);
    const show = (i, c) => { out.innerHTML = isFinite(i) && isFinite(c) ? `${nice(i, 3)}″ = <em>${nice(c, 2)} cm</em>` : "Digite uma medida"; };
    inch.addEventListener("input", () => { const v = parseNum(inch.value); cm.value = isFinite(v) ? nice(v * 2.54, 4).replace(/\./g, "") : ""; show(v, v * 2.54); });
    cm.addEventListener("input", () => { const v = parseNum(cm.value); inch.value = isFinite(v) ? nice(v / 2.54, 4).replace(/\./g, "") : ""; show(v / 2.54, v); });
    $$("[data-inch]", root).forEach((b) => b.addEventListener("click", () => { inch.value = b.dataset.inch; inch.dispatchEvent(new Event("input")); }));
    inch.dispatchEvent(new Event("input"));

    // Tamanho de tela: diagonal em polegadas → largura e altura em cm.
    const scr = $("[data-screen]");
    if (scr) {
      const diag = $("[name=diag]", scr), ratio = $("[name=ratio]", scr), sOut = $("[data-out]", scr);
      const run = () => {
        const d = parseNum(diag.value);
        const [rw, rh] = ratio.value.split(":").map(Number);
        if (!isFinite(d) || d <= 0) { sOut.innerHTML = "Digite o tamanho da tela"; return; }
        const k = (d * 2.54) / Math.hypot(rw, rh);
        sOut.innerHTML = `Tela de ${nice(d, 1)}″: <em>${nice(rw * k, 1)} × ${nice(rh * k, 1)} cm</em>`;
        $("[data-diag-cm]", scr).textContent = `Diagonal: ${nice(d * 2.54, 1)} cm. Medidas só da área da imagem; a TV com moldura fica de 1 a 3 cm maior em cada lado.`;
      };
      onInput([diag, ratio], run);
      run();
    }
  }

  /* ---------- Conversor de medidas ---------- */
  // Fator de cada unidade para a unidade base da categoria.
  const UNITS = {
    comprimento: { base: "m", units: { mm: ["Milímetro (mm)", 0.001], cm: ["Centímetro (cm)", 0.01], m: ["Metro (m)", 1], km: ["Quilômetro (km)", 1000], in: ["Polegada (in)", 0.0254], ft: ["Pé (ft)", 0.3048], yd: ["Jarda (yd)", 0.9144], mi: ["Milha (mi)", 1609.344], nmi: ["Milha náutica", 1852] } },
    massa: { base: "kg", units: { mg: ["Miligrama (mg)", 1e-6], g: ["Grama (g)", 0.001], kg: ["Quilograma (kg)", 1], t: ["Tonelada (t)", 1000], oz: ["Onça (oz)", 0.028349523125], lb: ["Libra (lb)", 0.45359237], st: ["Stone (st)", 6.35029318], arroba: ["Arroba (@)", 15] } },
    volume: { base: "l", units: { ml: ["Mililitro (ml)", 0.001], l: ["Litro (l)", 1], m3: ["Metro cúbico (m³)", 1000], floz: ["Onça fluida EUA (fl oz)", 0.0295735295625], cup: ["Xícara (240 ml)", 0.24], pt: ["Pint EUA (pt)", 0.473176473], gal: ["Galão EUA (gal)", 3.785411784], galuk: ["Galão imperial", 4.54609], bbl: ["Barril de petróleo", 158.987294928] } },
    area: { base: "m2", units: { cm2: ["Centímetro quadrado (cm²)", 1e-4], m2: ["Metro quadrado (m²)", 1], km2: ["Quilômetro quadrado (km²)", 1e6], ha: ["Hectare (ha)", 10000], alqsp: ["Alqueire paulista", 24200], alqmg: ["Alqueire mineiro", 48400], ft2: ["Pé quadrado (ft²)", 0.09290304], ac: ["Acre (ac)", 4046.8564224] } },
    velocidade: { base: "ms", units: { kmh: ["Quilômetro por hora (km/h)", 1 / 3.6], ms: ["Metro por segundo (m/s)", 1], mph: ["Milha por hora (mph)", 0.44704], kn: ["Nó (kn)", 0.514444444] } },
    temperatura: { base: "c", units: { c: ["Celsius (°C)"], f: ["Fahrenheit (°F)"], k: ["Kelvin (K)"] } },
  };
  const DEFAULTS = { comprimento: ["m", "ft"], massa: ["kg", "lb"], volume: ["l", "gal"], area: ["ha", "alqsp"], velocidade: ["kmh", "mph"], temperatura: ["c", "f"] };
  const toC = { c: (v) => v, f: (v) => (v - 32) * 5 / 9, k: (v) => v - 273.15 };
  const fromC = { c: (v) => v, f: (v) => v * 9 / 5 + 32, k: (v) => v + 273.15 };
  const SYMBOL = { c: "°C", f: "°F", k: "K", m2: "m²", cm2: "cm²", km2: "km²", m3: "m³", ft2: "ft²", ms: "m/s", kmh: "km/h", alqsp: "alq. SP", alqmg: "alq. MG", arroba: "@", galuk: "gal (UK)", floz: "fl oz", cup: "xícara(s)", bbl: "barril(is)" };
  const sym = (u) => SYMBOL[u] || u;

  function medidas(root) {
    const tabs = $$("[data-cat]", root), value = $("[name=value]", root), from = $("[name=from]", root), to = $("[name=to]", root);
    const out = $("[data-out]", root), list = $("[data-all]", root);
    let cat = "comprimento";
    const convert = (v, a, b) => {
      if (cat === "temperatura") return fromC[b](toC[a](v));
      const u = UNITS[cat].units;
      return (v * u[a][1]) / u[b][1];
    };
    const fill = () => {
      const opts = Object.entries(UNITS[cat].units).map(([k, [label]]) => `<option value="${k}">${label}</option>`).join("");
      from.innerHTML = opts; to.innerHTML = opts;
      [from.value, to.value] = DEFAULTS[cat];
    };
    const calc = () => {
      const v = parseNum(value.value);
      if (!isFinite(v)) { out.textContent = "Digite um valor"; list.innerHTML = ""; return; }
      out.innerHTML = `${nice(v)} ${sym(from.value)} = <em>${nice(convert(v, from.value, to.value))} ${sym(to.value)}</em>`;
      list.innerHTML = Object.entries(UNITS[cat].units).filter(([k]) => k !== from.value)
        .map(([k, [label]]) => `<tr><td>${label}</td><td class="num">${nice(convert(v, from.value, k))}</td></tr>`).join("");
    };
    tabs.forEach((t) => t.addEventListener("click", () => {
      cat = t.dataset.cat;
      tabs.forEach((x) => x.setAttribute("aria-pressed", String(x === t)));
      fill(); calc();
    }));
    onInput([value, from, to], calc);
    $("[data-swap]", root)?.addEventListener("click", () => { [from.value, to.value] = [to.value, from.value]; calc(); });
    // Permite link direto para uma categoria: /ferramentas/conversor-de-medidas/#temperatura
    const hashCat = location.hash.slice(1);
    const start = tabs.find((t) => t.dataset.cat === hashCat);
    if (start) start.click(); else { fill(); calc(); }
  }

  /* ---------- Juros compostos ---------- */
  function juros(root) {
    const f = (n) => $(`[name=${n}]`, root);
    const P = f("initial"), PMT = f("monthly"), R = f("rate"), RU = f("rate_unit"), N = f("period"), NU = f("period_unit");
    const res = $("[data-res]", root), table = $("[data-table]", root), selicBtn = $("[data-selic]", root);
    const set = (k, v) => { $(`[data-${k}]`, res).textContent = v; };

    const calc = () => {
      const p = parseNum(P.value) || 0, pmt = parseNum(PMT.value) || 0, r = parseNum(R.value), n0 = parseNum(N.value);
      if (!isFinite(r) || !isFinite(n0) || n0 <= 0 || r < 0) { set("final", "—"); set("invested", "—"); set("interest", "—"); table.innerHTML = ""; return; }
      const months = Math.min(1200, Math.round(NU.value === "anos" ? n0 * 12 : n0));
      const i = RU.value === "ano" ? Math.pow(1 + r / 100, 1 / 12) - 1 : r / 100;
      let bal = p, invested = p, rows = [], interestAcc = 0;
      const step = months > 24 ? 12 : 1;
      for (let m = 1; m <= months; m++) {
        const j = bal * i;
        interestAcc += j;
        bal += j + pmt;
        invested += pmt;
        if (m % step === 0 || m === months) rows.push([m, invested, interestAcc, bal]);
      }
      set("final", money(bal));
      set("invested", money(invested));
      set("interest", money(bal - invested));
      const lbl = step === 12 ? (m) => (m % 12 === 0 ? `Ano ${m / 12}` : `Mês ${m}`) : (m) => `Mês ${m}`;
      table.innerHTML = rows.map(([m, inv, jr, b]) => `<tr><td>${lbl(m)}</td><td class="num">${money(inv)}</td><td class="num">${money(jr)}</td><td class="num"><strong>${money(b)}</strong></td></tr>`).join("");
      $("[data-table-head]", root).textContent = step === 12 ? "Evolução ano a ano" : "Evolução mês a mês";
    };
    onInput([P, PMT, R, RU, N, NU], calc);
    calc();

    if (selicBtn) {
      onIndicators((data) => {
        const s = data.items?.SELIC;
        if (!s) return;
        selicBtn.hidden = false;
        selicBtn.textContent = `Usar a Selic atual (${fmtNum(s.value, 2)}% a.a.)`;
        selicBtn.onclick = () => { R.value = fmtNum(s.value, 2); RU.value = "ano"; calc(); };
      });
    }
  }

  /* ---------- Porcentagem ---------- */
  function porcentagem(root) {
    $$("[data-pct]", root).forEach((form) => {
      const a = $("[name=a]", form), b = $("[name=b]", form), op = $("[name=op]", form), out = $("[data-out]", form);
      const run = () => {
        const x = parseNum(a.value), y = parseNum(b.value);
        if (!isFinite(x) || !isFinite(y)) { out.textContent = "—"; return; }
        let r;
        switch (form.dataset.pct) {
          case "de": r = `${nice(x)}% de ${nice(y)} = <em>${nice((x / 100) * y, 2)}</em>`; break;
          case "quanto": r = y === 0 ? "Não dá para dividir por zero" : `${nice(x)} é <em>${nice((x / y) * 100, 2)}%</em> de ${nice(y)}`; break;
          case "ajuste": {
            const up = op.value === "mais";
            r = `${nice(y)} ${up ? "+" : "−"} ${nice(x)}% = <em>${nice(y * (1 + (up ? x : -x) / 100), 2)}</em>`;
            break;
          }
          case "variacao": {
            if (x === 0) { r = "O valor inicial não pode ser zero"; break; }
            const v = ((y - x) / Math.abs(x)) * 100;
            r = `De ${nice(x)} para ${nice(y)}: <em>${v > 0 ? "+" : ""}${nice(v, 2)}%</em> (${v >= 0 ? "aumento" : "queda"})`;
            break;
          }
        }
        out.innerHTML = r;
      };
      onInput([a, b, op], run);
      run();
    });
  }

  const TOOLS = { indicadores, moedas, polegadas, medidas, juros, porcentagem };
  document.addEventListener("DOMContentLoaded", () => {
    $$("[data-tool]").forEach((el) => TOOLS[el.dataset.tool]?.(el));
  });
})();
