(function () {
  var root = document.documentElement;
  var prefix = root.getAttribute("data-storage-prefix") || "ap_";
  var modesAttr = root.getAttribute("data-available-modes") || "dark,light,sepia";
  var availableModes = modesAttr.split(",").filter(Boolean);

  function getSaved(key, fallback) {
    try {
      return localStorage.getItem(prefix + key) || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function setSaved(key, val) {
    try {
      localStorage.setItem(prefix + key, val);
    } catch (e) {}
  }

  function applyTheme(mode) {
    root.setAttribute("data-theme", mode);
    setSaved("theme", mode);
    var btn = document.getElementById("ap-theme-toggle");
    if (btn) {
      btn.setAttribute("data-current-theme", mode);
    }
    document.dispatchEvent(new CustomEvent("ap:theme-change", { detail: { theme: mode } }));
  }

  var initialTheme = getSaved("theme", root.getAttribute("data-theme") || "dark");
  applyTheme(initialTheme);

  var themeBtn = document.getElementById("ap-theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var cur = root.getAttribute("data-theme") || availableModes[0];
      var idx = availableModes.indexOf(cur);
      var next = availableModes[(idx + 1) % availableModes.length];
      applyTheme(next);
    });
  }

  // Font family & size controls for reader pages
  var savedFont = getSaved("font", "serif");
  root.setAttribute("data-font", savedFont);

  var fontBtn = document.getElementById("ap-font-toggle");
  if (fontBtn) {
    fontBtn.addEventListener("click", function () {
      var cur = root.getAttribute("data-font") || "serif";
      var next = cur === "serif" ? "sans" : "serif";
      root.setAttribute("data-font", next);
      setSaved("font", next);
    });
  }

  var fontSize = parseFloat(getSaved("font_size", "1.08"));
  function applyFontSize(sz) {
    fontSize = Math.min(1.45, Math.max(0.88, sz));
    root.style.setProperty("--ap-reader-font-size", fontSize.toFixed(2) + "rem");
    setSaved("font_size", fontSize.toFixed(2));
  }
  applyFontSize(fontSize);

  var incBtn = document.getElementById("ap-font-inc");
  var decBtn = document.getElementById("ap-font-dec");
  if (incBtn) incBtn.addEventListener("click", function () { applyFontSize(fontSize + 0.08); });
  if (decBtn) decBtn.addEventListener("click", function () { applyFontSize(fontSize - 0.08); });

  // Mobile nav & reader TOC drawer toggles
  var navToggle = document.getElementById("ap-nav-toggle");
  var navLinks = document.getElementById("ap-nav-links");
  var sidebar = document.getElementById("ap-sidebar");
  var readerToc = document.getElementById("ap-reader-toc");
  if (navToggle) {
    navToggle.addEventListener("click", function () {
      if (navLinks) navLinks.classList.toggle("is-open");
      if (sidebar) sidebar.classList.toggle("is-open");
      if (readerToc) readerToc.classList.toggle("is-open");
    });
  }

  // Copy-to-clipboard for code blocks using clean <template class="ap-code-raw">
  document.addEventListener("click", function (ev) {
    var target = ev.target;
    if (!target || !target.classList || !target.classList.contains("ap-codeblock__copy")) return;
    var block = target.closest(".ap-codeblock");
    if (!block) return;
    var tpl = block.querySelector("template.ap-code-raw");
    var rawText = tpl ? (tpl.content ? tpl.content.textContent : tpl.textContent) : "";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(rawText).then(function () {
        target.textContent = "Copied";
        setTimeout(function () { target.textContent = "Copy"; }, 1600);
      });
    }
  });

  // Reading progress bar
  var progressBar = document.getElementById("ap-progress-bar");
  if (progressBar) {
    window.addEventListener("scroll", function () {
      var docEl = document.documentElement;
      var maxScroll = docEl.scrollHeight - window.innerHeight;
      var pct = maxScroll > 0 ? Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100)) : 0;
      progressBar.style.width = pct.toFixed(1) + "%";
    }, { passive: true });
  }

  // Excerpt modal
  var modal = document.getElementById("ap-excerpt-modal");
  var modalTitle = document.getElementById("ap-modal-title");
  var modalBody = document.getElementById("ap-modal-body");
  var modalLink = document.getElementById("ap-modal-link");
  var modalClose = document.getElementById("ap-modal-close");

  document.addEventListener("click", function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest("[data-excerpt-id]") : null;
    if (!btn || !modal) return;
    var id = btn.getAttribute("data-excerpt-id");
    var tpl = document.getElementById("excerpt-data-" + id);
    if (!tpl) return;
    if (modalTitle) modalTitle.textContent = tpl.getAttribute("data-title") || "Excerpt";
    if (modalBody) modalBody.innerHTML = tpl.innerHTML;
    if (modalLink) {
      modalLink.setAttribute("href", tpl.getAttribute("data-url") || "#");
      modalLink.textContent = tpl.getAttribute("data-label") || "Continue Reading";
    }
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
  });

  if (modalClose && modal) {
    modalClose.addEventListener("click", function () {
      modal.classList.remove("is-open");
      modal.setAttribute("aria-hidden", "true");
    });
    modal.addEventListener("click", function (ev) {
      if (ev.target === modal) {
        modal.classList.remove("is-open");
        modal.setAttribute("aria-hidden", "true");
      }
    });
  }

  // Serial chapter local reading bookmark
  var chapterMeta = document.getElementById("ap-serial-chapter-meta");
  if (chapterMeta) {
    var serialId = chapterMeta.getAttribute("data-serial-id");
    var chUrl = chapterMeta.getAttribute("data-chapter-url");
    var chLabel = chapterMeta.getAttribute("data-chapter-label");
    if (serialId && chUrl) {
      setSaved("serial_bookmark_" + serialId, JSON.stringify({ url: chUrl, label: chLabel }));
    }
  }

  document.querySelectorAll("[data-serial-resume]").forEach(function (el) {
    var sid = el.getAttribute("data-serial-resume");
    var raw = getSaved("serial_bookmark_" + sid, "");
    if (!raw) return;
    try {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.url) {
        el.setAttribute("href", parsed.url);
        var labelEl = el.querySelector("[data-resume-title]");
        if (labelEl && parsed.label) labelEl.textContent = parsed.label;
        el.classList.remove("ap-is-hidden");
      }
    } catch (e) {}
  });
})();
