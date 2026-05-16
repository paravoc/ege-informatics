(() => {
  const root = document.documentElement;
  const input = document.querySelector("[data-search-input]");
  const empty = document.querySelector("[data-empty]");
  const status = document.querySelector("[data-search-status]");
  const menuToggle = document.querySelector("[data-menu-toggle]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replaceAll("ё", "е")
      .replace(/\s+/g, " ")
      .trim();
  }

  const searchable = [...document.querySelectorAll("[data-search]")];
  const index = new Map(
    searchable.map((item) => [
      item,
      normalize(`${item.dataset.search || ""} ${item.textContent || ""}`),
    ])
  );
  const leaves = [...document.querySelectorAll(
    ".card[data-search], .term[data-search], .source[data-search], .svg-card[data-search], .table-card[data-search], details.task[data-search]"
  )];
  const panels = [...document.querySelectorAll("section.panel[data-search], details.topic-panel[data-search]")];

  function tokensFromInput() {
    return normalize(input?.value || "").split(" ").filter(Boolean);
  }

  function matches(item, tokens) {
    const text = index.get(item) || "";
    return tokens.every((token) => text.includes(token));
  }

  function ancestorPanels(item) {
    const result = [];
    let current = item.parentElement?.closest("section.panel[data-search], details.topic-panel[data-search]");
    while (current) {
      result.push(current);
      current = current.parentElement?.closest("section.panel[data-search], details.topic-panel[data-search]");
    }
    return result;
  }

  function openDetailsImmediately(details) {
    if (!details || !details.matches("details")) return;
    const body = details.querySelector(":scope > .task-body, :scope > .topic-body");
    details.open = true;
    details.classList.remove("is-closing");
    delete details.dataset.animating;
    if (body) body.style.height = "auto";
    highlightInside(details);
  }

  let searchFrame = 0;
  function scheduleSearch() {
    if (searchFrame) cancelAnimationFrame(searchFrame);
    searchFrame = requestAnimationFrame(() => {
      searchFrame = 0;
      applySearch();
    });
  }

  function applySearch() {
    if (!input) return;
    const tokens = tokensFromInput();

    if (!tokens.length) {
      searchable.forEach((item) => { item.hidden = false; });
      if (empty) empty.hidden = true;
      if (status) status.textContent = "Введите запрос или нажмите быстрый тег.";
      return;
    }

    const shownPanels = new Set();
    const matchedLeaves = [];

    for (const panel of panels) {
      if (matches(panel, tokens)) shownPanels.add(panel);
    }

    for (const leaf of leaves) {
      const ok = matches(leaf, tokens);
      leaf.hidden = !ok;
      if (!ok) continue;
      matchedLeaves.push(leaf);
      for (const panel of ancestorPanels(leaf)) shownPanels.add(panel);
    }

    for (const panel of panels) {
      panel.hidden = !shownPanels.has(panel);
      if (shownPanels.has(panel) && panel.matches("details.topic-panel")) {
        openDetailsImmediately(panel);
      }
    }

    if (matchedLeaves.length <= 16) {
      matchedLeaves.forEach((item) => {
        if (item.matches("details.task")) openDetailsImmediately(item);
      });
    }

    const visibleCount = new Set([...shownPanels, ...matchedLeaves]).size;
    if (empty) empty.hidden = visibleCount !== 0;
    if (status) {
      status.textContent = visibleCount
        ? `Найдено блоков: ${visibleCount}. Совпавшие разделы раскрыты.`
        : "Ничего не найдено. Попробуй короче: ЕГЭ 24, Фано, список, Excel.";
    }
  }

  if (input) {
    input.addEventListener("input", scheduleSearch);
    document.querySelectorAll("[data-search-chip]").forEach((button) => {
      button.addEventListener("click", () => {
        input.value = button.dataset.searchChip || "";
        input.focus();
        scheduleSearch();
      });
    });
    document.querySelector("[data-search-clear]")?.addEventListener("click", () => {
      input.value = "";
      input.focus();
      scheduleSearch();
    });
    applySearch();
  }

  if (menuToggle) {
    menuToggle.addEventListener("click", () => {
      const isOpen = document.body.classList.toggle("menu-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
    });
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      document.body.classList.remove("menu-open");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  }

  function escapeHtml(value) {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  const keywordWords = new Set([
    "from", "import", "for", "while", "if", "elif", "else", "def", "return", "in", "not",
    "and", "or", "with", "as", "break", "continue", "True", "False", "None", "class", "try",
    "except", "finally", "lambda", "yield", "global", "nonlocal", "pass", "is",
    "если", "то", "иначе", "пока", "для", "нач", "кон", "алг"
  ]);
  const builtinWords = new Set([
    "print", "range", "len", "max", "min", "sum", "int", "str", "float", "list", "set", "dict",
    "sorted", "map", "open", "input", "abs", "enumerate", "zip", "any", "all", "round", "format",
    "bin", "oct", "hex", "append", "split", "strip", "replace", "count", "find", "startswith",
    "permutations", "product", "lru_cache", "isqrt", "fnmatch"
  ]);
  const operators = "+-*/%=<>!&|^~";
  const punctuation = "()[]{}.,:;";

  function isWordStart(char) {
    return /[A-Za-z_А-Яа-яЁё]/u.test(char);
  }

  function isWordPart(char) {
    return /[A-Za-z0-9_А-Яа-яЁё]/u.test(char);
  }

  function token(className, value) {
    return `<span class="${className}">${escapeHtml(value)}</span>`;
  }

  function highlightLine(line) {
    let html = "";
    let index = 0;

    while (index < line.length) {
      const char = line[index];

      if (char === "#") {
        html += token("tok-comment", line.slice(index));
        break;
      }

      if (char === '"' || char === "'") {
        const quote = char;
        let end = index + 1;
        while (end < line.length) {
          if (line[end] === "\\") {
            end += 2;
            continue;
          }
          if (line[end] === quote) {
            end += 1;
            break;
          }
          end += 1;
        }
        html += token("tok-string", line.slice(index, end));
        index = end;
        continue;
      }

      if (/\d/.test(char)) {
        let end = index + 1;
        while (end < line.length && /[A-Za-z0-9_.]/.test(line[end])) {
          end += 1;
        }
        html += token("tok-number", line.slice(index, end));
        index = end;
        continue;
      }

      if (isWordStart(char)) {
        let end = index + 1;
        while (end < line.length && isWordPart(line[end])) {
          end += 1;
        }
        const word = line.slice(index, end);
        if (keywordWords.has(word)) {
          html += token("tok-keyword", word);
        } else if (builtinWords.has(word)) {
          html += token("tok-builtin", word);
        } else {
          html += token("tok-name", word);
        }
        index = end;
        continue;
      }

      if (operators.includes(char)) {
        html += token("tok-operator", char);
      } else if (punctuation.includes(char)) {
        html += token("tok-punctuation", char);
      } else {
        html += escapeHtml(char);
      }
      index += 1;
    }

    return html;
  }

  function highlightBlock(block) {
    if (!block || block.dataset.highlighted === "1") return;
    block.dataset.highlighted = "1";
    block.innerHTML = block.textContent.split("\n").map(highlightLine).join("\n");
  }

  function highlightInside(container) {
    container.querySelectorAll?.("[data-highlight]").forEach(highlightBlock);
  }

  function setupLazyHighlight() {
    const blocks = [...document.querySelectorAll("[data-highlight]")];
    if (!("IntersectionObserver" in window)) {
      blocks.slice(0, 18).forEach(highlightBlock);
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        highlightBlock(entry.target);
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "180px 0px" });

    blocks.forEach((block) => observer.observe(block));
  }

  function writeClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }

    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    return Promise.resolve();
  }

  function setupCodeCopy() {
    document.querySelectorAll(".code-panel").forEach((panel) => {
      const code = panel.querySelector("code");
      if (!code) return;

      const button = document.createElement("button");
      button.className = "copy-code";
      button.type = "button";
      button.textContent = "копировать";
      button.addEventListener("click", async () => {
        await writeClipboard(code.textContent);
        button.textContent = "скопировано";
        button.classList.add("copied");
        window.setTimeout(() => {
          button.textContent = "копировать";
          button.classList.remove("copied");
        }, 1200);
      });
      panel.appendChild(button);
    });
  }

  function finishDetails(details, body, isOpen) {
    details.dataset.animating = "0";
    details.classList.remove("is-closing");
    body.style.height = isOpen ? "auto" : "0px";
    if (!isOpen) details.open = false;
    highlightInside(details);
  }

  function setupDetailsAnimation() {
    document.querySelectorAll("details.task, details.topic-panel").forEach((details) => {
      const summary = details.querySelector(":scope > summary");
      const body = details.querySelector(":scope > .task-body, :scope > .topic-body");
      if (!summary || !body) return;

      details.classList.add("details-ready");
      body.style.height = details.open ? "auto" : "0px";

      summary.addEventListener("click", (event) => {
        event.preventDefault();
        if (details.dataset.animating === "1") return;

        if (reduceMotion) {
          details.open = !details.open;
          body.style.height = details.open ? "auto" : "0px";
          if (details.open) highlightInside(details);
          return;
        }

        details.dataset.animating = "1";
        const isClosing = details.open;

        if (isClosing) {
          details.classList.add("is-closing");
          body.style.height = `${body.scrollHeight}px`;
          requestAnimationFrame(() => {
            body.style.height = "0px";
          });

          const closeTimer = window.setTimeout(() => finishDetails(details, body, false), 520);
          body.addEventListener("transitionend", function finishClose(transitionEvent) {
            if (transitionEvent.propertyName !== "height") return;
            window.clearTimeout(closeTimer);
            finishDetails(details, body, false);
            body.removeEventListener("transitionend", finishClose);
          });
          return;
        }

        details.open = true;
        details.classList.remove("is-closing");
        body.style.height = "0px";
        requestAnimationFrame(() => {
          body.style.height = `${body.scrollHeight}px`;
        });

        const openTimer = window.setTimeout(() => finishDetails(details, body, true), 520);
        body.addEventListener("transitionend", function finishOpen(transitionEvent) {
          if (transitionEvent.propertyName !== "height") return;
          window.clearTimeout(openTimer);
          finishDetails(details, body, true);
          body.removeEventListener("transitionend", finishOpen);
        });
      });
    });
  }

  function setupChapterNavigation() {
    document.querySelectorAll(".chapter-nav a[href^='#']").forEach((link) => {
      link.addEventListener("click", () => {
        const target = document.querySelector(link.getAttribute("href"));
        if (!target || !target.matches("details.topic-panel")) return;
        openDetailsImmediately(target);
      });
    });
  }

  setupCodeCopy();
  setupLazyHighlight();
  setupDetailsAnimation();
  setupChapterNavigation();

  if (window.matchMedia("(pointer: fine)").matches) {
    const colors = ["#ff9f1c", "#ff4faf", "#9b5cff", "#35a7ff", "#29f5c8"];
    let pendingPointerEvent = null;
    let pointerFrame = 0;
    let activeSparks = 0;
    const cursorCore = document.createElement("span");
    const cursorRing = document.createElement("span");
    cursorCore.className = "cursor-core";
    cursorRing.className = "cursor-ring";
    document.body.append(cursorRing, cursorCore);

    function moveCursor(event) {
      const x = `${event.clientX}px`;
      const y = `${event.clientY}px`;
      cursorCore.style.transform = `translate(${x}, ${y}) translate(-50%, -50%)`;
      cursorRing.style.transform = `translate(${x}, ${y}) translate(-50%, -50%)`;
      root.style.setProperty("--cursor-x", x);
      root.style.setProperty("--cursor-y", y);
      cursorCore.classList.add("cursor-visible");
      cursorRing.classList.add("cursor-visible");
    }

    function spawnSpark(event) {
      if (reduceMotion || activeSparks > 16) return;
      if (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") return;

      for (let i = 0; i < 4; i += 1) {
        const spark = document.createElement("span");
        activeSparks += 1;
        spark.className = "spark";
        spark.style.left = `${event.clientX}px`;
        spark.style.top = `${event.clientY}px`;
        spark.style.setProperty("--spark-color", colors[(i + Math.floor(Math.random() * colors.length)) % colors.length]);
        spark.style.setProperty("--spark-x", `${Math.random() * 52 - 26}px`);
        spark.style.setProperty("--spark-y", `${Math.random() * 52 - 26}px`);
        document.body.appendChild(spark);
        spark.addEventListener("animationend", () => {
          activeSparks -= 1;
          spark.remove();
        }, { once: true });
      }
    }

    window.addEventListener("pointermove", (event) => {
      pendingPointerEvent = event;
      if (pointerFrame) return;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        if (!pendingPointerEvent) return;
        moveCursor(pendingPointerEvent);
        pendingPointerEvent = null;
      });
    }, { passive: true });

    window.addEventListener("pointerdown", spawnSpark, { passive: true });
    window.addEventListener("pointerleave", () => {
      cursorCore.classList.remove("cursor-visible");
      cursorRing.classList.remove("cursor-visible");
    });
  }
})();
