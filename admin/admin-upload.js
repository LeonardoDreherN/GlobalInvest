/*
 * Envio de fotos no painel.
 *  - <input data-upload>           vira uma caixa "Escolher foto" (galeria no celular, explorador no computador)
 *  - <input data-upload="nopreview"> idem, sem a miniatura (quando a página já tem a sua própria)
 *  - <textarea data-upload-insert> ganha o botão "Inserir foto no texto"
 * A foto é reduzida no próprio aparelho (máx. 2000 px) antes de subir para /admin/upload.php.
 */
(function () {
  "use strict";
  var MAX_SIDE = 2000;
  var KEEP_ORIGINAL_BYTES = 1.5 * 1024 * 1024;

  function csrfOf(el) {
    var form = el.closest("form");
    var input = (form && form.querySelector('input[name="csrf"]')) || document.querySelector('input[name="csrf"]');
    return input ? input.value : "";
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, done: function () { URL.revokeObjectURL(url); } }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Não consegui abrir essa imagem. Use uma foto JPG, PNG ou WebP.")); };
      img.src = url;
    });
  }

  function toBlob(canvas, type, quality) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, type, quality); });
  }

  // Reduz fotos grandes; mantém o original quando já é leve. GIF vai como está (pode ser animado).
  function prepare(file) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) {
      return Promise.reject(new Error("Esse arquivo não é uma foto."));
    }
    if (file.type === "image/gif") return Promise.resolve(file);
    return loadImage(file).then(function (r) {
      var w = r.img.naturalWidth, h = r.img.naturalHeight;
      var light = file.size <= KEEP_ORIGINAL_BYTES && /^image\/(jpeg|png|webp)$/.test(file.type);
      if (light && Math.max(w, h) <= MAX_SIDE) { r.done(); return file; }
      var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      var canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      var ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(r.img, 0, 0, canvas.width, canvas.height);
      return toBlob(canvas, "image/webp", 0.85).then(function (blob) {
        if (blob && blob.type === "image/webp") return blob;
        // Navegador sem WebP: JPEG com fundo branco (JPEG não tem transparência).
        var flat = document.createElement("canvas");
        flat.width = canvas.width; flat.height = canvas.height;
        var fctx = flat.getContext("2d");
        fctx.fillStyle = "#fff"; fctx.fillRect(0, 0, flat.width, flat.height);
        fctx.drawImage(canvas, 0, 0);
        return toBlob(flat, "image/jpeg", 0.86);
      }).then(function (blob) {
        r.done();
        if (!blob) throw new Error("Não consegui preparar a foto. Tente outra imagem.");
        var ext = blob.type === "image/webp" ? ".webp" : ".jpg";
        blob.name = file.name.replace(/\.[^.]+$/, "") + ext;
        return blob;
      });
    });
  }

  function send(blob, csrf, onProgress) {
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      fd.append("csrf", csrf);
      fd.append("file", blob, blob.name || "foto.jpg");
      var xhr = new XMLHttpRequest();
      xhr.open("POST", "/admin/upload.php");
      xhr.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = function () {
        var data = null;
        try { data = JSON.parse(xhr.responseText); } catch (e) { /* resposta não-JSON */ }
        if (xhr.status === 200 && data && data.url) resolve(data.url);
        else reject(new Error((data && data.error) || "Não foi possível enviar a foto (erro " + xhr.status + ")."));
      };
      xhr.onerror = function () { reject(new Error("Sem conexão com o servidor. Verifique a internet e tente de novo.")); };
      xhr.send(fd);
    });
  }

  // Impede salvar o formulário no meio de um envio.
  function lockForm(el, locked) {
    var form = el.closest("form");
    if (!form) return;
    form.dataset.uploading = String(Number(form.dataset.uploading || 0) + (locked ? 1 : -1));
    var busy = Number(form.dataset.uploading) > 0;
    form.querySelectorAll('button:not([type="button"])').forEach(function (b) { b.disabled = busy; });
  }

  function upload(file, el, status) {
    status.className = "upload-status";
    status.textContent = "Preparando a foto…";
    lockForm(el, true);
    return prepare(file)
      .then(function (blob) {
        return send(blob, csrfOf(el), function (p) { status.textContent = "Enviando… " + p + "%"; });
      })
      .then(function (url) { status.textContent = "Foto enviada."; status.classList.add("ok"); return url; })
      .catch(function (err) { status.textContent = err.message; status.classList.add("error"); throw err; })
      .finally(function () { lockForm(el, false); });
  }

  function filePicker(onFile) {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    input.addEventListener("change", function () {
      if (input.files && input.files[0]) onFile(input.files[0]);
      input.value = "";
    });
    return input;
  }

  function button(text, cls) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "button " + (cls || "");
    b.textContent = text;
    return b;
  }

  function setupField(input) {
    var withPreview = input.getAttribute("data-upload") !== "nopreview";
    var box = document.createElement("div");
    box.className = "upload-box";
    var preview = document.createElement("img");
    preview.className = "upload-preview";
    preview.alt = "";
    var side = document.createElement("div");
    side.className = "upload-side";
    var actions = document.createElement("div");
    actions.className = "upload-actions";
    var pick = button("Escolher foto", "orange");
    var remove = button("Remover foto", "light");
    var status = document.createElement("small");
    status.className = "upload-status";
    var hint = document.createElement("small");
    hint.className = "upload-hint";
    hint.textContent = "Abre a galeria do celular ou as pastas do computador. Você também pode arrastar a foto para cá.";
    function handleFile(file) {
      upload(file, input, status).then(function (url) {
        input.value = url;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, function () {});
    }
    var picker = filePicker(handleFile);

    function refresh() {
      var v = input.value.trim();
      var showable = withPreview && /^https?:\/\//i.test(v);
      preview.hidden = !showable;
      if (showable && preview.getAttribute("src") !== v) preview.src = v;
      remove.hidden = !v;
      pick.textContent = v ? "Trocar foto" : "Escolher foto";
    }

    pick.addEventListener("click", function () { picker.click(); });
    remove.addEventListener("click", function () {
      input.value = "";
      status.textContent = "";
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    input.addEventListener("input", refresh);
    input.addEventListener("change", refresh);
    preview.addEventListener("error", function () { preview.hidden = true; });

    ["dragenter", "dragover"].forEach(function (t) {
      box.addEventListener(t, function (e) { e.preventDefault(); box.classList.add("drag"); });
    });
    ["dragleave", "drop"].forEach(function (t) {
      box.addEventListener(t, function () { box.classList.remove("drag"); });
    });
    box.addEventListener("drop", function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });

    actions.append(pick, remove);
    side.append(actions, status, hint);
    if (withPreview) box.append(preview);
    box.append(side, picker);
    input.classList.add("upload-url");
    input.placeholder = "ou cole aqui o endereço de uma foto (https://...)";
    input.insertAdjacentElement("beforebegin", box);
    refresh();
  }

  function setupTextarea(textarea) {
    var bar = document.createElement("div");
    bar.className = "upload-inline";
    var pick = button("Inserir foto no texto", "light");
    var status = document.createElement("small");
    status.className = "upload-status";
    var picker = filePicker(function (file) {
      var pos = textarea.selectionStart != null ? textarea.selectionStart : textarea.value.length;
      upload(file, textarea, status).then(function (url) {
        var alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/[\[\]]/g, "").trim();
        var before = textarea.value.slice(0, pos), after = textarea.value.slice(pos);
        var snippet = (before && !/\n\n$/.test(before) ? (/\n$/.test(before) ? "\n" : "\n\n") : "") + "![" + alt + "](" + url + ")\n\n";
        textarea.value = before + snippet + after;
        var caret = (before + snippet).length;
        textarea.focus();
        textarea.setSelectionRange(caret, caret);
        status.textContent = "Foto inserida no texto, onde o cursor estava.";
      }, function () {});
    });
    pick.addEventListener("click", function () { picker.click(); });
    bar.append(pick, status, picker);
    textarea.insertAdjacentElement("beforebegin", bar);
  }

  document.querySelectorAll("input[data-upload]").forEach(setupField);
  document.querySelectorAll("textarea[data-upload-insert]").forEach(setupTextarea);
})();
