/*
 * Global Invest Brasil — interações do site.
 * Fala com a API própria (/api/*); nenhuma credencial fica no navegador. Única exceção:
 * a cotação pública da AwesomeAPI, usada só se /api/indicadores falhar.
 */
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* armazenamento bloqueado */ } },
  };

  async function postJSON(url, data) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    let body = {};
    try { body = await res.json(); } catch { /* resposta sem JSON */ }
    if (!res.ok || body.error) throw new Error(body.error || "Não foi possível enviar agora. Tente de novo em alguns minutos.");
    return body;
  }

  function setStatus(el, text, kind) {
    if (!el) return;
    el.textContent = text;
    el.className = "form-status" + (kind ? " " + kind : "");
  }

  /* ---------- Cabeçalho: fica sólido ao rolar e some ao descer ---------- */
  function initHeader() {
    const header = $("[data-header]");
    if (!header) return;
    let lastY = window.scrollY;
    const update = () => {
      const y = window.scrollY;
      header.classList.toggle("is-solid", y > 40);
      const goingDown = y > lastY && y > 480 && !document.body.classList.contains("menu-open");
      header.classList.toggle("is-hidden", goingDown);
      lastY = y;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  /* ---------- Menu ---------- */
  function initMenu() {
    const toggle = $("[data-menu-toggle]");
    if (toggle) {
      toggle.addEventListener("click", () => {
        const open = document.body.classList.toggle("menu-open");
        toggle.setAttribute("aria-expanded", String(open));
        $(".sr", toggle).textContent = open ? "Fechar menu" : "Abrir menu";
      });
    }
    $$(".has-sub").forEach((item) => {
      const btn = $(".sub-toggle", item);
      btn.addEventListener("click", () => {
        const open = item.classList.toggle("is-open");
        btn.setAttribute("aria-expanded", String(open));
      });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      document.body.classList.remove("menu-open");
      toggle?.setAttribute("aria-expanded", "false");
      $$(".has-sub.is-open").forEach((i) => i.classList.remove("is-open"));
    });
  }

  /* ---------- Revelação ao rolar (o que já está na tela aparece direto) ---------- */
  function initReveal() {
    const items = $$("[data-reveal], .steps");
    if (!("IntersectionObserver" in window) || reduceMotion) {
      items.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.95) el.classList.add("is-in");
      else io.observe(el);
    });
  }

  /* ---------- Parallax leve nas imagens de fundo ---------- */
  function initParallax() {
    if (reduceMotion) return;
    const layers = $$("[data-parallax]");
    if (!layers.length) return;
    let ticking = false;
    const run = () => {
      layers.forEach((el) => {
        const box = el.parentElement.getBoundingClientRect();
        if (box.bottom < 0 || box.top > window.innerHeight) return;
        const speed = parseFloat(el.dataset.parallax) || 0.15;
        el.style.transform = `translate3d(0, ${(-box.top * speed).toFixed(1)}px, 0)`;
      });
      ticking = false;
    };
    window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(run); } }, { passive: true });
    run();
  }

  /* ---------- Brilho que segue o cursor nos cards ---------- */
  function initSpotlight() {
    $$(".sol-card").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    });
  }

  /* ---------- Newsletter ---------- */
  function initNewsletter() {
    $$("[data-newsletter]").forEach((form) => {
      const status = $("[data-status]", form);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = form.email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setStatus(status, "Digite um e-mail válido, como nome@empresa.com.", "error");
          form.email.focus();
          return;
        }
        const btn = $("button", form);
        btn.disabled = true;
        try {
          await postJSON("/api/newsletter", { email, website: form.website.value, source: location.pathname });
          setStatus(status, "Inscrição feita. O próximo conteúdo chega no seu e-mail.", "ok");
          form.reset();
        } catch (err) {
          setStatus(status, err.message, "error");
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  /* ---------- Formulário de contato ---------- */
  function initContact() {
    const form = $("[data-contact]");
    if (!form) return;
    const status = $("[data-status]", form);
    const params = new URLSearchParams(location.search);
    const preset = params.get("assunto");
    if (preset) {
      // Aceita tanto o nome do tema quanto os códigos usados nas páginas de produto (ex.: mentoria-organizando).
      const aliases = [[/mentoria/i, "Mentoria"], [/palestra/i, "Palestra"], [/ecommerce|e-commerce|loja/i, "E-commerce"], [/site|app|desenvolvimento/i, "Desenvolvimento"], [/log[ií]stica|importa/i, "Logística e importação"], [/livro|e-?book|curso/i, "Livros"]];
      const value = $('input[name="topic"]', form).some((i) => i.value === preset) ? preset : aliases.find(([re]) => re.test(preset))?.[1];
      const chip = $('input[name="topic"]', form).find((i) => i.value === value);
      if (chip) chip.checked = true;
    }

    const rules = {
      name: (v) => v.trim().length >= 2 || "Diga como podemos te chamar.",
      email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) || "Digite um e-mail válido, como nome@empresa.com.",
      message: (v) => v.trim().length >= 10 || "Conte um pouco mais sobre o que você precisa.",
    };
    const check = (name) => {
      const input = form.elements[name];
      const result = rules[name](input.value);
      const field = input.closest(".field");
      field.classList.toggle("has-error", result !== true);
      $(".err", field).textContent = result === true ? "" : result;
      return result === true;
    };
    Object.keys(rules).forEach((name) => form.elements[name].addEventListener("blur", () => check(name)));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const valid = Object.keys(rules).map(check).every(Boolean);
      if (!valid) { setStatus(status, "Revise os campos marcados.", "error"); return; }
      if (!form.consent.checked) { setStatus(status, "Para enviar, aceite a Política de Privacidade.", "error"); return; }
      const topic = form.querySelector('input[name="topic"]:checked')?.value || "Outro assunto";
      const btn = $('button[type="submit"]', form);
      btn.disabled = true;
      setStatus(status, "Enviando…");
      try {
        await postJSON("/api/contacts", {
          name: form.name.value, email: form.email.value, phone: form.phone.value,
          subject: `${topic}${form.company.value ? " · " + form.company.value : ""}`,
          message: form.message.value, consent: true, website: form.website.value, site: "gib",
        });
        form.reset();
        setStatus(status, "Mensagem recebida. Vamos responder no e-mail informado.", "ok");
      } catch (err) {
        setStatus(status, err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------- Copiar e-mail ---------- */
  function initCopy() {
    $$("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const label = $("span", btn);
        try {
          await navigator.clipboard.writeText(btn.dataset.copy);
          label.textContent = "Copiado";
        } catch {
          label.textContent = btn.dataset.copy;
        }
        setTimeout(() => { label.textContent = "Copiar e-mail"; }, 2200);
      });
    });
  }

  /* ---------- Sumário das páginas longas ---------- */
  function initToc() {
    const toc = $("[data-toc]");
    const prose = $("[data-toc-source]");
    if (!toc || !prose) return;
    const heads = $$("h2", prose);
    heads.forEach((h, i) => { h.id = h.id || `secao-${i + 1}`; });
    toc.insertAdjacentHTML("beforeend", heads.map((h) => `<a href="#${h.id}">${h.textContent.replace(/^\d+\.\s*/, "")}</a>`).join(""));

    /* Titulos que ficam dentro do "Ler o artigo completo" so existem com o
       bloco aberto: abre antes de pular para eles. */
    const abrirSecao = (id) => {
      if (!id) return null;
      const alvo = heads.find((h) => h.id === id);
      const bloco = alvo && alvo.closest("details.read-more");
      if (bloco && !bloco.open) bloco.open = true;
      return alvo;
    };
    toc.addEventListener("click", (e) => {
      const a = e.target.closest("a[href^='#']");
      if (a) abrirSecao(decodeURIComponent(a.hash.slice(1)));
    });
    if (location.hash) {
      const alvo = abrirSecao(decodeURIComponent(location.hash.slice(1)));
      if (alvo) requestAnimationFrame(() => alvo.scrollIntoView());
    }
    if (!("IntersectionObserver" in window)) return;
    const links = $$("a", toc);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) => a.classList.toggle("is-active", a.hash === "#" + entry.target.id));
      });
    }, { rootMargin: "-20% 0px -70% 0px" });
    heads.forEach((h) => io.observe(h));
  }

  /* ---------- Showcase de lojas: um case por vez ---------- */
  function initShowcase() {
    $$("[data-showcase]").forEach((raiz) => {
      const itens = $$("[data-sc-item]", raiz);
      const botoes = $$("[data-sc-dot]", raiz);
      if (itens.length < 2 || itens.length !== botoes.length) return;

      const DURACAO = 8000;
      raiz.style.setProperty("--sc-dur", `${DURACAO}ms`);
      let atual = 0;
      let timer = null;
      let pausado = false;

      const mostrar = (i) => {
        atual = (i + itens.length) % itens.length;
        itens.forEach((el, n) => {
          const ativo = n === atual;
          el.hidden = !ativo;
          el.classList.toggle("is-active", ativo);
          el.classList.remove("is-entering");
          $$("a", el).forEach((a) => a.setAttribute("tabindex", ativo ? "0" : "-1"));
          if (ativo) {
            void el.offsetWidth; /* reinicia a animacao de entrada */
            el.classList.add("is-entering");
          }
        });
        botoes.forEach((b, n) => {
          const ativo = n === atual;
          b.classList.remove("is-active");
          b.setAttribute("aria-selected", ativo ? "true" : "false");
          if (ativo) { void b.offsetWidth; b.classList.add("is-active"); }
        });
      };

      const agendar = () => {
        clearTimeout(timer);
        if (reduceMotion || pausado) return;
        timer = setTimeout(() => mostrar(atual + 1), DURACAO);
      };
      const ir = (i) => { mostrar(i); agendar(); };

      botoes.forEach((b, n) => {
        b.setAttribute("role", "tab");
        b.addEventListener("click", () => ir(n));
        b.addEventListener("keydown", (e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); ir(atual + 1); botoes[atual].focus(); }
          if (e.key === "ArrowLeft") { e.preventDefault(); ir(atual - 1); botoes[atual].focus(); }
        });
      });

      const pausar = (estado) => { pausado = estado; if (estado) clearTimeout(timer); else agendar(); };
      raiz.addEventListener("mouseenter", () => pausar(true));
      raiz.addEventListener("mouseleave", () => pausar(false));
      raiz.addEventListener("focusin", () => pausar(true));
      raiz.addEventListener("focusout", () => pausar(false));
      document.addEventListener("visibilitychange", () => pausar(document.hidden));

      mostrar(0);
      /* So comeca a girar quando a secao aparece na tela. */
      if ("IntersectionObserver" in window) {
        new IntersectionObserver((entries) => {
          entries.forEach((e) => pausar(!e.isIntersecting));
        }, { threshold: 0.25 }).observe(raiz);
      } else {
        agendar();
      }
    });
  }

  /* ---------- Cookies (LGPD) e Meta Pixel ---------- */
  function initMetaPixel() {
    if (window.fbq) return;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq("init", "1055068993986637");
    window.fbq("track", "PageView");
  }

  function initCookies() {
    const KEY = "globalinvest:cookie-consent";
    const saved = store.get(KEY);
    if (saved === "accepted_all") initMetaPixel();
    if (saved) return;
    const box = document.createElement("div");
    box.className = "cookie";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Preferências de cookies");
    box.innerHTML = `<p>Usamos cookies essenciais para o site funcionar e, com a sua permissão, cookies de medição e publicidade. Detalhes na <a href="/privacidade.html">Política de privacidade</a>.</p>
      <div class="btn-row"><button class="btn" type="button" data-choice="accepted_all">Aceitar todos</button><button class="btn btn-line" type="button" data-choice="rejected_optional">Só os essenciais</button></div>`;
    document.body.appendChild(box);
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add("is-visible")));
    box.addEventListener("click", (e) => {
      const choice = e.target.closest("[data-choice]")?.dataset.choice;
      if (!choice) return;
      store.set(KEY, choice);
      document.cookie = `globalinvest_cookie_consent=${choice}; path=/; max-age=31536000; SameSite=Lax`;
      if (choice === "accepted_all") initMetaPixel();
      fetch("/api/cookie-consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferences: choice }) }).catch(() => {});
      box.classList.remove("is-visible");
      setTimeout(() => box.remove(), 500);
    });
  }

  /* ---------- Indicadores do mercado (faixa do topo e páginas de ferramentas) ----------
   * Fonte: /api/indicadores (PHP no Render, com cache). Se a API estiver fora do ar,
   * as moedas vêm direto da AwesomeAPI. O último resultado fica no navegador para a
   * faixa aparecer preenchida já no carregamento seguinte. */
  const IND_KEY = "gib:indicadores:v1";
  const IND_TTL = 5 * 60 * 1000;
  const ind = { data: null };

  const fmtNum = (v, min, max = min) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max });
  function fmtIndicator(item, precise = false) {
    if (!item || item.value == null) return "—";
    const v = Number(item.value);
    if (item.kind === "pct") return fmtNum(v, 2) + "%";
    if (item.kind === "pts") return fmtNum(v, v >= 1000 ? 0 : 2);
    // Reais: moedas fracas (iene, peso) pedem mais casas; bitcoin dispensa centavos.
    const dec = v >= 1000 ? 0 : v < 0.1 ? 4 : precise ? 4 : 2;
    return "R$ " + fmtNum(v, dec);
  }
  function fmtChange(c) {
    if (c == null || !isFinite(c)) return { text: "", cls: "" };
    const n = Number(c);
    return { text: (n > 0 ? "+" : "") + fmtNum(n, 2) + "%", cls: n > 0.004 ? "up" : n < -0.004 ? "down" : "" };
  }

  async function fetchIndicatorsFallback() {
    const pairs = ["USD", "EUR", "GBP", "ARS", "CNY", "JPY", "CHF", "CAD", "AUD", "BTC"];
    const res = await fetch("https://economia.awesomeapi.com.br/json/last/" + pairs.map((p) => p + "-BRL").join(","));
    if (!res.ok) throw new Error("indisponível");
    const raw = await res.json();
    const items = {};
    pairs.forEach((p) => {
      const q = raw[p + "BRL"];
      if (q) items[p] = { value: parseFloat(q.bid), change: parseFloat(q.pctChange), kind: "brl", time: Number(q.timestamp) * 1000 };
    });
    return { updated: new Date().toISOString(), items };
  }

  async function loadIndicators() {
    let data;
    try {
      const res = await fetch("/api/indicadores", { headers: { Accept: "application/json" } });
      data = await res.json();
      if (!res.ok || !data.items || !Object.keys(data.items).length) throw new Error("sem dados");
      // Resposta parcial (fonte de câmbio fora do ar no servidor): completa as moedas daqui.
      if (!data.items.USD || !data.items.EUR) {
        const fx = await fetchIndicatorsFallback().catch(() => null);
        if (fx) data.items = { ...fx.items, ...data.items };
      }
    } catch {
      data = await fetchIndicatorsFallback();
    }
    store.set(IND_KEY, JSON.stringify({ t: Date.now(), data }));
    return data;
  }

  function publishIndicators(data) {
    ind.data = data;
    document.dispatchEvent(new CustomEvent("gib:indicadores", { detail: data }));
  }

  function initTicker() {
    const ticker = $("[data-ticker]");
    const move = ticker && $(".ticker-move", ticker);

    const fitMarquee = () => {
      if (!ticker) return;
      const track = $(".ticker-track", move);
      const clone = $(".ticker-track[aria-hidden]", move);
      const overflow = !reduceMotion && track.scrollWidth > ticker.clientWidth;
      if (overflow && !clone) {
        const copy = track.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        $$("a", copy).forEach((a) => a.setAttribute("tabindex", "-1"));
        move.appendChild(copy);
      } else if (!overflow && clone) clone.remove();
      ticker.classList.toggle("is-marquee", overflow);
      ticker.style.setProperty("--tick-dur", Math.max(20, track.scrollWidth / 45) + "s");
    };

    const render = (data) => {
      if (ticker) {
        $$("[data-ind]", ticker).forEach((a) => {
          const item = data.items?.[a.dataset.ind];
          a.parentElement.hidden = !item;
          if (!item) return;
          $(".t-val", a).textContent = fmtIndicator(item);
          const chg = fmtChange(item.change);
          const el = $(".t-chg", a);
          el.textContent = chg.text;
          el.className = "t-chg " + chg.cls;
        });
        fitMarquee();
      }
      publishIndicators(data);
    };

    let cached = null;
    try { cached = JSON.parse(store.get(IND_KEY) || "null"); } catch { /* cache inválido */ }
    if (cached?.data) render(cached.data);

    const refresh = () => loadIndicators().then(render).catch(() => { if (ticker && !cached) ticker.hidden = true; });
    if (!cached || Date.now() - cached.t > IND_TTL) refresh();
    else if (!ind.data) refresh();
    setInterval(() => { if (document.visibilityState === "visible") refresh(); }, IND_TTL);

    let rt;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(fitMarquee, 200); });
  }

  /* ---------- Menu "Indicadores e ferramentas" ---------- */
  function initTools() {
    const box = $("[data-tools]");
    if (!box) return;
    const btn = $(".tools-toggle", box);
    const set = (open) => {
      box.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", (e) => { e.stopPropagation(); set(!box.classList.contains("is-open")); });
    document.addEventListener("click", (e) => { if (!box.contains(e.target)) set(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && box.classList.contains("is-open")) { set(false); btn.focus(); }
    });
    box.addEventListener("focusout", (e) => { if (!box.contains(e.relatedTarget)) set(false); });
  }

  /* Utilitários compartilhados com os scripts de página */
  window.GIB = {
    $, $$, postJSON, setStatus, store, reduceMotion, fmtNum, fmtIndicator, fmtChange,
    // Chama fn com os indicadores assim que existirem e a cada atualização.
    onIndicators(fn) {
      if (ind.data) fn(ind.data);
      document.addEventListener("gib:indicadores", (e) => fn(e.detail));
    },
  };

  document.addEventListener("DOMContentLoaded", () => {
    initHeader();
    initMenu();
    initTools();
    initTicker();
    initReveal();
    initParallax();
    initSpotlight();
    initNewsletter();
    initContact();
    initCopy();
    initToc();
    initShowcase();
    initCookies();
  });
})();
