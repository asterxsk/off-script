const mdEditor = (() => {
  const ZWS = "\u200B";

  const escHtml = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const stripZws = (s) => String(s ?? "").replace(/\u200B/g, "");

  // ---------- Inline Markdown Parser (XSS-safe) ----------

  function findClosingTag(src, start, openRe, closeRe) {
    let depth = 1;
    let i = start;
    while (i < src.length) {
      if (src[i] === "`") {
        let ticks = 0;
        while (src[i + ticks] === "`") ticks++;
        const closeTick = src.indexOf("`".repeat(ticks), i + ticks);
        if (closeTick !== -1) {
          i = closeTick + ticks;
          continue;
        }
      }
      const rest = src.slice(i);
      const closeM = rest.match(closeRe);
      if (closeM) {
        depth--;
        if (depth === 0) return { index: i, end: i + closeM[0].length };
        i += closeM[0].length;
        continue;
      }
      if (openRe) {
        const openM = rest.match(openRe);
        if (openM) {
          depth++;
          i += openM[0].length;
          continue;
        }
      }
      i++;
    }
    return null;
  }

  function findClosingDelim(src, start, delim) {
    const len = delim.length;
    let i = start;
    let singleStarOpen = false;
    while (i < src.length) {
      if (src[i] === "\\" && i + 1 < src.length) {
        i += 2;
        continue;
      }
      if (src[i] === "`") {
        let ticks = 0;
        while (src[i + ticks] === "`") ticks++;
        let end = i + ticks;
        while (end < src.length) {
          const idx = src.indexOf("`".repeat(ticks), end);
          if (idx === -1) break;
          if (src[idx - 1] !== "`" && src[idx + ticks] !== "`") {
            end = idx + ticks;
            break;
          }
          end = idx + 1;
        }
        i = end;
        continue;
      }
      if (delim === "**") {
        if (src.startsWith("***", i)) {
          if (singleStarOpen && i > start && !/\s/.test(src[i - 1])) {
            return i + 1;
          }
          if (!singleStarOpen && i > start && !/\s/.test(src[i - 1])) {
            return i;
          }
          if (!singleStarOpen && i + 1 < src.length && !/\s/.test(src[i + 1])) {
            singleStarOpen = true;
            i += 3;
            continue;
          }
        }
        if (src.startsWith("**", i)) {
          if (i > start && !/\s/.test(src[i - 1])) {
            return i;
          }
        } else if (src[i] === "*") {
          if (!singleStarOpen && i + 1 < src.length && !/\s/.test(src[i + 1])) {
            singleStarOpen = true;
          } else if (singleStarOpen && i > start && !/\s/.test(src[i - 1])) {
            singleStarOpen = false;
          }
        }
      } else if (delim === "~~") {
        if (src.startsWith("~~", i) && i > start && !/\s/.test(src[i - 1])) {
          return i;
        }
      } else if (delim === "*") {
        if (src.startsWith("**", i)) {
          // Skip past double-star or check if it closes an outer bold
          if (i > start && !/\s/.test(src[i - 1]) && src[i + 2] !== "*") {
            i += 2;
            continue;
          }
        }
        if (src[i] === "*" && i > start && !/\s/.test(src[i - 1])) {
          return i;
        }
      }
      i++;
    }
    return -1;
  }

  function parseInline(src) {
    if (!src) return "";
    let out = "";
    let i = 0;
    while (i < src.length) {
      // Backslash escape for ASCII markdown punctuation
      if (
        src[i] === "\\" &&
        i + 1 < src.length &&
        /[\\`*_{}[\]()#+\-.!~|<>]/.test(src[i + 1])
      ) {
        out += escHtml(src[i + 1]);
        i += 2;
        continue;
      }

      // Inline code
      if (src[i] === "`") {
        let ticks = 0;
        while (src[i + ticks] === "`") ticks++;
        let search = i + ticks;
        let closeIdx = -1;
        while (search < src.length) {
          const idx = src.indexOf("`".repeat(ticks), search);
          if (idx === -1) break;
          if (src[idx - 1] !== "`" && src[idx + ticks] !== "`") {
            closeIdx = idx;
            break;
          }
          search = idx + 1;
        }
        if (closeIdx !== -1) {
          let code = src.slice(i + ticks, closeIdx);
          if (
            ticks > 1 &&
            code.length >= 2 &&
            code.startsWith(" ") &&
            code.endsWith(" ") &&
            /[^ ]/.test(code)
          ) {
            code = code.slice(1, -1);
          }
          out += "<code>" + escHtml(code) + "</code>";
          i = closeIdx + ticks;
          continue;
        }
      }

      // Allowed safe inline HTML tags (<br>, <u>, <small>, <span data-size="...">)
      if (src[i] === "<") {
        const rest = src.slice(i);
        const brM = rest.match(/^<br\s*\/?>/i);
        if (brM) {
          out += "<br>";
          i += brM[0].length;
          continue;
        }
        const uM = rest.match(/^<u>/i);
        if (uM) {
          const close = findClosingTag(
            src,
            i + uM[0].length,
            /^<u>/i,
            /^<\/u>/i,
          );
          if (close) {
            out +=
              "<u>" +
              parseInline(src.slice(i + uM[0].length, close.index)) +
              "</u>";
            i = close.end;
            continue;
          }
        }
        const smM = rest.match(
          /^<small(?:\s+(?:class=["']md-sz-sm["']\s+)?data-size=["']sm["'](?:\s+class=["']md-sz-sm["'])?|\s+class=["']md-sz-sm["'])?\s*>/i,
        );
        if (smM) {
          const close = findClosingTag(
            src,
            i + smM[0].length,
            /^<small(?:\s[^>]*)?>/i,
            /^<\/small>/i,
          );
          if (close) {
            out +=
              '<span class="md-sz-sm" data-size="sm">' +
              parseInline(src.slice(i + smM[0].length, close.index)) +
              "</span>";
            i = close.end;
            continue;
          }
        }
        const spM = rest.match(
          /^<span\s+(?:class=["']md-sz-(?:sm|lg|xl)["']\s+)?data-size=["'](sm|lg|xl)["'](?:\s+class=["']md-sz-(?:sm|lg|xl)["'])?\s*>/i,
        );
        if (spM) {
          const sz = spM[1].toLowerCase();
          const close = findClosingTag(
            src,
            i + spM[0].length,
            /^<span\b[^>]*>/i,
            /^<\/span>/i,
          );
          if (close) {
            out +=
              '<span class="md-sz-' +
              sz +
              '" data-size="' +
              sz +
              '">' +
              parseInline(src.slice(i + spM[0].length, close.index)) +
              "</span>";
            i = close.end;
            continue;
          }
        }
      }

      // Bold (**...**)
      if (src.startsWith("**", i)) {
        if (i + 2 < src.length && !/\s/.test(src[i + 2])) {
          const closeIdx = findClosingDelim(src, i + 2, "**");
          if (closeIdx > i + 2) {
            out +=
              "<strong>" + parseInline(src.slice(i + 2, closeIdx)) + "</strong>";
            i = closeIdx + 2;
            continue;
          }
        }
      }

      // Strikethrough (~~...~~)
      if (src.startsWith("~~", i)) {
        if (i + 2 < src.length && !/\s/.test(src[i + 2])) {
          const closeIdx = findClosingDelim(src, i + 2, "~~");
          if (closeIdx > i + 2) {
            out += "<s>" + parseInline(src.slice(i + 2, closeIdx)) + "</s>";
            i = closeIdx + 2;
            continue;
          }
        }
      }

      // Italic (*...*)
      if (src[i] === "*" && !src.startsWith("**", i)) {
        if (i + 1 < src.length && !/\s/.test(src[i + 1])) {
          const closeIdx = findClosingDelim(src, i + 1, "*");
          if (closeIdx > i + 1) {
            out += "<em>" + parseInline(src.slice(i + 1, closeIdx)) + "</em>";
            i = closeIdx + 1;
            continue;
          }
        }
      }

      out += escHtml(src[i]);
      i++;
    }
    return out;
  }

  // ---------- Table Pipe Helpers ----------

  function splitPipeRow(line) {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|") && !(s.length >= 2 && s[s.length - 2] === "\\")) {
      s = s.slice(0, -1);
    }
    const cells = [];
    let cur = "";
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "\\" && i + 1 < s.length && s[i + 1] === "|") {
        cur += "|";
        i++;
      } else if (s[i] === "|") {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += s[i];
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableSeparator(line) {
    if (!line || !line.includes("|")) return false;
    const cells = splitPipeRow(line);
    if (!cells.length) return false;
    return cells.every((c) => /^:?-{1,}:?$/.test(c));
  }

  function buildTableHtml(headerCells, bodyRows) {
    const cols = Math.max(1, headerCells.length);
    const cellHtml = (tag, text) => {
      const inner = text ? parseInline(text) : "<br>";
      return (
        "<" +
        tag +
        ' class="md-cell" contenteditable="true">' +
        (inner || "<br>") +
        "</" +
        tag +
        ">"
      );
    };
    const ths = Array.from({ length: cols }, (_, c) =>
      cellHtml("th", headerCells[c] || ""),
    ).join("");
    const trs = bodyRows
      .map(
        (r) =>
          "<tr>" +
          Array.from({ length: cols }, (_, c) => cellHtml("td", r[c] || "")).join(
            "",
          ) +
          "</tr>",
      )
      .join("");
    return (
      '<div class="md-table-wrap" contenteditable="false">' +
      '<div class="md-table-scroll">' +
      '<table class="md-table">' +
      "<thead><tr>" +
      ths +
      "</tr></thead>" +
      "<tbody>" +
      trs +
      "</tbody>" +
      "</table>" +
      "</div>" +
      '<button type="button" class="tbl-add tbl-add-top" contenteditable="false" tabindex="-1" aria-label="Add row above">+</button>' +
      '<button type="button" class="tbl-add tbl-add-bottom" contenteditable="false" tabindex="-1" aria-label="Add row below">+</button>' +
      '<button type="button" class="tbl-add tbl-add-left" contenteditable="false" tabindex="-1" aria-label="Add column left">+</button>' +
      '<button type="button" class="tbl-add tbl-add-right" contenteditable="false" tabindex="-1" aria-label="Add column right">+</button>' +
      '<button type="button" class="tbl-more" contenteditable="false" tabindex="-1" aria-label="Table options">⋯</button>' +
      "</div>"
    );
  }

  // ---------- Block Markdown -> HTML ----------

  function mdToHtml(md) {
    const src = String(md ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\u200B/g, "");
    if (!src) return "<p><br></p>";

    const lines = src.split("\n");
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      const fenceM = line.match(/^(`{3,})(.*)$/);
      if (fenceM) {
        const fence = fenceM[1];
        const codeLines = [];
        i++;
        while (i < lines.length) {
          const closeRe = new RegExp("^`{" + fence.length + ",}\\s*$");
          if (closeRe.test(lines[i])) {
            i++;
            break;
          }
          codeLines.push(lines[i]);
          i++;
        }
        const codeText = codeLines.join("\n");
        out.push(
          "<pre><code>" +
            (codeText ? escHtml(codeText) : "<br>") +
            "</code></pre>",
        );
        continue;
      }

      // Horizontal rule
      if (/^\s*(?:-{3,}|_{3,}|\*{3,})\s*$/.test(line)) {
        out.push("<hr>");
        i++;
        continue;
      }

      // Headings (#, ##, ###)
      const headM = line.match(/^(#{1,3})(?:\s+(.*)|$)/);
      if (headM) {
        const lvl = headM[1].length;
        const inner = parseInline(headM[2] || "");
        out.push("<h" + lvl + ">" + (inner || "<br>") + "</h" + lvl + ">");
        i++;
        continue;
      }

      // GFM Pipe Table
      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        const headerCells = splitPipeRow(line);
        const bodyRows = [];
        i += 2;
        while (
          i < lines.length &&
          lines[i].includes("|") &&
          lines[i].trim() !== "" &&
          !/^```/.test(lines[i]) &&
          !/^\s*#{1,3}(?:\s|$)/.test(lines[i]) &&
          !/^\s*>/.test(lines[i])
        ) {
          bodyRows.push(splitPipeRow(lines[i]));
          i++;
        }
        out.push(buildTableHtml(headerCells, bodyRows));
        continue;
      }

      // Blockquote (supports multiline > ...)
      if (/^>\s?(.*)$/.test(line)) {
        const qLines = [];
        while (i < lines.length) {
          const qM = lines[i].match(/^>\s?(.*)$/);
          if (!qM) break;
          qLines.push(parseInline(qM[1]));
          i++;
        }
        const joined = qLines.join("<br>");
        out.push("<blockquote>" + (joined || "<br>") + "</blockquote>");
        continue;
      }

      // Checklist / Todo list
      if (/^\s*[-*]\s+\[([ xX])\](?:\s+(.*)|$)/.test(line)) {
        const items = [];
        while (i < lines.length) {
          const tM = lines[i].match(/^\s*[-*]\s+\[([ xX])\](?:\s+(.*)|$)/);
          if (!tM) break;
          const checked = tM[1].toLowerCase() === "x";
          const rawText = tM[2] || "";
          const label = stripMarkdown(rawText) || "Task";
          const inner = parseInline(rawText);
          items.push(
            '<li class="md-task" data-checked="' +
              (checked ? "true" : "false") +
              '"><input type="checkbox" class="md-cb" contenteditable="false"' +
              (checked ? " checked" : "") +
              ' aria-label="' +
              escHtml(label) +
              '"><span class="md-task-text">' +
              (inner || "<br>") +
              "</span></li>",
          );
          i++;
        }
        out.push('<ul class="md-todo">' + items.join("") + "</ul>");
        continue;
      }

      // Bullet list
      if (/^\s*[-*]\s+(.*)$/.test(line)) {
        const items = [];
        while (i < lines.length) {
          if (/^\s*[-*]\s+\[([ xX])\](?:\s|$)/.test(lines[i])) break;
          const uM = lines[i].match(/^\s*[-*]\s+(.*)$/);
          if (!uM) break;
          const inner = parseInline(uM[1]);
          items.push("<li>" + (inner || "<br>") + "</li>");
          i++;
        }
        out.push("<ul>" + items.join("") + "</ul>");
        continue;
      }

      // Numbered list
      if (/^\s*\d+\.\s+(.*)$/.test(line)) {
        const items = [];
        while (i < lines.length) {
          const oM = lines[i].match(/^\s*\d+\.\s+(.*)$/);
          if (!oM) break;
          const inner = parseInline(oM[1]);
          items.push("<li>" + (inner || "<br>") + "</li>");
          i++;
        }
        out.push("<ol>" + items.join("") + "</ol>");
        continue;
      }

      // Empty line
      if (line === "") {
        out.push("<p><br></p>");
        i++;
        continue;
      }

      // Paragraph
      const inner = parseInline(line);
      out.push("<p>" + (inner || "<br>") + "</p>");
      i++;
    }

    return out.length ? out.join("") : "<p><br></p>";
  }

  // ---------- HTML -> Markdown Serializer ----------

  function wrapDelim(inner, delim) {
    const clean = stripZws(inner);
    if (!clean) return "";
    const m = clean.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m || !m[2]) return clean;
    return m[1] + delim + m[2] + delim + m[3];
  }

  function wrapTag(inner, open, close) {
    const clean = stripZws(inner);
    if (!clean) return "";
    const m = clean.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m || !m[2]) return clean;
    return m[1] + open + m[2] + close + m[3];
  }

  function serializeInlineChildren(el, inTableCell) {
    const nodes = el.childNodes || [];
    let end = nodes.length;
    // Strip at most one trailing sentinel <br> inside block elements
    if (
      end > 0 &&
      nodes[end - 1].nodeType === 1 &&
      nodes[end - 1].tagName.toLowerCase() === "br"
    ) {
      end--;
    }
    let out = "";
    for (let i = 0; i < end; i++) {
      out += serializeInlineNode(nodes[i], inTableCell);
    }
    return stripZws(out);
  }

  function serializeInlineNode(node, inTableCell) {
    if (!node) return "";
    if (node.nodeType === 3) {
      let t = stripZws(node.nodeValue || "").replace(/\u00A0/g, " ");
      if (inTableCell) {
        t = t.replace(/\r?\n/g, "<br>").replace(/\|/g, "\\|");
      }
      return t;
    }
    if (node.nodeType !== 1) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return inTableCell ? "<br>" : "\n";
    if (tag === "input") return "";
    if (tag === "strong" || tag === "b") {
      return wrapDelim(serializeInlineChildren(node, inTableCell), "**");
    }
    if (tag === "em" || tag === "i") {
      return wrapDelim(serializeInlineChildren(node, inTableCell), "*");
    }
    if (tag === "s" || tag === "del" || tag === "strike") {
      return wrapDelim(serializeInlineChildren(node, inTableCell), "~~");
    }
    if (tag === "u") {
      return wrapTag(serializeInlineChildren(node, inTableCell), "<u>", "</u>");
    }
    if (tag === "code") {
      let raw = stripZws(node.textContent || "");
      if (!raw) return "";
      if (inTableCell) raw = raw.replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
      if (!raw.includes("`")) return "`" + raw + "`";
      let ticks = "``";
      while (raw.includes(ticks)) ticks += "`";
      const pad = raw.startsWith("`") || raw.endsWith("`") ? " " : "";
      return ticks + pad + raw + pad + ticks;
    }
    const sz = getElementSize(node);
    if (sz === "sm") {
      return wrapTag(
        serializeInlineChildren(node, inTableCell),
        "<small>",
        "</small>",
      );
    }
    if (sz === "lg" || sz === "xl") {
      return wrapTag(
        serializeInlineChildren(node, inTableCell),
        '<span data-size="' + sz + '">',
        "</span>",
      );
    }
    return serializeInlineChildren(node, inTableCell);
  }

  function getElementSize(node) {
    if (!node || node.nodeType !== 1) return "";
    const tag = node.tagName.toLowerCase();
    const ds = node.getAttribute ? node.getAttribute("data-size") : "";
    if (ds === "sm" || ds === "lg" || ds === "xl") return ds;
    if (tag === "small") return "sm";
    if (node.classList) {
      if (node.classList.contains("md-sz-sm")) return "sm";
      if (node.classList.contains("md-sz-lg")) return "lg";
      if (node.classList.contains("md-sz-xl")) return "xl";
    }
    return "";
  }

  function serializePreText(preEl) {
    const target = preEl.querySelector("code") || preEl;
    let out = "";
    const walk = (n) => {
      for (const c of n.childNodes || []) {
        if (c.nodeType === 3) {
          out += stripZws(c.nodeValue || "");
        } else if (c.nodeType === 1) {
          const t = c.tagName.toLowerCase();
          if (t === "br") out += "\n";
          else walk(c);
        }
      }
    };
    walk(target);
    if (out.endsWith("\n") && target.lastChild?.nodeName === "BR") {
      out = out.slice(0, -1);
    }
    return out;
  }

  function serializeTableNode(wrapOrTable) {
    const table =
      wrapOrTable.tagName.toLowerCase() === "table"
        ? wrapOrTable
        : wrapOrTable.querySelector("table");
    if (!table) return "";
    const headRow = table.querySelector("thead tr") || table.querySelector("tr");
    if (!headRow) return "";
    const headCells = [...headRow.querySelectorAll("th, td")];
    if (!headCells.length) return "";
    const cols = headCells.length;
    const fmtRow = (cells) =>
      "| " +
      Array.from({ length: cols }, (_, c) =>
        cells[c] ? serializeInlineChildren(cells[c], true) : "",
      ).join(" | ") +
      " |";
    const lines = [
      fmtRow(headCells),
      "| " + Array(cols).fill("---").join(" | ") + " |",
    ];
    const bodyRows = table.querySelector("thead")
      ? [...table.querySelectorAll("tbody tr")]
      : [...table.querySelectorAll("tr")].slice(1);
    for (const tr of bodyRows) {
      lines.push(fmtRow([...tr.querySelectorAll("td, th")]));
    }
    return lines.join("\n");
  }

  const BLOCK_TAGS = new Set([
    "p",
    "div",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "blockquote",
    "pre",
    "hr",
    "table",
  ]);

  function hasBlockChildren(el) {
    for (const c of el.childNodes || []) {
      if (c.nodeType === 1 && BLOCK_TAGS.has(c.tagName.toLowerCase())) {
        return true;
      }
    }
    return false;
  }

  function htmlToMd(root) {
    if (root == null) return "";
    if (typeof root === "string") {
      if (typeof document === "undefined") return root;
      const tmp = document.createElement("div");
      tmp.innerHTML = root;
      root = tmp;
    }

    const blocks = [];
    const blockKinds = [];
    let inlineBuf = "";

    const flushInline = () => {
      if (inlineBuf !== "") {
        blocks.push(stripZws(inlineBuf));
        blockKinds.push("inline");
        inlineBuf = "";
      }
    };

    const visitNodes = (parent) => {
      const children = [...(parent.childNodes || [])];
      for (let idx = 0; idx < children.length; idx++) {
        const node = children[idx];
        if (node.nodeType === 3) {
          inlineBuf += stripZws(node.nodeValue || "");
          continue;
        }
        if (node.nodeType !== 1) continue;
        const tag = node.tagName.toLowerCase();

        if (
          tag === "div" &&
          node.classList &&
          node.classList.contains("md-table-wrap")
        ) {
          flushInline();
          const tMd = serializeTableNode(node);
          if (tMd) {
            blocks.push(tMd);
            blockKinds.push("table");
          }
          continue;
        }

        if (tag === "table") {
          flushInline();
          const tMd = serializeTableNode(node);
          if (tMd) {
            blocks.push(tMd);
            blockKinds.push("table");
          }
          continue;
        }

        if (!BLOCK_TAGS.has(tag)) {
          if (
            tag === "br" &&
            parent === root &&
            idx === children.length - 1 &&
            inlineBuf === "" &&
            blocks.length === 0
          ) {
            continue;
          }
          inlineBuf += serializeInlineNode(node, false);
          continue;
        }

        flushInline();

        if (tag === "hr") {
          blocks.push("---");
          blockKinds.push("hr");
        } else if (tag === "h1" || tag === "h2" || tag === "h3") {
          const lvl = Number(tag[1]);
          blocks.push("#".repeat(lvl) + " " + serializeInlineChildren(node, false));
          blockKinds.push(tag);
        } else if (tag === "h4" || tag === "h5" || tag === "h6") {
          blocks.push("### " + serializeInlineChildren(node, false));
          blockKinds.push("h3");
        } else if (tag === "pre") {
          const code = serializePreText(node);
          let fence = "```";
          while (code.includes(fence)) fence += "`";
          blocks.push(fence + "\n" + code + "\n" + fence);
          blockKinds.push("pre");
        } else if (tag === "blockquote") {
          if (hasBlockChildren(node)) {
            const sub = [];
            for (const c of node.childNodes) {
              if (c.nodeType === 1) {
                const ct = c.tagName.toLowerCase();
                if (ct === "p" || ct === "div") {
                  sub.push(serializeInlineChildren(c, false));
                } else {
                  sub.push(serializeInlineNode(c, false));
                }
              } else if (c.nodeType === 3) {
                const t = stripZws(c.nodeValue || "");
                if (t) sub.push(t);
              }
            }
            const lines = sub.length ? sub.join("\n").split("\n") : [""];
            blocks.push(lines.map((l) => "> " + l).join("\n"));
          } else {
            const txt = serializeInlineChildren(node, false);
            const lines = txt.split("\n");
            blocks.push(lines.map((l) => "> " + l).join("\n"));
          }
          blockKinds.push("blockquote");
        } else if (tag === "ul") {
          const items = [];
          for (const li of node.children || []) {
            if (li.tagName.toLowerCase() !== "li") continue;
            const isTask =
              (li.classList && li.classList.contains("md-task")) ||
              !!li.querySelector(".md-cb");
            if (isTask) {
              const cb = li.querySelector(".md-cb");
              const checked = cb
                ? !!cb.checked
                : li.getAttribute("data-checked") === "true";
              const span = li.querySelector(".md-task-text") || li;
              items.push(
                "- [" +
                  (checked ? "x" : " ") +
                  "] " +
                  serializeInlineChildren(span, false),
              );
            } else {
              items.push("- " + serializeInlineChildren(li, false));
            }
          }
          if (items.length) {
            blocks.push(items.join("\n"));
            blockKinds.push("ul");
          }
        } else if (tag === "ol") {
          const items = [];
          let n = 1;
          for (const li of node.children || []) {
            if (li.tagName.toLowerCase() !== "li") continue;
            items.push(n + ". " + serializeInlineChildren(li, false));
            n++;
          }
          if (items.length) {
            blocks.push(items.join("\n"));
            blockKinds.push("ol");
          }
        } else if (tag === "p" || tag === "div") {
          if (tag === "div" && hasBlockChildren(node)) {
            visitNodes(node);
          } else {
            blocks.push(serializeInlineChildren(node, false));
            blockKinds.push("p");
          }
        }
      }
      flushInline();
    };

    visitNodes(root);

    // Omit single auto-appended trailing empty <p><br></p> right after a table
    if (
      blocks.length >= 2 &&
      blocks[blocks.length - 1] === "" &&
      blockKinds[blocks.length - 1] === "p" &&
      blockKinds[blocks.length - 2] === "table"
    ) {
      blocks.pop();
      blockKinds.pop();
    }

    if (blocks.length === 1 && blocks[0] === "" && blockKinds[0] === "p") {
      return "";
    }

    return blocks.join("\n");
  }

  // ---------- Plain-Text Stripper ----------

  function stripMarkdown(md) {
    const src = String(md ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\u200B/g, "");
    if (!src) return "";

    const lines = src.split("\n");
    const out = [];
    let inFence = false;
    let fenceLen = 3;

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];

      if (inFence) {
        if (new RegExp("^`{" + fenceLen + ",}\\s*$").test(line)) {
          inFence = false;
        } else {
          out.push(line);
        }
        continue;
      }

      const fenceM = line.match(/^(`{3,})/);
      if (fenceM) {
        inFence = true;
        fenceLen = fenceM[1].length;
        continue;
      }

      if (/^\s*(?:-{3,}|_{3,}|\*{3,})\s*$/.test(line)) {
        continue;
      }

      if (isTableSeparator(line)) {
        continue;
      }

      if (
        line.includes("|") &&
        (/^\s*\|/.test(line) ||
          (i + 1 < lines.length && isTableSeparator(lines[i + 1])) ||
          (i > 0 && isTableSeparator(lines[i - 1])))
      ) {
        line = splitPipeRow(line).join(" ");
      } else {
        line = line
          .replace(/^\s*#{1,6}\s+/, "")
          .replace(/^\s*[-*]\s+\[[ xX]\]\s*/, "")
          .replace(/^\s*[-*]\s+/, "")
          .replace(/^\s*\d+\.\s+/, "")
          .replace(/^\s*>\s?/, "");
      }

      // Inline stripping
      line = line
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<\/?(?:u|small|span|b|strong|i|em|s|del|strike|code)(?:\s[^>]*)?>/gi, "")
        .replace(/`{2,}([^`]+)`{2,}/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*\*([^*\n]+)\*\*\*/g, "$1")
        .replace(/\*\*([^*\n]+)\*\*/g, "$1")
        .replace(/~~([^~\n]+)~~/g, "$1")
        .replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, "$1$2")
        .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, "$1")
        .replace(/[ \t]{2,}/g, " ")
        .trim();

      out.push(line);
    }

    return out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // ---------- Interactive Editor Controller ----------

  function mount(el, initialMd = "", opts = {}) {
    let locked = !!opts.locked;
    let savedRange = null;
    let activeTableWrap = null;
    let activeCell = null;
    let lastStateJson = "";
    let caretTimer = null;
    const cleanups = [];

    const on = (target, type, fn, options) => {
      if (!target || !target.addEventListener) return;
      target.addEventListener(type, fn, options);
      cleanups.push(() => target.removeEventListener(type, fn, options));
    };

    const setClass = () => {
      el.classList.add("md-editor");
      el.classList.toggle("locked", locked);
      el.contentEditable = locked ? "false" : "true";
      el.dataset.placeholder = opts.placeholder || "";
    };

    const applyLockedToContents = () => {
      for (const cell of el.querySelectorAll(".md-cell")) {
        cell.contentEditable = locked ? "false" : "true";
      }
      for (const cb of el.querySelectorAll(".md-cb")) {
        cb.disabled = locked;
      }
    };

    const ensureTrailingParagraphAfterTable = () => {
      const last = el.lastElementChild;
      if (last && last.classList.contains("md-table-wrap")) {
        const p = document.createElement("p");
        p.innerHTML = "<br>";
        el.appendChild(p);
      }
    };

    const updateEmptyFlag = (md) => {
      const empty =
        !String(md || "").trim() &&
        !el.querySelector(".md-table-wrap, ul, ol, h1, h2, h3, blockquote, pre, hr");
      el.classList.toggle("is-empty", empty);
    };

    const renderMarkdown = (md) => {
      if (activeTableWrap) deselectTable();
      el.innerHTML = mdToHtml(md);
      ensureTrailingParagraphAfterTable();
      applyLockedToContents();
      updateEmptyFlag(md);
    };

    setClass();

    const getSelectionRange = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.commonAncestorContainer)) return null;
      return r;
    };

    const setSelectionRange = (r) => {
      const sel = window.getSelection();
      if (!sel || !r) return;
      sel.removeAllRanges();
      sel.addRange(r);
      savedRange = r.cloneRange();
    };

    const restoreSelection = () => {
      let r = getSelectionRange();
      if (!r && savedRange && el.contains(savedRange.commonAncestorContainer)) {
        const cell = closestEl(savedRange.startContainer, ".md-cell");
        if (cell) cell.focus({ preventScroll: true });
        else el.focus({ preventScroll: true });
        setSelectionRange(savedRange);
        r = getSelectionRange();
      }
      if (!r) {
        el.focus({ preventScroll: true });
        ensureRootBlock();
        const target = el.lastElementChild || el;
        r = document.createRange();
        if (target.classList?.contains("md-table-wrap")) {
          const cell = target.querySelector(".md-cell");
          if (cell) {
            cell.focus({ preventScroll: true });
            r.selectNodeContents(cell);
            r.collapse(false);
            setSelectionRange(r);
            return r;
          }
        }
        r.selectNodeContents(target);
        r.collapse(false);
        setSelectionRange(r);
      }
      return r;
    };

    const closestEl = (node, selector) => {
      if (!node) return null;
      const start = node.nodeType === 1 ? node : node.parentElement;
      if (!start || !el.contains(start)) return null;
      const found = start.closest(selector);
      return found && el.contains(found) ? found : null;
    };

    const getTopBlock = (node) => {
      let cur = node;
      while (cur && cur.parentNode !== el) {
        cur = cur.parentNode;
      }
      return cur && cur.parentNode === el ? cur : null;
    };

    const ensureRootBlock = () => {
      if (
        !el.firstChild ||
        (el.childNodes.length === 1 && el.firstChild.nodeName === "BR")
      ) {
        el.innerHTML = "<p><br></p>";
        return el.firstElementChild;
      }
      return null;
    };

    const wrapBareNodeInP = (node) => {
      const top = getTopBlock(node);
      if (!top || top.nodeType === 1) return top;
      const p = document.createElement("p");
      el.insertBefore(p, top);
      p.appendChild(top);
      return p;
    };

    const getActiveEditableContainer = (node) => {
      const cell = closestEl(node, ".md-cell");
      if (cell) return cell;
      const taskText = closestEl(node, ".md-task-text");
      if (taskText) return taskText;
      const li = closestEl(node, "li");
      if (li) return li;
      const top = getTopBlock(node);
      if (top && top.nodeType === 1 && !top.classList.contains("md-table-wrap")) {
        return top;
      }
      return null;
    };

    const getCaretTextOffset = (container, range) => {
      const pre = document.createRange();
      pre.selectNodeContents(container);
      pre.setEnd(range.startContainer, range.startOffset);
      return stripZws(pre.toString()).length;
    };

    const setCaretAtOffset = (container, offset) => {
      const r = document.createRange();
      if (!container) return;
      const walker = document.createTreeWalker(
        container,
        NodeFilter.SHOW_TEXT,
        null,
      );
      let rem = Math.max(0, offset);
      let lastText = null;
      let n;
      while ((n = walker.nextNode())) {
        lastText = n;
        const val = n.nodeValue || "";
        let realCount = 0;
        let idx = 0;
        while (idx < val.length) {
          if (val[idx] !== ZWS) {
            if (realCount === rem) {
              r.setStart(n, idx);
              r.collapse(true);
              setSelectionRange(r);
              return;
            }
            realCount++;
          }
          idx++;
        }
        if (realCount === rem) {
          r.setStart(n, val.length);
          r.collapse(true);
          setSelectionRange(r);
          return;
        }
        rem -= realCount;
      }
      if (lastText) {
        r.setStart(lastText, lastText.nodeValue.length);
      } else {
        r.setStart(container, 0);
      }
      r.collapse(true);
      setSelectionRange(r);
    };

    const placeCaretStart = (container) => {
      const r = document.createRange();
      const firstText = findFirstTextNode(container);
      if (firstText) {
        r.setStart(firstText, 0);
      } else {
        r.setStart(container, 0);
      }
      r.collapse(true);
      setSelectionRange(r);
    };

    const findFirstTextNode = (node) => {
      if (!node) return null;
      if (node.nodeType === 3) return node;
      for (const c of node.childNodes) {
        const f = findFirstTextNode(c);
        if (f) return f;
      }
      return null;
    };

    const isContainerEmpty = (container) => {
      if (!container) return true;
      return stripZws(container.textContent || "").length === 0;
    };

    const ensureSentinelBr = (container) => {
      if (
        !container.firstChild ||
        stripZws(container.textContent || "") === "" &&
          !container.querySelector("br")
      ) {
        container.innerHTML = "<br>";
      }
    };

    const cleanZwsInTextNode = (node) => {
      if (!node || node.nodeType !== 3) return;
      const val = node.nodeValue || "";
      if (!val.includes(ZWS)) return;
      const clean = stripZws(val);
      if (!clean) return; // keep ZWS while empty typing placeholder
      const r = getSelectionRange();
      let off = r && r.startContainer === node ? r.startOffset : null;
      if (off !== null) {
        const before = val.slice(0, off);
        const removedBefore = (before.match(/\u200B/g) || []).length;
        off = Math.max(0, off - removedBefore);
      }
      node.nodeValue = clean;
      if (off !== null && r) {
        const nr = document.createRange();
        nr.setStart(node, Math.min(off, clean.length));
        nr.collapse(true);
        setSelectionRange(nr);
      }
    };

    // ---------- Caret Auto-Scroll ----------

    const ensureCaretVisible = (smooth = false) => {
      if (typeof window === "undefined") return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.commonAncestorContainer)) return;

      let rect = null;
      const rects = r.getClientRects ? r.getClientRects() : [];
      if (rects.length > 0) {
        const last = rects[rects.length - 1];
        if (last && (last.height > 0 || last.top > 0 || last.bottom > 0)) {
          rect = last;
        }
      }
      if (!rect) {
        const br = r.getBoundingClientRect ? r.getBoundingClientRect() : null;
        if (br && (br.height > 0 || br.top > 0 || br.bottom > 0)) {
          rect = br;
        }
      }
      if (!rect) {
        let targetEl =
          r.startContainer.nodeType === 1
            ? r.startContainer
            : r.startContainer.parentElement;
        if (
          r.startContainer.nodeType === 1 &&
          r.startOffset > 0 &&
          r.startContainer.childNodes[r.startOffset - 1]
        ) {
          const prev = r.startContainer.childNodes[r.startOffset - 1];
          if (prev.nodeType === 1 && prev.tagName !== "BR") targetEl = prev;
        }
        if (targetEl && targetEl.getBoundingClientRect) {
          rect = targetEl.getBoundingClientRect();
        }
      }
      if (!rect || (rect.height === 0 && rect.top === 0 && rect.bottom === 0)) {
        return;
      }

      const dock = document.getElementById("editorDock");
      const dockH = dock ? dock.getBoundingClientRect().height || 78 : 78;
      const vh = window.visualViewport
        ? window.visualViewport.height
        : window.innerHeight;
      const bottomLimit = vh - dockH - 28;
      const topLimit = 72;

      if (rect.bottom > bottomLimit) {
        window.scrollBy({
          top: rect.bottom - bottomLimit,
          behavior: smooth ? "smooth" : "instant",
        });
      } else if (rect.top < topLimit) {
        window.scrollBy({
          top: rect.top - topLimit,
          behavior: smooth ? "smooth" : "instant",
        });
      }
    };

    // ---------- Table Controls & Selection ----------

    const deselectTable = () => {
      if (!activeTableWrap) return;
      activeTableWrap.classList.remove("selected");
      for (const n of activeTableWrap.querySelectorAll(
        ".cell-active, .row-active, .col-active",
      )) {
        n.classList.remove("cell-active", "row-active", "col-active");
      }
      activeTableWrap = null;
      activeCell = null;
      emitState();
    };

    const getTranslateOffset = (btn) => {
      if (typeof getComputedStyle !== "function") return { tx: 0, ty: 0 };
      const tf = getComputedStyle(btn).transform;
      if (!tf || tf === "none") return { tx: 0, ty: 0 };
      const m = tf.match(/^matrix\(([^)]+)\)$/);
      if (!m) return { tx: 0, ty: 0 };
      const parts = m[1].split(",").map(Number);
      return { tx: parts[4] || 0, ty: parts[5] || 0 };
    };

    const positionTableControls = (wrap, cell) => {
      if (!wrap || !cell || !wrap.contains(cell)) return;
      const scrollEl = wrap.querySelector(".md-table-scroll") || wrap;
      const tableEl = wrap.querySelector(".md-table") || scrollEl;
      const rowEl = cell.parentElement;

      const wrapRect = wrap.getBoundingClientRect();
      const scrollRect = scrollEl.getBoundingClientRect();
      const tableRect = tableEl.getBoundingClientRect();
      const cellRect = cell.getBoundingClientRect();
      const rowRect = rowEl ? rowEl.getBoundingClientRect() : cellRect;

      const scrollLeftEdge = scrollRect.left - wrapRect.left;
      const scrollRightEdge = scrollRect.right - wrapRect.left;
      const scrollTopOffset = tableRect.top - wrapRect.top;
      const scrollBottomOffset = tableRect.bottom - wrapRect.top;

      const rawCellCenterX =
        (cellRect.left + cellRect.right) / 2 - wrapRect.left;
      const minX = scrollLeftEdge + 14;
      const maxX = Math.max(minX, scrollRightEdge - 14);
      const cellCenterX = Math.max(minX, Math.min(maxX, rawCellCenterX));
      const rowCenterY = (rowRect.top + rowRect.bottom) / 2 - wrapRect.top;

      const topBtn = wrap.querySelector(".tbl-add-top");
      const botBtn = wrap.querySelector(".tbl-add-bottom");
      const leftBtn = wrap.querySelector(".tbl-add-left");
      const rightBtn = wrap.querySelector(".tbl-add-right");
      const moreBtn = wrap.querySelector(".tbl-more");

      if (topBtn) {
        const { tx } = getTranslateOffset(topBtn);
        const hw = (topBtn.offsetWidth || 26) / 2;
        topBtn.style.top = Math.max(0, scrollTopOffset - 18) + "px";
        topBtn.style.left =
          (Math.abs(tx) > 1 ? cellCenterX : cellCenterX - hw) + "px";
      }
      if (botBtn) {
        const { tx } = getTranslateOffset(botBtn);
        const hw = (botBtn.offsetWidth || 26) / 2;
        botBtn.style.top = scrollBottomOffset - 8 + "px";
        botBtn.style.left =
          (Math.abs(tx) > 1 ? cellCenterX : cellCenterX - hw) + "px";
      }
      if (leftBtn) {
        const { ty } = getTranslateOffset(leftBtn);
        const hh = (leftBtn.offsetHeight || 26) / 2;
        leftBtn.style.left = Math.max(0, scrollLeftEdge - 19) + "px";
        leftBtn.style.top =
          (Math.abs(ty) > 1 ? rowCenterY : rowCenterY - hh) + "px";
      }
      if (rightBtn) {
        const { ty } = getTranslateOffset(rightBtn);
        const hh = (rightBtn.offsetHeight || 26) / 2;
        rightBtn.style.left = scrollRightEdge - 7 + "px";
        rightBtn.style.top =
          (Math.abs(ty) > 1 ? rowCenterY : rowCenterY - hh) + "px";
      }
      if (moreBtn) {
        if (cellCenterX > wrapRect.width - 54) {
          moreBtn.style.left = "2px";
          moreBtn.style.right = "auto";
        } else {
          moreBtn.style.right = "2px";
          moreBtn.style.left = "auto";
        }
      }
    };

    const selectTable = (wrap, cell) => {
      if (!wrap || !cell) return;
      if (activeTableWrap && activeTableWrap !== wrap) {
        deselectTable();
      }
      activeTableWrap = wrap;
      activeCell = cell;
      wrap.classList.add("selected");
      for (const n of wrap.querySelectorAll(
        ".cell-active, .row-active, .col-active",
      )) {
        n.classList.remove("cell-active", "row-active", "col-active");
      }
      cell.classList.add("cell-active");
      const tr = cell.parentElement;
      if (tr) {
        tr.classList.add("row-active");
        const colIdx = Array.prototype.indexOf.call(tr.children, cell);
        const table = wrap.querySelector("table");
        if (table && colIdx >= 0) {
          for (const row of table.rows) {
            if (row.children[colIdx]) {
              row.children[colIdx].classList.add("col-active");
            }
          }
        }
      }
      positionTableControls(wrap, cell);
      emitState();
    };

    const focusCell = (wrap, cell, toEnd = false) => {
      if (!wrap || !cell) return;
      if (!locked) cell.focus({ preventScroll: true });
      const r = document.createRange();
      r.selectNodeContents(cell);
      r.collapse(!toEnd);
      setSelectionRange(r);
      selectTable(wrap, cell);
      const scrollEl = wrap.querySelector(".md-table-scroll");
      if (scrollEl && cell.scrollIntoView) {
        cell.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      positionTableControls(wrap, cell);
      ensureCaretVisible();
    };

    const makeCell = (tag) => {
      const c = document.createElement(tag);
      c.className = "md-cell";
      c.contentEditable = locked ? "false" : "true";
      c.innerHTML = "<br>";
      return c;
    };

    const getTableInfo = (wrap, cell) => {
      const table = wrap.querySelector("table");
      const tr = cell.parentElement;
      const inHead =
        tr.parentElement && tr.parentElement.tagName.toLowerCase() === "thead";
      const colIdx = Math.max(0, Array.prototype.indexOf.call(tr.children, cell));
      let thead = table.querySelector("thead");
      let tbody = table.querySelector("tbody");
      if (!tbody) {
        tbody = document.createElement("tbody");
        table.appendChild(tbody);
      }
      const cols = tr.children.length;
      return { table, tr, inHead, colIdx, thead, tbody, cols };
    };

    const tableActions = (wrap, cell) => {
      const addRowAbove = () => {
        if (locked) return;
        const { table, tr, inHead, colIdx, thead, tbody, cols } = getTableInfo(
          wrap,
          cell,
        );
        if (inHead && thead && tr === thead.rows[0]) {
          const newHeadTr = document.createElement("tr");
          for (let c = 0; c < cols; c++) newHeadTr.appendChild(makeCell("th"));
          const demotedTr = document.createElement("tr");
          for (const oldTh of [...tr.children]) {
            const td = makeCell("td");
            td.innerHTML = oldTh.innerHTML || "<br>";
            demotedTr.appendChild(td);
          }
          thead.replaceChild(newHeadTr, tr);
          tbody.insertBefore(demotedTr, tbody.firstChild);
          focusCell(wrap, newHeadTr.children[colIdx]);
        } else {
          const newTr = document.createElement("tr");
          for (let c = 0; c < cols; c++) newTr.appendChild(makeCell("td"));
          tr.parentElement.insertBefore(newTr, tr);
          focusCell(wrap, newTr.children[colIdx]);
        }
        emitChange();
      };

      const addRowBelow = () => {
        if (locked) return;
        const { tr, inHead, colIdx, tbody, cols } = getTableInfo(wrap, cell);
        const newTr = document.createElement("tr");
        for (let c = 0; c < cols; c++) newTr.appendChild(makeCell("td"));
        if (inHead) {
          tbody.insertBefore(newTr, tbody.firstChild);
        } else {
          tr.parentElement.insertBefore(newTr, tr.nextSibling);
        }
        focusCell(wrap, newTr.children[colIdx]);
        emitChange();
      };

      const addColLeft = () => {
        if (locked) return;
        const { table, tr, colIdx } = getTableInfo(wrap, cell);
        for (const row of [...table.rows]) {
          const tag =
            row.parentElement?.tagName.toLowerCase() === "thead" ? "th" : "td";
          const nc = makeCell(tag);
          row.insertBefore(nc, row.children[colIdx] || null);
        }
        const target = tr.children[colIdx];
        focusCell(wrap, target);
        emitChange();
      };

      const addColRight = () => {
        if (locked) return;
        const { table, tr, colIdx } = getTableInfo(wrap, cell);
        for (const row of [...table.rows]) {
          const tag =
            row.parentElement?.tagName.toLowerCase() === "thead" ? "th" : "td";
          const nc = makeCell(tag);
          row.insertBefore(nc, row.children[colIdx + 1] || null);
        }
        const target = tr.children[colIdx + 1];
        focusCell(wrap, target);
        emitChange();
      };

      const deleteTable = () => {
        if (locked) return;
        let nextFocus =
          wrap.nextElementSibling || wrap.previousElementSibling || null;
        deselectTable();
        wrap.remove();
        if (!el.firstElementChild) {
          const p = document.createElement("p");
          p.innerHTML = "<br>";
          el.appendChild(p);
          nextFocus = p;
        }
        if (nextFocus) {
          if (nextFocus.classList?.contains("md-table-wrap")) {
            const c = nextFocus.querySelector(".md-cell");
            if (c) focusCell(nextFocus, c);
          } else {
            el.focus({ preventScroll: true });
            placeCaretStart(nextFocus);
          }
        }
        emitChange();
        emitState();
      };

      const deleteRow = () => {
        if (locked) return;
        const { table, tr, inHead, colIdx, thead, tbody } = getTableInfo(
          wrap,
          cell,
        );
        if (table.rows.length <= 1) {
          deleteTable();
          return;
        }
        if (inHead) {
          if (tbody && tbody.rows.length > 0) {
            const firstBody = tbody.rows[0];
            const promoted = document.createElement("tr");
            for (const td of [...firstBody.children]) {
              const th = makeCell("th");
              th.innerHTML = td.innerHTML || "<br>";
              promoted.appendChild(th);
            }
            thead.replaceChild(promoted, tr);
            firstBody.remove();
            focusCell(wrap, promoted.children[colIdx] || promoted.children[0]);
          } else {
            deleteTable();
            return;
          }
        } else {
          const fallbackRow =
            tr.nextElementSibling ||
            tr.previousElementSibling ||
            (thead && thead.rows[0]);
          tr.remove();
          if (fallbackRow) {
            focusCell(
              wrap,
              fallbackRow.children[colIdx] || fallbackRow.children[0],
            );
          }
        }
        emitChange();
      };

      const deleteCol = () => {
        if (locked) return;
        const { table, tr, colIdx, cols } = getTableInfo(wrap, cell);
        if (cols <= 1) {
          deleteTable();
          return;
        }
        for (const row of [...table.rows]) {
          if (row.children[colIdx]) row.children[colIdx].remove();
        }
        const nextCol = Math.min(colIdx, cols - 2);
        focusCell(wrap, tr.children[nextCol] || tr.children[0]);
        emitChange();
      };

      return {
        deleteRow,
        deleteCol,
        deleteTable,
        addRowAbove,
        addRowBelow,
        addColLeft,
        addColRight,
      };
    };

    // ---------- Formatting & State ----------

    const getState = () => {
      const r = getSelectionRange() || savedRange;
      const anchor = r ? r.startContainer : null;
      const inTable = !!(anchor && closestEl(anchor, ".md-table-wrap"));
      const inPre = !!(anchor && closestEl(anchor, "pre"));
      const inTodo = !!(anchor && closestEl(anchor, ".md-task"));
      const inUl = !!(
        !inTodo &&
        anchor &&
        closestEl(anchor, "ul:not(.md-todo)")
      );
      const inOl = !!(anchor && closestEl(anchor, "ol"));

      let block = "p";
      if (inPre) block = "pre";
      else if (anchor && closestEl(anchor, "blockquote")) block = "blockquote";
      else if (anchor && closestEl(anchor, "h1")) block = "h1";
      else if (anchor && closestEl(anchor, "h2")) block = "h2";
      else if (anchor && closestEl(anchor, "h3")) block = "h3";

      let size = "md";
      if (anchor) {
        let cur = anchor.nodeType === 1 ? anchor : anchor.parentElement;
        while (cur && cur !== el) {
          const sz = getElementSize(cur);
          if (sz) {
            size = sz;
            break;
          }
          cur = cur.parentElement;
        }
      }

      const hasTag = (sel) => !!(anchor && closestEl(anchor, sel));
      const cmdState = (cmd) => {
        try {
          return (
            typeof document.queryCommandState === "function" &&
            document.queryCommandState(cmd)
          );
        } catch {
          return false;
        }
      };

      const bold = !inPre && (hasTag("strong, b") || cmdState("bold"));
      const italic = !inPre && (hasTag("em, i") || cmdState("italic"));
      const underline = !inPre && (hasTag("u") || cmdState("underline"));
      const strike =
        !inPre && (hasTag("s, del, strike") || cmdState("strikeThrough"));
      const code = !inPre && hasTag("code");

      return {
        bold,
        italic,
        underline,
        strike,
        code,
        block,
        list: inTodo ? "todo" : inUl ? "ul" : inOl ? "ol" : "",
        todo: inTodo,
        ul: inUl,
        ol: inOl,
        size,
        inTable,
        locked,
      };
    };

    const emitChange = () => {
      const md = htmlToMd(el);
      updateEmptyFlag(md);
      if (typeof opts.onChange === "function") opts.onChange(md);
    };

    const emitState = (force = false) => {
      if (typeof opts.onStateChange !== "function") return;
      const st = getState();
      const key = JSON.stringify(st);
      if (force || key !== lastStateJson) {
        lastStateJson = key;
        opts.onStateChange(st);
      }
    };

    const unwrapNode = (node) => {
      const parent = node.parentNode;
      if (!parent) return;
      const children = [...node.childNodes];
      for (const c of children) parent.insertBefore(c, node);
      parent.removeChild(node);
      return children;
    };

    const toggleCodeInline = (r) => {
      const existing = closestEl(r.startContainer, "code");
      if (existing && !closestEl(existing, "pre")) {
        if (stripZws(existing.textContent || "") === "") {
          const parent = existing.parentNode;
          const idx = Array.prototype.indexOf.call(parent.childNodes, existing);
          existing.remove();
          const nr = document.createRange();
          nr.setStart(parent, Math.min(idx, parent.childNodes.length));
          nr.collapse(true);
          setSelectionRange(nr);
          return;
        }
        const off = getCaretTextOffset(existing, r);
        const parent = existing.parentNode;
        const prev = existing.previousSibling;
        const kids = unwrapNode(existing);
        const nr = document.createRange();
        const first = kids && kids[0];
        if (first && first.nodeType === 3) {
          nr.setStart(first, Math.min(off, first.nodeValue.length));
        } else if (prev) {
          nr.setStartAfter(prev);
        } else {
          nr.setStart(parent, 0);
        }
        nr.collapse(true);
        setSelectionRange(nr);
        return;
      }

      if (r.collapsed) {
        const codeEl = document.createElement("code");
        const txt = document.createTextNode(ZWS);
        codeEl.appendChild(txt);
        r.insertNode(codeEl);
        const nr = document.createRange();
        nr.setStart(txt, 1);
        nr.collapse(true);
        setSelectionRange(nr);
        return;
      }

      const frag = r.extractContents();
      for (const nested of [...frag.querySelectorAll("code")]) {
        unwrapNode(nested);
      }
      const codeEl = document.createElement("code");
      codeEl.appendChild(frag);
      r.insertNode(codeEl);
      const nr = document.createRange();
      nr.selectNodeContents(codeEl);
      setSelectionRange(nr);
    };

    const toggleTagFallback = (r, tagName) => {
      const selector =
        tagName === "strong"
          ? "strong, b"
          : tagName === "em"
            ? "em, i"
            : tagName === "s"
              ? "s, del, strike"
              : tagName;
      const existing = closestEl(r.startContainer, selector);
      if (existing) {
        const parent = existing.parentNode;
        const kids = unwrapNode(existing);
        const nr = document.createRange();
        if (kids && kids.length) {
          nr.setStartBefore(kids[0]);
          nr.setEndAfter(kids[kids.length - 1]);
        } else {
          nr.setStart(parent, 0);
          nr.collapse(true);
        }
        setSelectionRange(nr);
        return;
      }
      if (r.collapsed) {
        const wrap = document.createElement(tagName);
        const txt = document.createTextNode(ZWS);
        wrap.appendChild(txt);
        r.insertNode(wrap);
        const nr = document.createRange();
        nr.setStart(txt, 1);
        nr.collapse(true);
        setSelectionRange(nr);
        return;
      }
      const frag = r.extractContents();
      const wrap = document.createElement(tagName);
      wrap.appendChild(frag);
      r.insertNode(wrap);
      const nr = document.createRange();
      nr.selectNodeContents(wrap);
      setSelectionRange(nr);
    };

    const toggleInline = (kind) => {
      if (locked) return;
      const r = restoreSelection();
      if (!r || closestEl(r.startContainer, "pre")) return;

      if (kind === "code") {
        toggleCodeInline(r);
      } else {
        const cmdMap = {
          bold: "bold",
          italic: "italic",
          underline: "underline",
          strike: "strikeThrough",
        };
        const tagMap = {
          bold: "strong",
          italic: "em",
          underline: "u",
          strike: "s",
        };
        const cmd = cmdMap[kind];
        if (!cmd) return;
        let ok = false;
        try {
          if (typeof document.execCommand === "function") {
            ok = document.execCommand(cmd, false, null);
          }
        } catch {
          ok = false;
        }
        if (!ok) {
          toggleTagFallback(r, tagMap[kind]);
        }
      }

      const nr = getSelectionRange();
      if (nr) savedRange = nr.cloneRange();
      emitChange();
      emitState(true);
      ensureCaretVisible();
    };

    const createSizeSpan = (sz) => {
      const span = document.createElement("span");
      span.className = "md-sz-" + sz;
      span.dataset.size = sz;
      return span;
    };

    const setSize = (sz) => {
      if (locked) return;
      if (!["sm", "md", "lg", "xl"].includes(sz)) return;
      const r = restoreSelection();
      if (!r || closestEl(r.startContainer, "pre")) return;

      if (!r.collapsed) {
        const outerSize = (() => {
          let cur = r.commonAncestorContainer;
          if (cur.nodeType === 3) cur = cur.parentElement;
          let found = null;
          while (cur && cur !== el) {
            if (cur.matches?.("[data-size], small")) found = cur;
            cur = cur.parentElement;
          }
          return found;
        })();

        if (outerSize) {
          const beforeR = document.createRange();
          beforeR.setStart(outerSize, 0);
          beforeR.setEnd(r.startContainer, r.startOffset);
          const beforeFrag = beforeR.cloneContents();

          const afterR = document.createRange();
          afterR.setStart(r.endContainer, r.endOffset);
          afterR.setEnd(outerSize, outerSize.childNodes.length);
          const afterFrag = afterR.cloneContents();

          const midFrag = r.cloneContents();
          for (const existing of [
            ...midFrag.querySelectorAll("[data-size], small"),
          ]) {
            unwrapNode(existing);
          }

          const parent = outerSize.parentNode;
          const origSz = getElementSize(outerSize);
          const frag = document.createDocumentFragment();
          if (stripZws(beforeFrag.textContent || "")) {
            const bSpan = createSizeSpan(origSz);
            bSpan.appendChild(beforeFrag);
            frag.appendChild(bSpan);
          }
          let midFirst = null;
          let midLast = null;
          if (sz === "md") {
            midFirst = midFrag.firstChild;
            midLast = midFrag.lastChild;
            frag.appendChild(midFrag);
          } else {
            const wrap = createSizeSpan(sz);
            wrap.appendChild(midFrag);
            midFirst = wrap;
            midLast = wrap;
            frag.appendChild(wrap);
          }
          if (stripZws(afterFrag.textContent || "")) {
            const aSpan = createSizeSpan(origSz);
            aSpan.appendChild(afterFrag);
            frag.appendChild(aSpan);
          }
          parent.replaceChild(frag, outerSize);
          if (midFirst && midLast) {
            const nr = document.createRange();
            if (sz === "md") {
              nr.setStartBefore(midFirst);
              nr.setEndAfter(midLast);
            } else {
              nr.selectNodeContents(midFirst);
            }
            setSelectionRange(nr);
          }
        } else {
          const frag = r.extractContents();
          for (const existing of [
            ...frag.querySelectorAll("[data-size], small"),
          ]) {
            unwrapNode(existing);
          }
          if (sz === "md") {
            const first = frag.firstChild;
            const last = frag.lastChild;
            r.insertNode(frag);
            if (first && last) {
              const nr = document.createRange();
              nr.setStartBefore(first);
              nr.setEndAfter(last);
              setSelectionRange(nr);
            }
          } else {
            const wrap = createSizeSpan(sz);
            wrap.appendChild(frag);
            r.insertNode(wrap);
            const nr = document.createRange();
            nr.selectNodeContents(wrap);
            setSelectionRange(nr);
          }
        }
      } else {
        const curSizeEl = closestEl(r.startContainer, "[data-size], small");
        if (curSizeEl) {
          if (sz === "md") {
            const off = getCaretTextOffset(curSizeEl, r);
            const parent = curSizeEl.parentNode;
            const kids = unwrapNode(curSizeEl);
            if (stripZws(kids?.map((k) => k.textContent).join("") || "") === "") {
              for (const k of kids || []) k.remove?.();
              ensureSentinelBr(parent);
              placeCaretStart(parent);
            } else {
              const first = kids && kids[0];
              const nr = document.createRange();
              if (first && first.nodeType === 3) {
                nr.setStart(first, Math.min(off, first.nodeValue.length));
              } else {
                nr.setStart(parent, 0);
              }
              nr.collapse(true);
              setSelectionRange(nr);
            }
          } else {
            const off = getCaretTextOffset(curSizeEl, r);
            if (curSizeEl.tagName.toLowerCase() === "small") {
              const span = createSizeSpan(sz);
              while (curSizeEl.firstChild) span.appendChild(curSizeEl.firstChild);
              curSizeEl.parentNode.replaceChild(span, curSizeEl);
              setCaretAtOffset(span, off);
            } else {
              curSizeEl.className = "md-sz-" + sz;
              curSizeEl.dataset.size = sz;
              setCaretAtOffset(curSizeEl, off);
            }
          }
        } else if (sz !== "md") {
          const block = getActiveEditableContainer(r.startContainer);
          if (block && !block.querySelector("[data-size], small")) {
            const off = getCaretTextOffset(block, r);
            if (isContainerEmpty(block)) {
              block.innerHTML = "";
              const span = createSizeSpan(sz);
              const txt = document.createTextNode(ZWS);
              span.appendChild(txt);
              block.appendChild(span);
              const nr = document.createRange();
              nr.setStart(txt, 1);
              nr.collapse(true);
              setSelectionRange(nr);
            } else {
              const span = createSizeSpan(sz);
              while (block.firstChild) {
                const ch = block.firstChild;
                if (
                  ch.nodeType === 1 &&
                  ch.tagName.toLowerCase() === "br" &&
                  !ch.nextSibling
                ) {
                  ch.remove();
                  break;
                }
                span.appendChild(ch);
              }
              block.appendChild(span);
              setCaretAtOffset(span, off);
            }
          } else {
            const span = createSizeSpan(sz);
            const txt = document.createTextNode(ZWS);
            span.appendChild(txt);
            r.insertNode(span);
            const nr = document.createRange();
            nr.setStart(txt, 1);
            nr.collapse(true);
            setSelectionRange(nr);
          }
        } else {
          // sz === "md" when collapsed outside size span: clear any size spans in active block
          const block = getActiveEditableContainer(r.startContainer);
          if (block) {
            const off = getCaretTextOffset(block, r);
            for (const s of [...block.querySelectorAll("[data-size], small")]) {
              unwrapNode(s);
            }
            setCaretAtOffset(block, off);
          }
        }
      }

      emitChange();
      emitState(true);
      ensureCaretVisible();
    };

    const extractListItemOut = (li, targetTag) => {
      const list = li.parentElement;
      const items = [...list.children];
      const idx = items.indexOf(li);
      const before = items.slice(0, idx);
      const after = items.slice(idx + 1);

      const newEl = document.createElement(targetTag);
      const contentSrc = li.querySelector(".md-task-text") || li;
      while (contentSrc.firstChild) newEl.appendChild(contentSrc.firstChild);
      ensureSentinelBr(newEl);

      if (before.length === 0) {
        list.parentNode.insertBefore(newEl, list);
        li.remove();
        if (after.length === 0) list.remove();
      } else if (after.length === 0) {
        li.remove();
        list.parentNode.insertBefore(newEl, list.nextSibling);
      } else {
        const list2 = list.cloneNode(false);
        for (const a of after) list2.appendChild(a);
        li.remove();
        list.parentNode.insertBefore(newEl, list.nextSibling);
        list.parentNode.insertBefore(list2, newEl.nextSibling);
      }
      return newEl;
    };

    const setBlock = (type) => {
      if (locked) return;
      if (!["p", "h1", "h2", "h3", "blockquote", "pre"].includes(type)) return;
      const r = restoreSelection();
      if (!r || closestEl(r.startContainer, ".md-cell")) return;

      const li = closestEl(r.startContainer, "li");
      if (li) {
        const off = getCaretTextOffset(
          li.querySelector(".md-task-text") || li,
          r,
        );
        const targetTag = type === "pre" ? "pre" : type;
        const block = extractListItemOut(li, targetTag);
        if (type === "pre") {
          const text = stripZws(block.textContent || "");
          block.innerHTML =
            "<code>" + (text ? escHtml(text) : "<br>") + "</code>";
          setCaretAtOffset(block.firstChild, off);
        } else {
          setCaretAtOffset(block, off);
        }
        emitChange();
        emitState(true);
        ensureCaretVisible();
        return;
      }

      let top = getTopBlock(r.startContainer);
      if (top && top.nodeType !== 1) top = wrapBareNodeInP(top);
      if (!top || top.classList?.contains("md-table-wrap")) return;

      const curTag = top.tagName.toLowerCase();
      if (curTag === type) return;

      const off = getCaretTextOffset(top, r);
      const next = document.createElement(type);
      if (type === "pre") {
        let txt = "";
        const walk = (n) => {
          for (const c of n.childNodes) {
            if (c.nodeType === 3) txt += stripZws(c.nodeValue || "");
            else if (c.nodeType === 1) {
              if (c.tagName.toLowerCase() === "br") txt += "\n";
              else walk(c);
            }
          }
        };
        walk(top);
        if (txt.endsWith("\n")) txt = txt.slice(0, -1);
        const code = document.createElement("code");
        if (txt) code.textContent = txt;
        else code.innerHTML = "<br>";
        next.appendChild(code);
        el.replaceChild(next, top);
        setCaretAtOffset(code, off);
      } else if (curTag === "pre") {
        const txt = serializePreText(top);
        const parts = txt.split("\n");
        for (let k = 0; k < parts.length; k++) {
          if (k > 0) next.appendChild(document.createElement("br"));
          if (parts[k]) next.appendChild(document.createTextNode(parts[k]));
        }
        ensureSentinelBr(next);
        el.replaceChild(next, top);
        setCaretAtOffset(next, off);
      } else {
        while (top.firstChild) next.appendChild(top.firstChild);
        ensureSentinelBr(next);
        el.replaceChild(next, top);
        setCaretAtOffset(next, off);
      }

      emitChange();
      emitState(true);
      ensureCaretVisible();
    };

    const makeListItem = (kind, sourceContentNode) => {
      if (kind === "todo") {
        const li = document.createElement("li");
        li.className = "md-task";
        li.dataset.checked = "false";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "md-cb";
        cb.contentEditable = "false";
        cb.disabled = locked;
        cb.setAttribute("aria-label", "Task");
        const span = document.createElement("span");
        span.className = "md-task-text";
        if (sourceContentNode) {
          while (sourceContentNode.firstChild) {
            span.appendChild(sourceContentNode.firstChild);
          }
        }
        ensureSentinelBr(span);
        li.appendChild(cb);
        li.appendChild(span);
        return li;
      }
      const li = document.createElement("li");
      if (sourceContentNode) {
        while (sourceContentNode.firstChild) {
          li.appendChild(sourceContentNode.firstChild);
        }
      }
      ensureSentinelBr(li);
      return li;
    };

    const makeListElement = (kind) => {
      const list = document.createElement(kind === "ol" ? "ol" : "ul");
      if (kind === "todo") list.className = "md-todo";
      return list;
    };

    const isSameListKind = (listEl, kind) => {
      if (!listEl || listEl.nodeType !== 1) return false;
      const tag = listEl.tagName.toLowerCase();
      if (kind === "todo") return tag === "ul" && listEl.classList.contains("md-todo");
      if (kind === "ul") return tag === "ul" && !listEl.classList.contains("md-todo");
      if (kind === "ol") return tag === "ol";
      return false;
    };

    const mergeWithAdjacentLists = (listEl, kind) => {
      const prev = listEl.previousElementSibling;
      if (isSameListKind(prev, kind)) {
        while (listEl.firstChild) prev.appendChild(listEl.firstChild);
        listEl.remove();
        listEl = prev;
      }
      const next = listEl.nextElementSibling;
      if (isSameListKind(next, kind)) {
        while (next.firstChild) listEl.appendChild(next.firstChild);
        next.remove();
      }
    };

    const insertList = (kind) => {
      if (locked) return;
      if (!["todo", "ul", "ol"].includes(kind)) return;
      const r = restoreSelection();
      if (!r || closestEl(r.startContainer, ".md-cell")) return;

      const curLi = closestEl(r.startContainer, "li");
      if (curLi) {
        const curList = curLi.parentElement;
        const src = curLi.querySelector(".md-task-text") || curLi;
        const off = getCaretTextOffset(src, r);
        if (isSameListKind(curList, kind)) {
          // Toggle off to <p>
          const p = extractListItemOut(curLi, "p");
          setCaretAtOffset(p, off);
        } else {
          // Convert this item to target list kind
          const pTmp = extractListItemOut(curLi, "p");
          const list = makeListElement(kind);
          const newLi = makeListItem(kind, pTmp);
          list.appendChild(newLi);
          pTmp.parentNode.replaceChild(list, pTmp);
          mergeWithAdjacentLists(list, kind);
          setCaretAtOffset(newLi.querySelector(".md-task-text") || newLi, off);
        }
        emitChange();
        emitState(true);
        ensureCaretVisible();
        return;
      }

      let top = getTopBlock(r.startContainer);
      if (top && top.nodeType !== 1) top = wrapBareNodeInP(top);
      if (!top || top.classList?.contains("md-table-wrap")) return;

      const off = getCaretTextOffset(top, r);
      const list = makeListElement(kind);
      const newLi = makeListItem(kind, top);
      list.appendChild(newLi);
      el.replaceChild(list, top);
      mergeWithAdjacentLists(list, kind);
      setCaretAtOffset(newLi.querySelector(".md-task-text") || newLi, off);

      emitChange();
      emitState(true);
      ensureCaretVisible();
    };

    const insertTable = (rows = 2, cols = 2) => {
      if (locked) return;
      const r = restoreSelection();
      if (!r) return;

      const cCount = Math.max(1, Number(cols) || 2);
      const rCount = Math.max(2, Number(rows) || 2);
      const headerCells = Array(cCount).fill("");
      const bodyRows = Array.from({ length: rCount - 1 }, () =>
        Array(cCount).fill(""),
      );

      const tmp = document.createElement("div");
      tmp.innerHTML = buildTableHtml(headerCells, bodyRows);
      const wrap = tmp.firstElementChild;

      let top = getTopBlock(r.startContainer);
      if (top && top.nodeType !== 1) top = wrapBareNodeInP(top);

      if (
        top &&
        top.tagName?.toLowerCase() === "p" &&
        isContainerEmpty(top)
      ) {
        el.replaceChild(wrap, top);
      } else if (top) {
        el.insertBefore(wrap, top.nextSibling);
      } else {
        el.appendChild(wrap);
      }

      ensureTrailingParagraphAfterTable();
      applyLockedToContents();

      const firstCell = wrap.querySelector(".md-cell");
      if (firstCell) focusCell(wrap, firstCell);
      emitChange();
      emitState(true);
      ensureCaretVisible();
    };

    const insertHr = () => {
      if (locked) return;
      const r = restoreSelection();
      if (!r || closestEl(r.startContainer, ".md-cell")) return;

      let top = getTopBlock(r.startContainer);
      if (top && top.nodeType !== 1) top = wrapBareNodeInP(top);

      const hr = document.createElement("hr");
      const p = document.createElement("p");
      p.innerHTML = "<br>";

      if (
        top &&
        top.tagName?.toLowerCase() === "p" &&
        isContainerEmpty(top)
      ) {
        el.replaceChild(hr, top);
        el.insertBefore(p, hr.nextSibling);
      } else if (top) {
        el.insertBefore(hr, top.nextSibling);
        el.insertBefore(p, hr.nextSibling);
      } else {
        el.appendChild(hr);
        el.appendChild(p);
      }

      placeCaretStart(p);
      emitChange();
      emitState(true);
      ensureCaretVisible();
    };

    // ---------- Input Shortcuts (Block & Inline) ----------

    const tryBlockShortcut = (r) => {
      const cell = closestEl(r.startContainer, ".md-cell");
      if (cell) return false;

      let block = closestEl(r.startContainer, "p");
      if (!block) {
        // Also support converting a bare text node (e.g. after .fill())
        const top = getTopBlock(r.startContainer);
        if (top && top.nodeType === 3) {
          block = wrapBareNodeInP(top);
        }
      }

      // Check if user typed "[ ] " or "[] " at start of regular <ul><li>
      const regLi = !block ? closestEl(r.startContainer, "ul:not(.md-todo) > li") : null;
      if (regLi && r.collapsed && r.startContainer.nodeType === 3) {
        const pre = document.createRange();
        pre.selectNodeContents(regLi);
        pre.setEnd(r.startContainer, r.startOffset);
        const before = stripZws(pre.toString());
        const m = before.match(/^\[([ xX])?\]\s$/);
        if (m) {
          const checked = (m[1] || "").toLowerCase() === "x";
          const txtNode = r.startContainer;
          txtNode.nodeValue = txtNode.nodeValue.slice(r.startOffset);
          const list = regLi.parentElement;
          const items = [...list.children];
          const idx = items.indexOf(regLi);
          const beforeItems = items.slice(0, idx);
          const afterItems = items.slice(idx + 1);
          const todoUl = makeListElement("todo");
          const taskLi = makeListItem("todo", regLi);
          taskLi.dataset.checked = checked ? "true" : "false";
          taskLi.querySelector(".md-cb").checked = checked;
          todoUl.appendChild(taskLi);

          if (beforeItems.length === 0) {
            list.parentNode.insertBefore(todoUl, list);
            regLi.remove();
            if (afterItems.length === 0) list.remove();
          } else if (afterItems.length === 0) {
            regLi.remove();
            list.parentNode.insertBefore(todoUl, list.nextSibling);
          } else {
            const list2 = list.cloneNode(false);
            for (const a of afterItems) list2.appendChild(a);
            regLi.remove();
            list.parentNode.insertBefore(todoUl, list.nextSibling);
            list.parentNode.insertBefore(list2, todoUl.nextSibling);
          }
          mergeWithAdjacentLists(todoUl, "todo");
          placeCaretStart(taskLi.querySelector(".md-task-text"));
          return true;
        }
      }

      if (!block || !r.collapsed) return false;

      const pre = document.createRange();
      pre.selectNodeContents(block);
      pre.setEnd(r.startContainer, r.startOffset);
      // Do not trigger if there's an inline element/br before caret on this line
      const fragClone = pre.cloneContents();
      if (fragClone.querySelector("br, strong, em, u, s, code, span")) {
        return false;
      }
      const before = stripZws(pre.toString());

      const removePrefixFromRange = () => {
        const del = document.createRange();
        del.setStart(block, 0);
        del.setEnd(r.startContainer, r.startOffset);
        del.deleteContents();
      };

      // Horizontal rule: "---" (when rest of block is empty)
      if (/^--- ?$/.test(before) && stripZws(block.textContent || "").trim() === "---") {
        const hr = document.createElement("hr");
        const p = document.createElement("p");
        p.innerHTML = "<br>";
        el.replaceChild(hr, block);
        el.insertBefore(p, hr.nextSibling);
        placeCaretStart(p);
        return true;
      }

      // Checklist: "- [ ] ", "* [ ] ", "- [x] ", "[] ", "[ ] "
      const todoM = before.match(/^(?:[-*]\s+)?\[([ xX])?\]\s$/);
      if (todoM) {
        const checked = (todoM[1] || "").toLowerCase() === "x";
        removePrefixFromRange();
        const todoUl = makeListElement("todo");
        const taskLi = makeListItem("todo", block);
        taskLi.dataset.checked = checked ? "true" : "false";
        taskLi.querySelector(".md-cb").checked = checked;
        todoUl.appendChild(taskLi);
        el.replaceChild(todoUl, block);
        mergeWithAdjacentLists(todoUl, "todo");
        placeCaretStart(taskLi.querySelector(".md-task-text"));
        return true;
      }

      // Bullet list: "- " or "* "
      if (/^[-*]\s$/.test(before)) {
        removePrefixFromRange();
        const ul = makeListElement("ul");
        const li = makeListItem("ul", block);
        ul.appendChild(li);
        el.replaceChild(ul, block);
        mergeWithAdjacentLists(ul, "ul");
        placeCaretStart(li);
        return true;
      }

      // Numbered list: "1. " (or any digits + ". ")
      if (/^\d+\.\s$/.test(before)) {
        removePrefixFromRange();
        const ol = makeListElement("ol");
        const li = makeListItem("ol", block);
        ol.appendChild(li);
        el.replaceChild(ol, block);
        mergeWithAdjacentLists(ol, "ol");
        placeCaretStart(li);
        return true;
      }

      // Headings: "# ", "## ", "### "
      const hM = before.match(/^(#{1,3})\s$/);
      if (hM) {
        removePrefixFromRange();
        const h = document.createElement("h" + hM[1].length);
        while (block.firstChild) h.appendChild(block.firstChild);
        ensureSentinelBr(h);
        el.replaceChild(h, block);
        placeCaretStart(h);
        return true;
      }

      // Blockquote: "> "
      if (/^>\s$/.test(before)) {
        removePrefixFromRange();
        const bq = document.createElement("blockquote");
        while (block.firstChild) bq.appendChild(block.firstChild);
        ensureSentinelBr(bq);
        el.replaceChild(bq, block);
        placeCaretStart(bq);
        return true;
      }

      return false;
    };

    const tryInlineShortcut = (r) => {
      if (!r.collapsed || r.startContainer.nodeType !== 3) return false;
      if (closestEl(r.startContainer, "pre, code")) return false;
      const node = r.startContainer;
      const val = node.nodeValue || "";
      const off = r.startOffset;
      if (off < 3) return false;
      const ch = val[off - 1];
      if (ch !== " " && ch !== "\u00A0") return false;

      const beforeSpace = val.slice(0, off - 1);
      const patterns = [
        { tag: "strong", re: /(?:^|\s)\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*$/ },
        { tag: "s", re: /(?:^|\s)~~([^\s~](?:[^~\n]*?[^\s~])?)~~$/ },
        { tag: "code", re: /(?:^|\s)`([^`\n]+)`$/ },
        {
          tag: "em",
          re: /(?:^|[\s(\["'])\*([^\s*](?:[^*\n]*?[^\s*])?)\*$/,
          prefixKeep: true,
        },
      ];

      for (const pat of patterns) {
        const m = beforeSpace.match(pat.re);
        if (!m) continue;
        const fullMatch = m[0];
        const inner = m[1];
        const leadWs = fullMatch.match(/^[\s(\["']*/)?.[0] || "";
        const matchStart = beforeSpace.length - fullMatch.length + leadWs.length;

        const beforeText = val.slice(0, matchStart);
        const afterText = val.slice(off);

        const parent = node.parentNode;
        const frag = document.createDocumentFragment();
        if (beforeText) frag.appendChild(document.createTextNode(beforeText));
        const formatted = document.createElement(pat.tag);
        formatted.textContent = inner;
        frag.appendChild(formatted);
        const spaceNode = document.createTextNode(
          (afterText ? " " : "\u00A0") + afterText,
        );
        frag.appendChild(spaceNode);
        parent.replaceChild(frag, node);

        const nr = document.createRange();
        nr.setStart(spaceNode, 1);
        nr.collapse(true);
        setSelectionRange(nr);
        return true;
      }
      return false;
    };

    // ---------- Key Handlers (Enter, Backspace, Tab, Arrows, Shortcuts) ----------

    const insertLineBreakAtCaret = (container, r) => {
      r.deleteContents();
      const br1 = document.createElement("br");
      r.insertNode(br1);
      const after = document.createRange();
      after.setStartAfter(br1);
      after.setEnd(container, container.childNodes.length);
      const tailText = stripZws(after.toString());
      const hasAfterBr = !!after.cloneContents().querySelector("br");
      const nr = document.createRange();
      if (!tailText && !hasAfterBr) {
        const br2 = document.createElement("br");
        br1.parentNode.insertBefore(br2, br1.nextSibling);
        nr.setStartBefore(br2);
      } else {
        nr.setStartAfter(br1);
      }
      nr.collapse(true);
      setSelectionRange(nr);
    };

    const handleEnter = (e, r) => {
      // 1. Inside table cell -> <br>
      const cell = closestEl(r.startContainer, ".md-cell");
      if (cell) {
        e.preventDefault();
        insertLineBreakAtCaret(cell, r);
        const wrap = cell.closest(".md-table-wrap");
        if (wrap) positionTableControls(wrap, cell);
        emitChange();
        ensureCaretVisible();
        return;
      }

      // 2. Inside code block (<pre>) -> newline
      const pre = closestEl(r.startContainer, "pre");
      if (pre) {
        e.preventDefault();
        const code = pre.querySelector("code") || pre;
        r.deleteContents();
        const tn = document.createTextNode("\n");
        r.insertNode(tn);
        const nr = document.createRange();
        nr.setStartAfter(tn);
        nr.collapse(true);
        setSelectionRange(nr);
        emitChange();
        ensureCaretVisible();
        return;
      }

      // 3. Inside checklist item (.md-task)
      const task = closestEl(r.startContainer, ".md-task");
      if (task) {
        e.preventDefault();
        const span = task.querySelector(".md-task-text");
        if (!span) return;
        if (isContainerEmpty(span)) {
          const p = extractListItemOut(task, "p");
          placeCaretStart(p);
        } else {
          r.deleteContents();
          const tail = document.createRange();
          tail.setStart(r.startContainer, r.startOffset);
          tail.setEnd(span, span.childNodes.length);
          const frag = tail.extractContents();
          ensureSentinelBr(span);

          const newLi = makeListItem("todo", null);
          const newSpan = newLi.querySelector(".md-task-text");
          newSpan.innerHTML = "";
          newSpan.appendChild(frag);
          ensureSentinelBr(newSpan);

          task.parentNode.insertBefore(newLi, task.nextSibling);
          placeCaretStart(newSpan);
        }
        emitChange();
        emitState(true);
        ensureCaretVisible();
        return;
      }

      // 4. Inside regular list item (ul/ol > li)
      const li = closestEl(r.startContainer, "li");
      if (li) {
        e.preventDefault();
        if (isContainerEmpty(li)) {
          const p = extractListItemOut(li, "p");
          placeCaretStart(p);
        } else {
          r.deleteContents();
          const tail = document.createRange();
          tail.setStart(r.startContainer, r.startOffset);
          tail.setEnd(li, li.childNodes.length);
          const frag = tail.extractContents();
          ensureSentinelBr(li);

          const newLi = document.createElement("li");
          newLi.appendChild(frag);
          ensureSentinelBr(newLi);
          li.parentNode.insertBefore(newLi, li.nextSibling);
          placeCaretStart(newLi);
        }
        emitChange();
        emitState(true);
        ensureCaretVisible();
        return;
      }

      // 5. Inside heading (h1/h2/h3)
      const heading = closestEl(r.startContainer, "h1, h2, h3");
      if (heading) {
        e.preventDefault();
        r.deleteContents();
        const tail = document.createRange();
        tail.setStart(r.startContainer, r.startOffset);
        tail.setEnd(heading, heading.childNodes.length);
        const frag = tail.extractContents();
        ensureSentinelBr(heading);

        const p = document.createElement("p");
        p.appendChild(frag);
        ensureSentinelBr(p);
        heading.parentNode.insertBefore(p, heading.nextSibling);
        placeCaretStart(p);
        emitChange();
        emitState(true);
        ensureCaretVisible();
        return;
      }

      // 6. Inside blockquote
      const bq = closestEl(r.startContainer, "blockquote");
      if (bq) {
        e.preventDefault();
        r.deleteContents();
        const after = document.createRange();
        after.setStart(r.startContainer, r.startOffset);
        after.setEnd(bq, bq.childNodes.length);
        const hasAfterText = stripZws(after.toString()).trim() !== "";

        const before = document.createRange();
        before.setStart(bq, 0);
        before.setEnd(r.startContainer, r.startOffset);
        const beforeText = stripZws(before.toString());
        const lastLineEmpty =
          beforeText === "" || beforeText.endsWith("\n") ||
          (bq.lastChild?.nodeName === "BR" &&
            before.cloneContents().lastChild?.nodeName === "BR");

        // Also check DOM directly: if immediately preceding sibling/node in bq is <br> and nothing after caret
        let prevIsBr = false;
        if (r.startContainer === bq && r.startOffset > 0) {
          const prev = bq.childNodes[r.startOffset - 1];
          if (prev && prev.nodeName === "BR") prevIsBr = true;
        } else if (
          r.startContainer.nodeType === 3 &&
          r.startOffset === 0 &&
          r.startContainer.previousSibling?.nodeName === "BR"
        ) {
          prevIsBr = true;
        }

        if (!hasAfterText && (isContainerEmpty(bq) || lastLineEmpty || prevIsBr)) {
          // Remove trailing <br>s from bq
          while (bq.lastChild && bq.lastChild.nodeName === "BR") {
            bq.lastChild.remove();
          }
          const p = document.createElement("p");
          p.innerHTML = "<br>";
          if (isContainerEmpty(bq)) {
            bq.parentNode.replaceChild(p, bq);
          } else {
            bq.parentNode.insertBefore(p, bq.nextSibling);
          }
          placeCaretStart(p);
        } else {
          insertLineBreakAtCaret(bq, r);
        }
        emitChange();
        emitState(true);
        ensureCaretVisible();
        return;
      }

      // 7. Inside paragraph (or bare text in root)
      let pBlock = closestEl(r.startContainer, "p");
      if (!pBlock) {
        const top = getTopBlock(r.startContainer);
        if (top && top.nodeType === 3) pBlock = wrapBareNodeInP(top);
      }
      if (pBlock && !e.shiftKey) {
        // Check if --- before Enter
        if (stripZws(pBlock.textContent || "").trim() === "---") {
          e.preventDefault();
          const hr = document.createElement("hr");
          const p = document.createElement("p");
          p.innerHTML = "<br>";
          el.replaceChild(hr, pBlock);
          el.insertBefore(p, hr.nextSibling);
          placeCaretStart(p);
          emitChange();
          emitState(true);
          ensureCaretVisible();
          return;
        }
        e.preventDefault();
        r.deleteContents();
        const tail = document.createRange();
        tail.setStart(r.startContainer, r.startOffset);
        tail.setEnd(pBlock, pBlock.childNodes.length);
        const frag = tail.extractContents();
        ensureSentinelBr(pBlock);

        const nextP = document.createElement("p");
        nextP.appendChild(frag);
        ensureSentinelBr(nextP);
        pBlock.parentNode.insertBefore(nextP, pBlock.nextSibling);
        placeCaretStart(nextP);
        emitChange();
        emitState(true);
        ensureCaretVisible();
      }
    };

    const handleBackspace = (e, r) => {
      if (!r.collapsed) return;

      // Table cell: don't let Backspace escape cell
      const cell = closestEl(r.startContainer, ".md-cell");
      if (cell) {
        const off = getCaretTextOffset(cell, r);
        if (off === 0 && r.startOffset === 0) {
          // Allow deleting leading <br> if empty? No, if at very start of cell, prevent leaving cell
          const pre = document.createRange();
          pre.setStart(cell, 0);
          pre.setEnd(r.startContainer, r.startOffset);
          if (!pre.cloneContents().querySelector("br")) {
            e.preventDefault();
          }
        }
        return;
      }

      // Checklist item at offset 0 -> <p>
      const task = closestEl(r.startContainer, ".md-task");
      if (task) {
        const span = task.querySelector(".md-task-text");
        if (span && getCaretTextOffset(span, r) === 0) {
          e.preventDefault();
          const p = extractListItemOut(task, "p");
          placeCaretStart(p);
          emitChange();
          emitState(true);
          return;
        }
      }

      // Regular list item at offset 0 -> <p>
      const li = closestEl(r.startContainer, "li");
      if (li && getCaretTextOffset(li, r) === 0) {
        e.preventDefault();
        const p = extractListItemOut(li, "p");
        placeCaretStart(p);
        emitChange();
        emitState(true);
        return;
      }

      // Heading or blockquote at offset 0 -> <p>
      const hb = closestEl(r.startContainer, "h1, h2, h3, blockquote");
      if (hb && getCaretTextOffset(hb, r) === 0) {
        e.preventDefault();
        const p = document.createElement("p");
        while (hb.firstChild) p.appendChild(hb.firstChild);
        ensureSentinelBr(p);
        hb.parentNode.replaceChild(p, hb);
        placeCaretStart(p);
        emitChange();
        emitState(true);
        return;
      }

      // Pre at offset 0 when empty -> <p>
      const pre = closestEl(r.startContainer, "pre");
      if (pre && isContainerEmpty(pre)) {
        e.preventDefault();
        const p = document.createElement("p");
        p.innerHTML = "<br>";
        pre.parentNode.replaceChild(p, pre);
        placeCaretStart(p);
        emitChange();
        emitState(true);
        return;
      }

      // Paragraph at offset 0 right after a table or HR -> protect table, or delete HR
      const p = closestEl(r.startContainer, "p");
      if (p && getCaretTextOffset(p, r) === 0) {
        const prev = p.previousElementSibling;
        if (prev && prev.classList.contains("md-table-wrap")) {
          e.preventDefault();
          if (isContainerEmpty(p) && p !== el.lastElementChild) {
            p.remove();
            emitChange();
          }
          const lastCell = prev.querySelector("tbody tr:last-child td:last-child, thead tr:last-child th:last-child");
          if (lastCell) focusCell(prev, lastCell, true);
        } else if (prev && prev.tagName.toLowerCase() === "hr" && isContainerEmpty(p)) {
          e.preventDefault();
          prev.remove();
          emitChange();
        }
      }
    };

    const handleTableNav = (e, cell) => {
      const wrap = cell.closest(".md-table-wrap");
      if (!wrap) return;
      const table = wrap.querySelector("table");
      if (!table) return;

      if (e.key === "Tab") {
        e.preventDefault();
        const cells = [...wrap.querySelectorAll(".md-cell")];
        const idx = cells.indexOf(cell);
        if (!e.shiftKey) {
          if (idx === cells.length - 1) {
            tableActions(wrap, cell).addRowBelow();
            const tbody = table.querySelector("tbody");
            const lastRow = tbody?.lastElementChild;
            if (lastRow?.children[0]) focusCell(wrap, lastRow.children[0]);
          } else if (idx >= 0) {
            focusCell(wrap, cells[idx + 1]);
          }
        } else {
          if (idx > 0) focusCell(wrap, cells[idx - 1]);
        }
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const rows = [...table.rows];
        const tr = cell.parentElement;
        const rIdx = rows.indexOf(tr);
        const cIdx = Array.prototype.indexOf.call(tr.children, cell);
        const r = getSelectionRange();
        if (!r || !r.collapsed) return;

        if (e.key === "ArrowUp") {
          // Only move to row above if caret is on first line of cell
          const pre = document.createRange();
          pre.setStart(cell, 0);
          pre.setEnd(r.startContainer, r.startOffset);
          if (!pre.cloneContents().querySelector("br")) {
            if (rIdx > 0) {
              e.preventDefault();
              const target = rows[rIdx - 1].children[cIdx];
              if (target) focusCell(wrap, target, true);
            } else if (wrap.previousElementSibling) {
              e.preventDefault();
              deselectTable();
              el.focus({ preventScroll: true });
              const nr = document.createRange();
              nr.selectNodeContents(wrap.previousElementSibling);
              nr.collapse(false);
              setSelectionRange(nr);
            }
          }
        } else if (e.key === "ArrowDown") {
          // Only move to row below if caret is on last line of cell
          const post = document.createRange();
          post.setStart(r.startContainer, r.startOffset);
          post.setEnd(cell, cell.childNodes.length);
          const frag = post.cloneContents();
          // Ignore trailing sentinel <br>
          const brs = frag.querySelectorAll("br");
          const hasLineAfter =
            brs.length > 1 ||
            (brs.length === 1 &&
              brs[0].nextSibling &&
              stripZws(brs[0].nextSibling.textContent || "") !== "");
          if (!hasLineAfter) {
            if (rIdx >= 0 && rIdx < rows.length - 1) {
              e.preventDefault();
              const target = rows[rIdx + 1].children[cIdx];
              if (target) focusCell(wrap, target, false);
            } else if (wrap.nextElementSibling) {
              e.preventDefault();
              deselectTable();
              el.focus({ preventScroll: true });
              placeCaretStart(wrap.nextElementSibling);
            }
          }
        }
      }
    };

    // ---------- Event Wiring ----------

    on(el, "keydown", (e) => {
      if (locked) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "b" && !e.shiftKey) {
          e.preventDefault();
          toggleInline("bold");
          return;
        }
        if (k === "i" && !e.shiftKey) {
          e.preventDefault();
          toggleInline("italic");
          return;
        }
        if (k === "u" && !e.shiftKey) {
          e.preventDefault();
          toggleInline("underline");
          return;
        }
        if (k === "x" && e.shiftKey) {
          e.preventDefault();
          toggleInline("strike");
          return;
        }
        if (k === "e" && !e.shiftKey) {
          e.preventDefault();
          toggleInline("code");
          return;
        }
      }

      const r = getSelectionRange();
      if (!r) return;

      const cell = closestEl(r.startContainer, ".md-cell");
      if (cell && (e.key === "Tab" || e.key === "ArrowUp" || e.key === "ArrowDown")) {
        handleTableNav(e, cell);
        return;
      }

      if (e.key === "Enter") {
        handleEnter(e, r);
        return;
      }

      if (e.key === "Backspace") {
        handleBackspace(e, r);
        return;
      }
    });

    on(el, "input", (e) => {
      if (locked) return;
      const r = getSelectionRange();
      if (r && r.startContainer.nodeType === 3) {
        cleanZwsInTextNode(r.startContainer);
      }

      const curRange = getSelectionRange();
      // Only run auto-shortcuts on direct typing, not multi-line programmatic .fill()
      const isMultiLine =
        curRange &&
        curRange.startContainer.nodeType === 3 &&
        (curRange.startContainer.nodeValue || "").includes("\n");
      if (curRange && !isMultiLine) {
        if (!tryBlockShortcut(curRange)) {
          const r2 = getSelectionRange();
          if (r2) tryInlineShortcut(r2);
        }
      }

      // If user deleted everything in interactive mode, restore <p><br></p> on delete
      if (
        e?.inputType?.startsWith("delete") &&
        (!el.firstChild ||
          (el.childNodes.length === 1 && el.firstChild.nodeName === "BR"))
      ) {
        el.innerHTML = "<p><br></p>";
        placeCaretStart(el.firstElementChild);
      }

      ensureTrailingParagraphAfterTable();

      const cell = curRange ? closestEl(curRange.startContainer, ".md-cell") : null;
      if (cell) {
        const wrap = cell.closest(".md-table-wrap");
        if (wrap) positionTableControls(wrap, cell);
      }

      const rFinal = getSelectionRange();
      if (rFinal) savedRange = rFinal.cloneRange();

      emitChange();
      emitState();
      ensureCaretVisible();
    });

    on(el, "paste", (e) => {
      if (locked) {
        e.preventDefault();
        return;
      }
      const text = e.clipboardData?.getData("text/plain");
      if (text == null) return;
      e.preventDefault();

      const r = restoreSelection();
      if (!r) return;
      r.deleteContents();

      const cell = closestEl(r.startContainer, ".md-cell");
      const pre = closestEl(r.startContainer, "pre");

      if (pre) {
        const tn = document.createTextNode(text.replace(/\r\n?/g, "\n"));
        r.insertNode(tn);
        const nr = document.createRange();
        nr.setStartAfter(tn);
        nr.collapse(true);
        setSelectionRange(nr);
      } else if (cell) {
        const parts = text.replace(/\r\n?/g, "\n").split("\n");
        const frag = document.createDocumentFragment();
        let lastNode = null;
        for (let k = 0; k < parts.length; k++) {
          if (k > 0) {
            lastNode = document.createElement("br");
            frag.appendChild(lastNode);
          }
          if (parts[k]) {
            lastNode = document.createTextNode(parts[k]);
            frag.appendChild(lastNode);
          }
        }
        r.insertNode(frag);
        if (lastNode) {
          const nr = document.createRange();
          nr.setStartAfter(lastNode);
          nr.collapse(true);
          setSelectionRange(nr);
        }
        const wrap = cell.closest(".md-table-wrap");
        if (wrap) positionTableControls(wrap, cell);
      } else {
        const normalized = text.replace(/\r\n?/g, "\n");
        const block = closestEl(r.startContainer, "p");
        if (
          normalized.includes("\n") &&
          block &&
          isContainerEmpty(block)
        ) {
          const tmp = document.createElement("div");
          tmp.innerHTML = mdToHtml(normalized);
          const inserted = [...tmp.children];
          for (const node of inserted) {
            el.insertBefore(node, block);
          }
          block.remove();
          applyLockedToContents();
          const last = inserted[inserted.length - 1];
          if (last) {
            const nr = document.createRange();
            nr.selectNodeContents(last);
            nr.collapse(false);
            setSelectionRange(nr);
          }
        } else if (normalized.includes("\n")) {
          const lines = normalized.split("\n");
          const top = getTopBlock(r.startContainer);
          const tn = document.createTextNode(lines[0]);
          r.insertNode(tn);
          let anchor = top;
          for (let k = 1; k < lines.length; k++) {
            const p = document.createElement("p");
            if (lines[k]) p.textContent = lines[k];
            else p.innerHTML = "<br>";
            el.insertBefore(p, anchor ? anchor.nextSibling : null);
            anchor = p;
          }
          if (anchor) {
            const nr = document.createRange();
            nr.selectNodeContents(anchor);
            nr.collapse(false);
            setSelectionRange(nr);
          }
        } else {
          const tn = document.createTextNode(normalized);
          r.insertNode(tn);
          const nr = document.createRange();
          nr.setStartAfter(tn);
          nr.collapse(true);
          setSelectionRange(nr);
        }
      }

      ensureTrailingParagraphAfterTable();
      emitChange();
      emitState(true);
      ensureCaretVisible();
    });

    // Checkbox toggling & table control buttons
    on(el, "change", (e) => {
      const cb = e.target.closest?.(".md-cb");
      if (!cb) return;
      const task = cb.closest(".md-task");
      if (!task) return;
      if (locked) {
        cb.checked = task.dataset.checked === "true";
        return;
      }
      task.dataset.checked = cb.checked ? "true" : "false";
      emitChange();
      emitState(true);
    });

    on(el, "mousedown", (e) => {
      const btn = e.target.closest?.(".tbl-add, .tbl-more");
      if (btn) {
        e.preventDefault();
      }
    });

    on(el, "click", (e) => {
      const addBtn = e.target.closest?.(".tbl-add");
      if (addBtn) {
        e.preventDefault();
        e.stopPropagation();
        const wrap = addBtn.closest(".md-table-wrap");
        const cell =
          (activeCell && wrap.contains(activeCell) && activeCell) ||
          wrap.querySelector(".md-cell");
        if (!wrap || !cell) return;
        const acts = tableActions(wrap, cell);
        if (addBtn.classList.contains("tbl-add-top")) acts.addRowAbove();
        else if (addBtn.classList.contains("tbl-add-bottom")) acts.addRowBelow();
        else if (addBtn.classList.contains("tbl-add-left")) acts.addColLeft();
        else if (addBtn.classList.contains("tbl-add-right")) acts.addColRight();
        return;
      }

      const moreBtn = e.target.closest?.(".tbl-more");
      if (moreBtn) {
        e.preventDefault();
        e.stopPropagation();
        const wrap = moreBtn.closest(".md-table-wrap");
        const cell =
          (activeCell && wrap.contains(activeCell) && activeCell) ||
          wrap.querySelector(".md-cell");
        if (wrap && cell && typeof opts.onTableMenu === "function") {
          opts.onTableMenu(moreBtn, tableActions(wrap, cell));
        }
        return;
      }

      const cell = e.target.closest?.(".md-cell");
      if (cell) {
        const wrap = cell.closest(".md-table-wrap");
        if (wrap) selectTable(wrap, cell);
      } else if (!e.target.closest?.(".md-table-wrap")) {
        deselectTable();
      }
    });

    on(el, "focusin", (e) => {
      const cell = e.target.closest?.(".md-cell");
      if (cell) {
        const wrap = cell.closest(".md-table-wrap");
        if (wrap) selectTable(wrap, cell);
      } else if (!e.target.closest?.(".md-table-wrap")) {
        deselectTable();
      }
      if (!locked && el.childNodes.length === 0) {
        el.innerHTML = "<p><br></p>";
        placeCaretStart(el.firstElementChild);
      }
      ensureCaretVisible();
      clearTimeout(caretTimer);
      caretTimer = setTimeout(() => ensureCaretVisible(), 60);
    });

    on(el, "focus", () => {
      ensureCaretVisible();
      clearTimeout(caretTimer);
      caretTimer = setTimeout(() => ensureCaretVisible(), 60);
    });

    on(el, "keyup", () => {
      const r = getSelectionRange();
      if (r) savedRange = r.cloneRange();
      if (activeTableWrap && activeCell && activeTableWrap.contains(activeCell)) {
        positionTableControls(activeTableWrap, activeCell);
      }
      emitState();
      ensureCaretVisible();
    });

    on(el, "mouseup", () => {
      const r = getSelectionRange();
      if (r) savedRange = r.cloneRange();
      emitState();
    });

    on(el, "touchend", () => {
      const r = getSelectionRange();
      if (r) savedRange = r.cloneRange();
      emitState();
    });

    // Horizontal table scroll keeps + buttons positioned cleanly
    on(
      el,
      "scroll",
      (e) => {
        if (
          activeTableWrap &&
          activeCell &&
          e.target.classList?.contains("md-table-scroll") &&
          activeTableWrap.contains(e.target)
        ) {
          positionTableControls(activeTableWrap, activeCell);
        }
      },
      true,
    );

    if (typeof document !== "undefined") {
      on(document, "selectionchange", () => {
        const r = getSelectionRange();
        if (r) {
          savedRange = r.cloneRange();
          const cell = closestEl(r.startContainer, ".md-cell");
          if (cell) {
            const wrap = cell.closest(".md-table-wrap");
            if (wrap && (wrap !== activeTableWrap || cell !== activeCell)) {
              selectTable(wrap, cell);
            }
          }
          emitState();
        }
      });

      on(
        document,
        "mousedown",
        (e) => {
          if (!activeTableWrap) return;
          if (
            e.target.closest?.(
              ".md-table-wrap, .editor-dock, #editorDock, #fmtPopover, .tbl-menu, [data-table-menu]",
            )
          ) {
            return;
          }
          deselectTable();
        },
        true,
      );
    }

    if (typeof window !== "undefined") {
      on(window, "resize", () => {
        if (
          activeTableWrap &&
          activeCell &&
          activeTableWrap.contains(activeCell)
        ) {
          positionTableControls(activeTableWrap, activeCell);
        }
      });
    }

    renderMarkdown(initialMd);

    return {
      getMarkdown: () => htmlToMd(el),
      setMarkdown: (md) => renderMarkdown(md),
      setLocked: (nextLocked) => {
        locked = !!nextLocked;
        setClass();
        applyLockedToContents();
        if (locked) deselectTable();
        emitState(true);
      },
      focus: () => {
        el.focus();
        restoreSelection();
      },
      toggleInline,
      setBlock,
      setSize,
      insertList,
      insertTable,
      insertHr,
      getState,
      deselectTable,
      positionTableControls,
      ensureCaretVisible,
      destroy: () => {
        clearTimeout(caretTimer);
        deselectTable();
        while (cleanups.length) {
          const fn = cleanups.pop();
          fn();
        }
      },
    };
  }

  return {
    mdToHtml,
    htmlToMd,
    stripMarkdown,
    mount,
  };
})();

if (typeof window !== "undefined") window.mdEditor = mdEditor;
if (typeof module !== "undefined" && module.exports) module.exports = mdEditor;
