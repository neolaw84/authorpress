(function () {
  var scriptEl =
    document.currentScript || document.querySelector("script[data-mermaid-src]");
  if (!scriptEl) return;

  var mermaidSrc = scriptEl.getAttribute("data-mermaid-src");
  if (!mermaidSrc) return;

  var mermaidLoader = null;

  function currentMermaidTheme() {
    var mode = document.documentElement.getAttribute("data-theme");
    if (mode === "dark") return "dark";
    if (mode === "sepia") return "neutral";
    return "default";
  }

  function isInsideClosedDetails(el) {
    var cur = el ? el.parentElement : null;
    while (cur) {
      if (cur.tagName === "DETAILS" && !cur.open) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isEsmSource(url) {
    var clean = url.split("?")[0].split("#")[0].toLowerCase();
    return clean.endsWith(".mjs");
  }

  function loadMermaid() {
    if (mermaidLoader) return mermaidLoader;
    if (isEsmSource(mermaidSrc)) {
      mermaidLoader = import(mermaidSrc).then(function (m) {
        return m.default || m;
      });
      return mermaidLoader;
    }
    if (window.mermaid) {
      mermaidLoader = Promise.resolve(window.mermaid);
      return mermaidLoader;
    }
    mermaidLoader = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = mermaidSrc;
      s.async = true;
      s.onload = function () {
        resolve(window.mermaid);
      };
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return mermaidLoader;
  }

  function renderNodes(nodes) {
    var targets = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.dataset.mermaidSource && !isInsideClosedDetails(node)) {
        targets.push(node);
      }
    }
    if (targets.length === 0) return;

    loadMermaid()
      .then(function (mermaid) {
        if (!mermaid) return;
        var theme = currentMermaidTheme();
        for (var j = 0; j < targets.length; j++) {
          targets[j].removeAttribute("data-processed");
          targets[j].textContent = targets[j].dataset.mermaidSource;
        }
        mermaid.initialize({ startOnLoad: false, theme: theme });
        return Promise.resolve(mermaid.run({ nodes: targets })).then(function () {
          for (var k = 0; k < targets.length; k++) {
            targets[k].setAttribute("data-mermaid-rendered-theme", theme);
          }
        });
      })
      .catch(function (err) {
        if (window.console && console.error) {
          console.error("AuthorPress Mermaid render error:", err);
        }
      });
  }

  function initMermaid() {
    var allNodes = Array.prototype.slice.call(
      document.querySelectorAll(".ap-mermaid pre.mermaid")
    );
    if (allNodes.length === 0) return;

    allNodes.forEach(function (node) {
      if (!node.dataset.mermaidSource) {
        node.dataset.mermaidSource = node.textContent;
      }
    });

    renderNodes(allNodes);

    var detailsSet = [];
    allNodes.forEach(function (node) {
      var cur = node.parentElement;
      while (cur) {
        if (cur.tagName === "DETAILS" && detailsSet.indexOf(cur) === -1) {
          detailsSet.push(cur);
        }
        cur = cur.parentElement;
      }
    });

    detailsSet.forEach(function (details) {
      details.addEventListener("toggle", function () {
        if (!details.open) return;
        var theme = currentMermaidTheme();
        var inner = details.querySelectorAll(".ap-mermaid pre.mermaid");
        var stale = [];
        for (var i = 0; i < inner.length; i++) {
          if (inner[i].getAttribute("data-mermaid-rendered-theme") !== theme) {
            stale.push(inner[i]);
          }
        }
        if (stale.length > 0) {
          renderNodes(stale);
        }
      });
    });

    document.addEventListener("ap:theme-change", function () {
      var visible = [];
      allNodes.forEach(function (node) {
        node.removeAttribute("data-mermaid-rendered-theme");
        if (!isInsideClosedDetails(node)) {
          visible.push(node);
        }
      });
      if (visible.length > 0) {
        renderNodes(visible);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMermaid);
  } else {
    initMermaid();
  }
})();
