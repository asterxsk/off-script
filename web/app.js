"use strict";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog"),
  android = !!window.Droid,
  desktop = location.port === "39764",
  native = android || desktop;
const [token, initial] = location.hash.slice(1).split(":"),
  requests = new Map(),
  actions = new Map();
let seq = 0,
  db,
  note,
  tab = "notes",
  screen = "home",
  filter = "All notes",
  toastId,
  recording,
  models = [],
  job = {},
  downloading = {},
  saving = Promise.resolve(),
  playerUrl,
  activeEd = null,
  activePopover = null,
  modalBackdropDown = false;
const now = () => Date.now(),
  uid = () =>
    crypto.randomUUID?.() ||
    now().toString(36) + Math.random().toString(36).slice(2);
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (name, size = 20) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (icons[name] || "") +
  "</svg>";
function click(fn) {
  const k = String(++seq);
  actions.set(k, fn);
  return 'data-act="' + k + '"';
}
function btn(label, i, fn, cls = "", title = label) {
  return (
    '<button type="button" class="' +
    cls +
    '" ' +
    click(fn) +
    ' aria-label="' +
    esc(title) +
    '">' +
    (i ? icon(i, cls.includes("sm") ? 16 : 20) : "") +
    esc(label) +
    "</button>"
  );
}
const ib = (title, i, fn, cls = "") => btn("", i, fn, "icon " + cls, title),
  field = (id, label, value = "", type = "text", extra = "") =>
    "<label>" +
    esc(label) +
    '<input id="' +
    id +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    extra +
    "></label>";
function toast(msg) {
  clearTimeout(toastId);
  const t = $("#toast");
  (modal.open ? modal : document.body).append(t);
  t.textContent = msg;
  toastId = setTimeout(() => (t.textContent = ""), 4200);
}
function report(e) {
  if (e.message === "Canceled") return;
  toast(e.message || String(e));
}
window.addEventListener("unhandledrejection", (e) => {
  report(e.reason);
  console.error(e.reason);
});
new MutationObserver((list) => {
  for (let r of list)
    for (let node of r.removedNodes)
      if (node.nodeType === 1 && !node.isConnected) {
        actions.delete(node.dataset.act);
        for (let e of node.querySelectorAll("[data-act]"))
          actions.delete(e.dataset.act);
      }
}).observe(document.body, { subtree: true, childList: true });
document.addEventListener("click", async (e) => {
  let el = e.target.closest("[data-act]");
  if (!el || el.disabled || el.dataset.busy) return;
  let fn = actions.get(el.dataset.act);
  if (!fn) return;
  el.dataset.busy = 1;
  try {
    await fn(el);
  } catch (err) {
    report(err);
  } finally {
    delete el.dataset.busy;
  }
});
function closePopovers() {
  activePopover = null;
  let pop = $("#fmtPopover");
  if (pop) {
    pop.hidden = true;
    pop.innerHTML = "";
  }
  document
    .querySelectorAll(".fmt-btn.open, .tbl-more.open")
    .forEach((b) => b.classList.remove("open"));
}
document.addEventListener("pointerdown", (e) => {
  if (
    activePopover &&
    !e.target.closest("#fmtPopover, .fmt-btn[data-fmt], .tbl-more")
  )
    closePopovers();
  let cityInput = $("#city"),
    cityList = $("#cityList");
  if (
    cityInput &&
    cityList &&
    cityList.innerHTML &&
    !e.target.closest("#city, #cityList")
  ) {
    cityList.innerHTML = "";
    cityInput.setAttribute("aria-expanded", "false");
  }
});
function syncViewport() {
  const vv = window.visualViewport;
  const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
  document.documentElement.style.setProperty(
    "--kb-offset",
    Math.round(kb) + "px",
  );
  if (activeEd) activeEd.ensureCaretVisible(false);
}
window.onImeChange = (imeDp) => {
  syncViewport();
  if (Number(imeDp) > 0 && activeEd) {
    requestAnimationFrame(() => activeEd?.ensureCaretVisible(false));
    setTimeout(() => activeEd?.ensureCaretVisible(false), 120);
  }
};
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncViewport);
  window.visualViewport.addEventListener("scroll", syncViewport);
}
window.addEventListener("resize", syncViewport);
function hide() {
  closePopovers();
  document.body.append($("#toast"));
  modal.close();
  document.body.classList.remove("sheet-open");
  modal.innerHTML = "";
  modal.onkeydown = null;
  modalBackdropDown = false;
}
modal.addEventListener("cancel", (e) => {
  e.preventDefault();
  hide();
});
const outsideModal = (e) => {
  const r = modal.getBoundingClientRect();
  return (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  );
};
modal.addEventListener("pointerdown", (e) => {
  modalBackdropDown = modal.open && e.target === modal && outsideModal(e);
});
modal.addEventListener("click", (e) => {
  if (
    modalBackdropDown &&
    modal.open &&
    e.target === modal &&
    e.detail !== 0 &&
    outsideModal(e)
  )
    hide();
  modalBackdropDown = false;
});
function dialog(title, body) {
  closePopovers();
  document.body.append($("#toast"));
  modal.innerHTML =
    '<div class="bar"><h2 id="heading">' +
    esc(title) +
    "</h2>" +
    ib("Close", "x", hide) +
    '</div><div class="stack">' +
    body +
    "</div>";
  if (!modal.open) modal.showModal();
  document.body.classList.add("sheet-open");
  modal.scrollTop = 0;
}
function confirmAction(title, description, label, fn) {
  dialog(
    title,
    "<p>" +
      esc(description) +
      "</p>" +
      btn(
        label,
        null,
        async () => {
          hide();
          await fn();
        },
        "primary",
      ) +
      btn("Cancel", null, hide, "secondary"),
  );
}
window.receive = (n, r) => {
  requests.get(n)?.(r);
  requests.delete(n);
};
async function api(cmd, data = {}, body) {
  let q = { cmd, ...data },
    r;
  if (android)
    r = await new Promise((resolve) => {
      let n = ++seq;
      requests.set(n, resolve);
      Droid.request(n, JSON.stringify(q));
    });
  else if (desktop) {
    let res = await fetch("/api", {
      method: "POST",
      headers: {
        "X-Offscript": token,
        ...(body ? { "X-Meta": JSON.stringify(q) } : {}),
      },
      body: body || JSON.stringify(q),
    });
    if (!res.ok) throw Error("Reopen Off Script from the launcher.");
    r = await res.json();
  } else if (cmd === "save") {
    localStorage.setItem("offscript", JSON.stringify(q.state));
    return;
  } else if (cmd === "read")
    return JSON.parse(localStorage.getItem("offscript") || "null");
  else if (cmd === "status") return [];
  else if (cmd === "remove") return cacheAudio(data.id, null);
  else if (cmd === "resolve") return possible(data.local, data.zone);
  else throw Error("Open the native app for this feature.");
  if (r.error) throw Error(r.error);
  return r.value;
}
function save() {
  const state = structuredClone(db);
  saving = saving.catch(() => {}).then(() => api("save", { state }));
  saving.catch((e) => report(Error("Could not save locally. " + e.message)));
  return saving;
}
function base(mode, title = "", body = "") {
  return {
    id: uid(),
    mode,
    title,
    body,
    created: now(),
    updated: now(),
    clips: [],
    raw: [],
    tasks: [],
    anchors: {},
    ignored: [],
    plan: {},
    clean: {},
  };
}
function starter() {
  let guide = base(
    "note",
    "Welcome to Off Script",
    "Off Script keeps your voice recordings, formatted notes, and reminders completely private and stored on this device. Start writing right away or tap the Record button at the bottom whenever an idea strikes.\n\n- [ ] Tap the bottom Record button to capture audio immediately, or pick a homepage preset\n- [ ] Style notes with headings, italics, text sizes, lists, and expandable tables from the bottom toolbar\n- [ ] Write a phrase like “I’ll send the draft tomorrow at 2 PM” to review a smart reminder\n- [ ] Open Settings to install offline models for on-device transcription and note formatting\n- [ ] Copy or export any note as clean Markdown from the options menu",
  );
  return {
    notes: [{ ...guide, example: true }],
    alerts: [],
    routines: {},
    retain: false,
  };
}
const plainText = (s) =>
  typeof mdEditor !== "undefined" ? mdEditor.stripMarkdown(s || "") : s || "";
const nameOf = (n) =>
  n.title ||
  plainText(n.body)
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean)
    ?.slice(0, 60) ||
  { idea: "Quick idea", meeting: "Meeting", note: "Untitled note" }[n.mode];
const modes = { idea: "Quick idea", meeting: "Meeting", note: "Note" },
  typeIcon = { idea: "lightbulb", meeting: "users-round", note: "file-text" };
function navigation() {
  let links = [
    ["home", "notebook", "Notes"],
    ["alerts", "bell", "Reminders"],
    ["settings", "settings", "Settings"],
  ];
  const linksHtml = () =>
    links
      .map(([k, i, label]) =>
        btn(label, i, () => go(k), screen === k ? "active" : ""),
      )
      .join("");
  $("aside").innerHTML =
    brand +
    '<button aria-label="Search" class="search" ' +
    click(search) +
    ">" +
    icon("search", 18) +
    " Search <kbd>Ctrl K</kbd></button>" +
    linksHtml() +
    '<div class="space"></div>' +
    btn("Offline models", "hard-drive", setup) +
    "<small>" +
    icon("lock", 16) +
    "Stored on this device</small>";
  $("nav").innerHTML = note
    ? ""
    : '<div class="nav-pill">' +
      linksHtml() +
      "</div>" +
      (screen === "home"
        ? '<button type="button" class="fab-record" ' +
          click(() => record("note")) +
          ' aria-label="Record">' +
          icon("mic", 22) +
          "</button>"
        : "");
  for (const link of document.querySelectorAll("nav .active, aside .active"))
    link.setAttribute("aria-current", "page");
}
function go(s = "home") {
  if (recording) return toast("Stop recording to leave this note.");
  closePopovers();
  if (activeEd) {
    activeEd.destroy();
    activeEd = null;
  }
  hide();
  note = null;
  screen = s;
  navigation();
  scrollTo(0, 0);
  ({ home, alerts, settings })[s]();
}
function entry(n, menu = true) {
  let plain = plainText(n.body);
  let snippet =
    n.plan.summary ||
    (n.title ? plain : plain.split("\n").slice(1).join(" ")) ||
    n.raw[0]?.text ||
    (n.clips.length ? "Recording saved" : "No content yet");
  return (
    '<div class="entry"><button ' +
    click(() => edit(n)) +
    '><span class="tile ' +
    n.mode +
    '">' +
    icon(typeIcon[n.mode], 22) +
    '</span><span class="fill"><span class="title">' +
    (n.pin ? icon("pin", 13) + " " : "") +
    esc(nameOf(n)) +
    '</span><span class="snippet">' +
    esc(snippet) +
    "</span></span><small>" +
    esc(
      n.example
        ? "Welcome"
        : new Date(n.updated).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
    ) +
    "</small></button>" +
    (menu ? ib("Options for " + nameOf(n), "ellipsis", () => options(n)) : "") +
    "</div>"
  );
}
function home() {
  const add = () =>
    btn("New note", "pen-line", () => edit(base("note"), true), "primary");
  const capture = (mode) =>
    '<button aria-label="' +
    modes[mode] +
    '" ' +
    click(() => record(mode)) +
    ' class="capture ' +
    mode +
    '"><b>' +
    modes[mode] +
    "</b>" +
    art[mode] +
    '<span class="round">' +
    icon(typeIcon[mode], 20) +
    "</span></button>";
  let rows = db.notes
    .filter(
      (n) =>
        filter === "All notes" ||
        (filter === "Pinned" && n.pin) ||
        modes[n.mode] === filter,
    )
    .sort(
      (a, b) =>
        +!!b.pin - !!a.pin ||
        +!!a.example - !!b.example ||
        b.updated - a.updated,
    );
  let examples = rows.filter((n) => n.example),
    real = rows.filter((n) => !n.example);
  let group = (arr) =>
    '<div class="collection">' + arr.map((n) => entry(n)).join("") + "</div>";
  let count = db.alerts.filter(
    (a) => a.status === "saved" && a.due <= now(),
  ).length;
  main.innerHTML =
    '<div class="mobile bar">' +
    brand +
    ib("Search", "search", search) +
    '</div><div class="desktop bar"><h1>Notes</h1>' +
    add() +
    '</div><div id="update-offer"></div><div class="launch">' +
    capture("idea") +
    capture("meeting") +
    '</div><div class="mobile">' +
    add().replace("primary", "primary wide") +
    "</div>" +
    (count
      ? btn(
          count + " overdue reminder" + (count > 1 ? "s" : ""),
          "bell",
          () => go("alerts"),
          "secondary wide",
        )
      : "") +
    '<div class="bar section"><h2>' +
    (real.length
      ? "Recent notes"
      : examples.length
        ? "Get started"
        : "Recent notes") +
    '</h2><button class="subtle" ' +
    click(filters) +
    ">" +
    filter +
    icon("chevron-down", 15) +
    "</button></div>" +
    (real.length ? group(real) : "") +
    (examples.length
      ? (real.length ? '<h2 class="section">Welcome</h2>' : "") + group(examples)
      : "") +
    (!rows.length
      ? empty(
          "notebook",
          "Nothing here yet",
          filter === "All notes"
            ? "Your first note will appear here."
            : "Try a different filter.",
        )
      : "") +
    btn("Record", "mic", () => record("note"), "fab-home desktop", "Record");
  if (android) refreshUpdateUI();
}
const empty = (i, t, d) =>
  '<div class="empty">' +
  icon(i, 35) +
  "<h2>" +
  t +
  "</h2><p>" +
  d +
  "</p></div>";
function filters() {
  dialog(
    "Show notes",
    ["All notes", "Pinned", "Quick idea", "Meeting", "Note"]
      .map((v) =>
        btn(v, filter === v ? "check" : "", () => {
          filter = v;
          go();
        }),
      )
      .join(""),
  );
}
function search() {
  if (recording) return;
  dialog(
    "Search notes",
    '<input type="search" id="query" placeholder="Search titles, notes and transcripts…"><div id="results"></div>',
  );
  let q = $("#query");
  q.focus();
  q.oninput = () => {
    $("#results").innerHTML =
      db.notes
        .filter((n) =>
          [
            nameOf(n),
            n.body,
            plainText(n.body),
            n.plan.summary,
            ...n.raw.map((r) => r.text),
            ...n.tasks.map((t) => t.text),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q.value.toLowerCase()),
        )
        .map((n) => entry(n, false))
        .join("") || "<p>No matching notes.</p>";
  };
  q.oninput();
}
function markdown(n) {
  let p = n.plan;
  return [
    "# " + nameOf(n),
    n.body,
    p.summary,
    ...["decisions", "tasks", "later", "questions"].map((k) => {
      let rows = k === "tasks" ? n.tasks : p[k];
      return rows?.length
        ? "## " +
            k[0].toUpperCase() +
            k.slice(1) +
            "\n" +
            rows
              .map(
                (x) =>
                  "- " +
                  (k === "tasks" ? "[" + (x.done ? "x" : " ") + "] " : "") +
                  x.text,
              )
              .join("\n")
        : "";
    }),
    p.experiment ? "## Worth trying\n" + p.experiment : "",
    n.raw.length
      ? "## Transcript\n" + n.raw.map((r, i) => n.clean[i] || r.text).join("\n")
      : "",
    Object.keys(n.clean).length
      ? "## Original words\n" + n.raw.map((r) => r.text).join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
async function output(name, text, mime = "text/markdown") {
  if (android) return api("export", { name, text, mime });
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function options(n) {
  if (job[n.id])
    return toast("Wait for processing to finish before changing this note.");
  dialog(
    nameOf(n),
    btn(n.pin ? "Unpin" : "Pin to top", n.pin ? "pin-off" : "pin", () => {
      n.pin = !n.pin;
      save();
      hide();
      if (!note) home();
    }) +
      btn("Copy Markdown", "copy", async () => {
        if (android) await api("copy", { text: markdown(n) });
        else await navigator.clipboard.writeText(markdown(n));
        hide();
        toast("Copied");
      }) +
      btn("Export Markdown", "file-down", async () => {
        await output(
          nameOf(n).replace(/[^\p{L}\p{N} ._-]/gu, "") + ".md",
          markdown(n),
        );
        hide();
      }) +
      btn(
        n.lock ? "Unlock text" : "Lock text",
        n.lock ? "lock-open" : "lock",
        () => {
          n.lock = !n.lock;
          save();
          hide();
          if (note) editor();
        },
      ) +
      btn(
        "Delete note",
        "trash-2",
        () =>
          confirmAction(
            "Delete note?",
            "This removes the note and local recordings. Existing reminders and calendar events will stay.",
            "Delete note",
            async () => {
              db.notes = db.notes.filter((x) => x !== n);
              await save();
              for (let c of n.clips) await api("remove", { id: c.id });
              go();
            },
          ),
        "danger",
      ),
  );
}
function changed(n) {
  if (!db.notes.includes(n)) db.notes.unshift(n);
  n.updated = now();
  n.example = false;
  save();
}
function edit(n, focus = false) {
  if (recording && note !== n) return;
  closePopovers();
  hide();
  note = n;
  screen = "home";
  tab = "notes";
  navigation();
  editor();
  scrollTo(0, 0);
  if (focus) activeEd ? activeEd.focus() : $("#body")?.focus({preventScroll:true});
}
const blockLabels = {
  p: "Normal",
  h1: "H1",
  h2: "H2",
  h3: "H3",
  blockquote: "Quote",
  pre: "Code",
};
function updateFmtState(st) {
  if (!st) return;
  let lbl = $("#fmtTypeLabel");
  if (lbl) lbl.textContent = blockLabels[st.block] || "Normal";
  for (let k of ["bold", "italic", "underline", "strike", "code"]) {
    let b = document.querySelector('.fmt-btn[data-fmt="' + k + '"]');
    if (b) b.setAttribute("aria-pressed", String(!!st[k]));
  }
  let szBtn = document.querySelector('.fmt-btn[data-fmt="size"]');
  if (szBtn)
    szBtn.setAttribute("aria-pressed", String(st.size && st.size !== "md"));
}
function openFmtPopover(kind, anchorEl, items) {
  if (activePopover === kind) {
    closePopovers();
    return;
  }
  closePopovers();
  let pop = $("#fmtPopover");
  if (!pop || !anchorEl) return;
  activePopover = kind;
  anchorEl.classList.add("open");
  pop.innerHTML =
    '<div class="fmt-menu">' +
    items
      .map(
        (it) =>
          '<button type="button" class="fmt-opt ' +
          (it.cls || "") +
          (it.active ? " on" : "") +
          '" ' +
          click(() => {
            closePopovers();
            it.fn();
          }) +
          ' aria-label="' +
          esc(it.label) +
          '">' +
          (it.icon ? icon(it.icon, 17) : "") +
          '<span class="fill ' +
          (it.textCls || "") +
          '">' +
          esc(it.label) +
          "</span>" +
          (it.active ? icon("check", 15) : "") +
          "</button>",
      )
      .join("") +
    "</div>";
  pop.hidden = false;
  let r = anchorEl.getBoundingClientRect(),
    pw = pop.offsetWidth,
    ph = pop.offsetHeight,
    vw = window.visualViewport ? window.visualViewport.width : window.innerWidth,
    vh = window.visualViewport
      ? window.visualViewport.height
      : window.innerHeight;
  let left = Math.max(12, Math.min(vw - pw - 12, r.left + r.width / 2 - pw / 2));
  let top = r.top - ph - 10;
  if (top < 12) top = Math.min(vh - ph - 12, r.bottom + 10);
  pop.style.left = Math.round(left) + "px";
  pop.style.top = Math.max(12, Math.round(top)) + "px";
}
function editor() {
  const n = note;
  if (!n) return;
  closePopovers();
  if (activeEd) {
    activeEd.destroy();
    activeEd = null;
  }
  const rec = !!recording;
  const fmtBtn = (k, label, ic, fn, extra = "", text = "") =>
    '<button type="button" class="fmt-btn ' +
    extra +
    '" data-fmt="' +
    k +
    '" aria-label="' +
    esc(label) +
    '" ' +
    click(fn) +
    ">" +
    (ic ? icon(ic, 17) : "") +
    text +
    "</button>";
  const dockHtml = rec
    ? '<div id="editorDock" class="editor-dock recording-dock"><div class="record"><b class="timer" id="duration">00:00</b><div class="wave fill">' +
      Array(36).fill("<i></i>").join("") +
      "</div>" +
      ib("Pause", "pause", pause, "pauser") +
      btn("Stop", "square", stop, "stop") +
      "</div></div>"
    : '<div id="editorDock" class="editor-dock">' +
      (tab === "notes" && !n.lock
        ? '<div class="fmt-bar" role="toolbar" aria-label="Formatting">' +
          '<div class="fmt-scroll">' +
          fmtBtn(
            "type",
            "Text type",
            "",
            (el) => {
              let st = activeEd?.getState() || { block: "p" };
              openFmtPopover("type", el, [
                {
                  label: "Normal",
                  icon: "pilcrow",
                  active: st.block === "p",
                  fn: () => activeEd?.setBlock("p"),
                },
                {
                  label: "Heading 1",
                  textCls: "opt-h1",
                  active: st.block === "h1",
                  fn: () => activeEd?.setBlock("h1"),
                },
                {
                  label: "Heading 2",
                  textCls: "opt-h2",
                  active: st.block === "h2",
                  fn: () => activeEd?.setBlock("h2"),
                },
                {
                  label: "Heading 3",
                  textCls: "opt-h3",
                  active: st.block === "h3",
                  fn: () => activeEd?.setBlock("h3"),
                },
                {
                  label: "Quote",
                  icon: "quote",
                  active: st.block === "blockquote",
                  fn: () => activeEd?.setBlock("blockquote"),
                },
                {
                  label: "Code block",
                  icon: "code",
                  active: st.block === "pre",
                  fn: () => activeEd?.setBlock("pre"),
                },
              ]);
            },
            "fmt-type",
            '<span id="fmtTypeLabel">Normal</span>' + icon("chevron-down", 14),
          ) +
          fmtBtn(
            "size",
            "Text size",
            "a-large-small",
            (el) => {
              let st = activeEd?.getState() || { size: "md" };
              openFmtPopover("size", el, [
                {
                  label: "Small",
                  textCls: "opt-sm",
                  active: st.size === "sm",
                  fn: () => activeEd?.setSize("sm"),
                },
                {
                  label: "Normal",
                  active: !st.size || st.size === "md",
                  fn: () => activeEd?.setSize("md"),
                },
                {
                  label: "Large",
                  textCls: "opt-lg",
                  active: st.size === "lg",
                  fn: () => activeEd?.setSize("lg"),
                },
                {
                  label: "Extra large",
                  textCls: "opt-xl",
                  active: st.size === "xl",
                  fn: () => activeEd?.setSize("xl"),
                },
              ]);
            },
            "fmt-size",
          ) +
          '<span class="fmt-sep" aria-hidden="true"></span>' +
          fmtBtn("bold", "Bold", "bold", () => activeEd?.toggleInline("bold")) +
          fmtBtn("italic", "Italic", "italic", () =>
            activeEd?.toggleInline("italic"),
          ) +
          fmtBtn("underline", "Underline", "underline", () =>
            activeEd?.toggleInline("underline"),
          ) +
          fmtBtn("strike", "Strikethrough", "strikethrough", () =>
            activeEd?.toggleInline("strike"),
          ) +
          fmtBtn("code", "Inline code", "code", () =>
            activeEd?.toggleInline("code"),
          ) +
          '</div><span class="fmt-sep" aria-hidden="true"></span>' +
          fmtBtn(
            "add",
            "Insert list or table",
            "plus",
            (el) => {
              openFmtPopover("add", el, [
                {
                  label: "Checklist",
                  icon: "list-checks",
                  fn: () => activeEd?.insertList("todo"),
                },
                {
                  label: "Bullet list",
                  icon: "list",
                  fn: () => activeEd?.insertList("ul"),
                },
                {
                  label: "Numbered list",
                  icon: "list-ordered",
                  fn: () => activeEd?.insertList("ol"),
                },
                {
                  label: "Table",
                  icon: "table",
                  fn: () => activeEd?.insertTable(2, 2),
                },
                {
                  label: "Divider",
                  icon: "minus",
                  fn: () => activeEd?.insertHr(),
                },
              ]);
            },
            "fmt-add",
          ) +
          "</div>"
        : "") +
      '<button type="button" class="fab-record" ' +
      click(() => record(n.mode || "note", n)) +
      ' aria-label="Record">' +
      icon("mic", 22) +
      "</button></div>" +
      '<div id="fmtPopover" class="fmt-popover" hidden></div>';
  main.innerHTML =
    '<div class="editor"><div class="bar">' +
    (rec
      ? '<b id="live">Recording</b>'
      : ib("Back to notes", "arrow-left", () => go(), "subtle")) +
    '<div class="row">' +
    (rec
      ? ""
      : ib("Note options", "ellipsis", () => options(n)) +
        btn("Done", null, () => go(), "primary sm")) +
    "</div></div>" +
    '<input id="title" aria-label="Title" placeholder="Untitled" value="' +
    esc(n.title) +
    '" ' +
    (n.lock ? "readonly" : "") +
    '><div class="wrap meta-row"><small>' +
    new Date(n.created).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) +
    "</small>" +
    (n.lock ? icon("lock", 16) : "") +
    (n.example ? '<span class="pill">Welcome</span>' : "") +
    "</div>" +
    (rec
      ? ""
      : '<div class="tabs">' +
        ["notes", "transcript"]
          .map((t) =>
            btn(
              t === "notes" ? "Notes" : "Transcript",
              null,
              () => {
                tab = t;
                editor();
              },
              "tab " + (tab === t ? "active" : ""),
            ),
          )
          .join("") +
        "</div>") +
    '<div id="progress"></div><div id="page"></div><div id="suggest"></div>' +
    dockHtml +
    "</div>";
  let dock = $("#editorDock");
  if (dock)
    dock.addEventListener("mousedown", (e) => {
      if (e.target.closest(".fmt-bar")) e.preventDefault();
    });
  let pop = $("#fmtPopover");
  if (pop) pop.addEventListener("mousedown", (e) => e.preventDefault());
  if (tab === "notes") {
    $("#page").innerHTML =
      (n.raw.length || rec ? "<h3>My notes</h3>" : "") +
      '<div id="body" class="md-editor" role="textbox" aria-multiline="true" aria-label="My notes"></div><div id="plan"></div>';
    activeEd = mdEditor.mount($("#body"), n.body, {
      locked: !!n.lock,
      placeholder: rec ? "Add your thoughts while recording…" : "Start writing…",
      onChange(md) {
        n.body = md;
        n.example = false;
        if (recording) candidates(n);
        else suggestions();
        changed(n);
        planView();
      },
      onStateChange: updateFmtState,
      onTableMenu(anchorEl, tblActs) {
        openFmtPopover("table", anchorEl, [
          {
            label: "Add row above",
            icon: "plus",
            fn: () => tblActs.addRowAbove(),
          },
          {
            label: "Add row below",
            icon: "plus",
            fn: () => tblActs.addRowBelow(),
          },
          {
            label: "Add column left",
            icon: "plus",
            fn: () => tblActs.addColLeft(),
          },
          {
            label: "Add column right",
            icon: "plus",
            fn: () => tblActs.addColRight(),
          },
          {
            label: "Delete row",
            icon: "trash-2",
            cls: "danger",
            fn: () => tblActs.deleteRow(),
          },
          {
            label: "Delete column",
            icon: "trash-2",
            cls: "danger",
            fn: () => tblActs.deleteCol(),
          },
          {
            label: "Delete table",
            icon: "trash-2",
            cls: "danger",
            fn: () => tblActs.deleteTable(),
          },
        ]);
      },
    });
    updateFmtState(activeEd.getState());
    planView();
  } else transcript();
  $("#title").oninput = (e) => {
    n.title = e.target.value;
    changed(n);
  };
  progress();
  suggestions();
}
function source(i) {
  if (i == null) return "";
  return ib(
    "Show source",
    "arrow-up-right",
    () => {
      tab = "transcript";
      editor();
      let el = $("#line" + i);
      el?.classList.add("highlight");
      el?.scrollIntoView({ block: "center" });
    },
    "sm subtle",
  );
}
function planView() {
  const n = note;
  if (!$("#plan") || recording || !n) return;
  let p = n.plan,
    html = "";
  if (p.summary || n.tasks.length || p.experiment || p.decisions?.length)
    html +=
      '<div class="bar"><h2>' +
      (n.mode === "meeting" ? "Meeting notes" : "Your plan") +
      "</h2>" +
      (!n.lock ? btn("Edit", "pencil", editPlan, "sm secondary") : "") +
      "</div>" +
      (p.summary ? "<p>" + esc(p.summary) + "</p>" : "");
  for (let [k, t] of [
    ["decisions", "Decisions"],
    ["tasks", "Next steps"],
    ["questions", "Open questions"],
    ["later", "Later"],
  ]) {
    let rows = k === "tasks" ? n.tasks : p[k];
    if (!rows?.length) continue;
    html +=
      "<h3>" +
      t +
      "</h3>" +
      rows
        .map(
          (x) =>
            '<div class="line">' +
            (k === "tasks"
              ? '<input aria-label="' +
                esc(x.text) +
                '" type="checkbox" ' +
                (x.done ? "checked" : "") +
                " " +
                click((el) => {
                  x.done = el.checked;
                  changed(n);
                  planView();
                }) +
                ">"
              : "") +
            '<p class="fill ' +
            (x.done ? "done" : "") +
            '">' +
            esc(x.text) +
            "</p>" +
            source(x.id) +
            "</div>",
        )
        .join("");
  }
  if (p.experiment)
    html +=
      '<div class="box"><b>Worth trying</b><p>' +
      esc(p.experiment) +
      "</p>" +
      btn(
        "Add as a task",
        "plus",
        () => {
          n.tasks.push({ text: p.experiment });
          delete p.experiment;
          changed(n);
          planView();
        },
        "sm secondary",
      ) +
      "</div>";
  $("#plan").innerHTML =
    html +
    (n.lock
      ? ""
      : btn(
          "Add task",
          "plus",
          () =>
            dialog(
              "Add task",
              field("task", "Task") +
                btn(
                  "Add",
                  null,
                  () => {
                    let text = $("#task").value.trim();
                    if (text) {
                      n.tasks.push({ text });
                      changed(n);
                      hide();
                      planView();
                    }
                  },
                  "primary",
                ),
            ),
          "sm subtle",
        )) +
    (n.body || n.raw.length
      ? btn("Format notes", "sparkles", () => format(n), "sm secondary")
      : "");
}
function editPlan() {
  const n = note;
  dialog(
    "Edit plan",
    '<label>Summary<textarea id="summary" rows="4">' +
      esc(n.plan.summary) +
      "</textarea></label>" +
      ["tasks", "decisions", "questions", "later"]
        .map(
          (k) =>
            "<label>" +
            k[0].toUpperCase() +
            k.slice(1) +
            ' · one per line<textarea id="p' +
            k +
            '">' +
            esc(
              (k === "tasks" ? n.tasks : n.plan[k] || [])
                .map((x) => x.text)
                .join("\n"),
            ) +
            "</textarea></label>",
        )
        .join("") +
      btn(
        "Save changes",
        null,
        () => {
          n.plan.summary = $("#summary").value;
          for (let k of ["tasks", "decisions", "questions", "later"]) {
            let old = k === "tasks" ? n.tasks : n.plan[k] || [],
              v = $("#p" + k)
                .value.split("\n")
                .filter(Boolean)
                .map((text) => old.find((x) => x.text === text) || { text });
            if (k === "tasks") n.tasks = v;
            else n.plan[k] = v;
          }
          changed(n);
          hide();
          planView();
        },
        "primary",
      ),
  );
}
function transcript() {
  const n = note;
  $("#page").innerHTML =
    n.clips
      .filter((c) => !c.removed)
      .map(
        (c, i) =>
          '<div class="wrap">' +
          btn(
            "Play recording " + (i + 1),
            "play",
            () => play(c),
            "secondary sm",
          ) +
          "<small>" +
          duration(c.seconds) +
          "</small></div>",
      )
      .join("") +
    '<div id="audio"></div>' +
    (n.raw.length
      ? n.raw
          .map(
            (r, i) =>
              '<div id="line' +
              i +
              '" class="panel"><div class="bar"><small>' +
              duration(Math.floor(r.ms / 1000)) +
              "</small>" +
              (n.lock
                ? ""
                : ib("Edit transcript", "pencil", () =>
                    dialog(
                      "Edit transcript",
                      '<textarea id="correction">' +
                        esc(n.clean[i] || r.text) +
                        "</textarea>" +
                        btn(
                          "Save correction",
                          null,
                          () => {
                            n.clean[i] = $("#correction").value;
                            changed(n);
                            hide();
                            editor();
                          },
                          "primary",
                        ),
                    ),
                  )) +
              "</div><p>" +
              esc(n.clean[i] || r.text) +
              "</p>" +
              (n.clean[i]
                ? "<details><summary>Original words</summary><p>" +
                  esc(r.text) +
                  "</p></details>"
                : "") +
              '<div id="inline' +
              i +
              '"></div></div>',
          )
          .join("")
      : empty(
          "audio-lines",
          "No transcript yet",
          "Record a thought or meeting to see your words here.",
        ));
}
function progress() {
  const n = note;
  if (!n || !$("#progress")) return;
  let msg = job[n.id];
  let waiting = n.clips.filter((c) => !c.processed && !c.removed);
  $("#progress").innerHTML = msg
    ? '<div class="panel row">' + icon("loader-circle") + esc(msg) + "</div>"
    : recording
      ? ""
      : waiting
          .map(
            (c) =>
              '<div class="panel stack"><p>' +
              esc(c.error || "Recording saved on this device.") +
              "</p>" +
              btn(
                models[0]?.ready
                  ? "Transcribe recording"
                  : "Set up offline transcription",
                "audio-lines",
                () => (models[0]?.ready ? processClip(n, c) : setup()),
                "primary",
              ) +
              "</div>",
          )
          .join("") +
        (n.proposed
          ? '<div class="panel stack"><b>Review a proposed update</b><p>' +
            esc(n.proposed.plan.summary) +
            "</p>" +
            n.proposed.tasks
              .map((x) => "<p>• " + esc(x.text) + "</p>")
              .join("") +
            btn(
              "Apply update",
              "check",
              () => {
                if (n.lock) return toast("Unlock text first.");
                apply(n, n.proposed);
                editor();
              },
              "primary",
            ) +
            btn("Keep current plan", null, () => {
              delete n.proposed;
              save();
              progress();
            }) +
            "</div>"
          : "");
}
async function format(n) {
  if (job[n.id]) return;
  if (!models[1]?.ready) return setup();
  let lines = n.raw
    .map((r) => ({ text: r.text }))
    .concat(
      n.body
        .split(/\n/)
        .filter(Boolean)
        .flatMap((s) => s.match(/.{1,1500}/gu) || [])
        .map((text) => ({ text, typed: true })),
    );
  if (!lines.length) return toast("Add some words first.");
  job[n.id] = "Writing notes on this device…";
  if (note === n) progress();
  try {
    const chunks = await api("write", { lines, mode: n.mode });
    let out = {
      plan: {
        summary: chunks
          .map((x) => x.summary)
          .filter(Boolean)
          .join("\n"),
        experiment: n.mode === "meeting" ? "" : chunks[0]?.experiment,
      },
      title: chunks[0]?.title,
      tasks: [],
      clean: {},
    };
    for (let k of ["decisions", "tasks", "later", "questions"]) {
      let items = chunks.flatMap((c) =>
        c[k].map((x) => ({
          ...x,
          id: x.id + c.start < n.raw.length ? x.id + c.start : null,
        })),
      );
      items = items.filter(
        (x, i, a) => a.findIndex((y) => x.text === y.text) === i,
      );
      if (k === "tasks") out.tasks = items;
      else out.plan[k] = items;
    }
    for (let c of chunks)
      for (let e of c.edits) out.clean[e.id + c.start] = e.text;
    if (!db.notes.includes(n)) return;
    if (n.plan.summary || n.tasks.length || n.lock) {
      n.proposed = out;
      save();
    } else apply(n, out);
  } catch (e) {
    toast("Formatting failed. Your original words are safe. " + e.message);
  } finally {
    delete job[n.id];
    if (note === n) {
      progress();
      planView();
      $("#title").value = n.title;
    }
  }
}
function apply(n, out) {
  if (!n.title && out.title) n.title = out.title;
  n.plan = out.plan;
  n.clean = { ...out.clean, ...n.clean };
  n.tasks.push(
    ...out.tasks.filter((x) => !n.tasks.some((t) => t.text === x.text)),
  );
  delete n.proposed;
  changed(n);
}
function duration(s) {
  s = Math.floor(s || 0);
  return pad(Math.floor(s / 60)) + ":" + pad(s % 60);
}
async function cacheAudio(id, blob) {
  let req = indexedDB.open("OffScriptAudio", 1);
  return new Promise((resolve, reject) => {
    req.onupgradeneeded = () => req.result.createObjectStore("clips");
    req.onsuccess = () => {
      let tx = req.result.transaction("clips", "readwrite"),
        store = tx.objectStore("clips"),
        op =
          blob === undefined
            ? store.get(id)
            : blob === null
              ? store.delete(id)
              : store.put(blob, id);
      tx.oncomplete = () => resolve(op.result);
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}
let starting = false;
async function record(mode, n) {
  if (installing) return toast("Wait for the update to finish downloading.");
  if (recording || starting) return;
  if (n && job[n.id])
    return toast("Finish processing before adding another recording.");
  $("#toast").textContent = "";
  starting = true;
  let c = { id: uid(), start: now(), zone: deviceZone, seconds: 0 },
    r = {
      clip: c,
      stamp: now(),
      ms: 0,
      paused: false,
      queue: Promise.resolve(),
      blocks: [],
      volume: 0,
    };
  try {
    if (android) {
      await api("mic");
      await api("start", { id: c.id });
    } else {
      let stream = (r.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
      }));
      let ctx = (r.ctx = new AudioContext({ sampleRate: 16000 }));
      await ctx.resume();
      let input = ctx.createMediaStreamSource(stream),
        proc = (r.proc = ctx.createScriptProcessor(4096, 1, 1));
      proc.onaudioprocess = (e) => {
        if (r.paused) return;
        let x = e.inputBuffer.getChannelData(0),
          pcm = new Int16Array(x.length),
          peak = 0;
        for (let i = 0; i < x.length; i++) {
          peak = Math.max(peak, Math.abs(x[i]));
          pcm[i] = Math.round(Math.max(-1, Math.min(1, x[i])) * 32767);
        }
        r.volume = peak * 128;
        if (desktop)
          r.queue = r.queue
            .then(() => api("append", { id: c.id }, pcm.buffer))
            .catch((e) => {
              c.error = e.message;
              if (!r.paused) pause();
              report(e);
            });
        else r.blocks.push(pcm);
      };
      input.connect(proc);
      proc.connect(ctx.destination);
      stream.getAudioTracks()[0].onended = () => {
        if (recording === r) stop();
      };
    }
  } catch (e) {
    r.stream?.getTracks().forEach((t) => t.stop());
    r.ctx?.close();
    return dialog(
      "Microphone unavailable",
      "<p>" +
        esc(e.message || "Allow microphone access, then try again.") +
        '</p><p class="subtle">You can still type your notes.</p>' +
        btn(
          "Write instead",
          "pen-line",
          () => edit(n || base(mode), true),
          "primary",
        ),
    );
  } finally {
    starting = false;
  }
  r.stamp = c.start = now();
  n = n || base(mode);
  n.mode = mode;
  n.clips.push(c);
  changed(n);
  edit(n);
  recording = r;
  editor();
  runMeter(r);
}
function runMeter(r) {
  let levels = Array(36).fill(0);
  r.interval = setInterval(async () => {
    if (recording !== r) return;
    if (android && !r.polling) {
      r.polling = true;
      let status = await api("level");
      r.polling = false;
      r.volume = status.level;
      if (!status.active && recording === r) {
        toast(status.error || "Recording interrupted");
        return stop();
      }
    }
    if (!$("#duration")) return;
    r.clip.seconds = Math.floor(
      (r.ms + (r.paused ? 0 : now() - r.stamp)) / 1000,
    );
    $("#duration").textContent = duration(r.clip.seconds);
    levels.shift();
    levels.push(r.paused ? 0 : r.volume);
    document
      .querySelectorAll(".wave i")
      .forEach(
        (x, i) => (x.style.height = Math.min(39, 3 + levels[i] * 1.8) + "px"),
      );
  }, 120);
}
async function pause() {
  let r = recording;
  if (!r) return;
  if (android) await api("pause", { paused: !r.paused });
  if (!r.paused) r.ms += now() - r.stamp;
  else r.stamp = now();
  r.paused = !r.paused;
  $(".pauser").innerHTML = icon(r.paused ? "play" : "pause");
  $(".pauser").ariaLabel = r.paused ? "Resume" : "Pause";
  $("#live").textContent = r.paused ? "Paused" : "Recording";
}
async function stop() {
  let n = note,
    r = recording;
  if (!r || r.stopping) return;
  r.stopping = true;
  clearInterval(r.interval);
  const c = r.clip;
  try {
    if (android) await api("stop");
    else {
      r.proc.disconnect();
      r.stream.getTracks().forEach((t) => t.stop());
      await r.ctx.close();
      await r.queue;
      if (!native) await cacheAudio(c.id, new Blob(r.blocks));
    }
    if (native) c.seconds = (await api("size", { id: c.id })) / 32000;
    if (!c.seconds && native)
      c.error = "No audio was captured. Check the microphone and try again.";
  } catch (e) {
    c.error = e.message;
  }
  recording = null;
  changed(n);
  editor();
  if (models[0]?.ready && !c.error) await processClip(n, c);
}
async function processClip(n, c) {
  if (job[n.id]) return;
  job[n.id] = "Transcribing on this device…";
  if (note === n) progress();
  try {
    let result = await api("listen", { id: c.id });
    if (!result.length) {
      c.error =
        "No speech detected. The original recording is available in Transcript.";
      return;
    }
    n.raw = n.raw.filter((x) => x.clip !== c.id);
    n.raw.push(
      ...result.map((x) => ({
        ...x,
        clip: c.id,
        anchor: c.start + x.ms,
        zone: c.zone,
      })),
    );
    c.processed = true;
    await save();
    if (!db.retain) {
      await api("remove", { id: c.id });
      c.removed = true;
    }
  } catch (e) {
    c.error = e.message;
    try {
      let partial = await api("recover", { id: c.id });
      n.raw = n.raw
        .filter((x) => x.clip !== c.id)
        .concat(
          partial.map((x) => ({
            ...x,
            clip: c.id,
            anchor: c.start + x.ms,
            zone: c.zone,
          })),
        );
    } catch {}
  } finally {
    delete job[n.id];
    await save();
    if (note === n) {
      progress();
      suggestions();
      if (tab === "transcript") transcript();
    }
  }
  if (c.processed && models[1]?.ready && db.notes.includes(n)) await format(n);
}
async function play(c) {
  let data;
  if (android) {
    let size = await api("size", { id: c.id });
    data = new Uint8Array(size);
    for (let offset = 0; offset < size; offset += 262144) {
      let str = atob(await api("play", { id: c.id, offset }));
      for (let i = 0; i < str.length; i++) data[offset + i] = str.charCodeAt(i);
    }
  } else if (desktop)
    data = new Uint8Array(
      await (
        await fetch("/pcm/" + c.id, {
          method: "POST",
          headers: { "X-Offscript": token },
        })
      ).arrayBuffer(),
    );
  else data = new Uint8Array(await (await cacheAudio(c.id)).arrayBuffer());
  if (!data.length) return toast("No audio in this recording.");
  let h = new DataView(new ArrayBuffer(44));
  for (let [offset, tag] of [
    [0, "RIFF"],
    [8, "WAVE"],
    [12, "fmt "],
    [36, "data"],
  ])
    [...tag].forEach((x, i) => h.setUint8(offset + i, x.charCodeAt(0)));
  for (let [i, v] of [
    [4, 36 + data.length],
    [16, 16],
    [20, 65537],
    [24, 16000],
    [28, 32000],
    [32, 1048578],
    [40, data.length],
  ])
    h.setUint32(i, v, true);
  if (playerUrl) URL.revokeObjectURL(playerUrl);
  playerUrl = URL.createObjectURL(
    new Blob([h.buffer, data], { type: "audio/wav" }),
  );
  $("#audio").innerHTML =
    '<audio controls autoplay src="' + playerUrl + '"></audio>';
}
const gb = (x) => (x / 1e9).toFixed(2) + " GB";
async function setup() {
  if (!native)
    return dialog(
      "Offline models",
      "<p>Use the Android or desktop build to run the local speech and notes models.</p>",
    );
  models = await api("status");
  let free = await api("free");
  dialog(
    "Offline models",
    "<p>Install both files once for local transcription and writing. Downloads come from Hugging Face. You can also import the exact files.</p><b>" +
      gb(free) +
      " available</b>" +
      models
        .map(
          (m, i) =>
            '<div class="box stack"><b>' +
            (!i
              ? "TheWhisper Large V3 Turbo"
              : android
                ? "Qwen3.5-2B"
                : "HumanQwen3.5-4B") +
            " · " +
            gb(m.size) +
            '</b><small style="word-break:break-all">' +
            esc(m.name) +
            '</small><div id="model' +
            i +
            '">' +
            (m.ready
              ? '<div class="bar">Installed ' +
                btn("Remove", null, () => removeModel(i), "danger sm") +
                "</div>"
              : downloading[i]
                ? "Preparing…"
                : '<div class="wrap">' +
                  btn(
                    m.bytes ? "Resume" : "Download",
                    "download",
                    () => install(i, false),
                    "secondary sm",
                  ) +
                  btn("Import", "folder-open", () => install(i, true), "sm") +
                  (m.bytes
                    ? btn("Reset", null, () => removeModel(i), "sm danger")
                    : "") +
                  "</div>") +
            "</div></div>",
        )
        .join("") +
      '<p class="subtle">TheWhisper by TheStageAI, converted by CrispStrobe (CC BY 4.0). ' +
      (android
        ? "Qwen by Alibaba, converted by rzrmayur"
        : "HumanQwen by Thermostatic, converted by mradermacher") +
      " (Apache 2.0).</p>",
  );
}
function removeModel(i) {
  confirmAction(
    "Remove model?",
    "Your notes and recordings will stay.",
    "Remove",
    async () => {
      await api("clear", { index: i });
      await setup();
    },
  );
}
async function install(index, local) {
  if (downloading[index]) return;
  let m = models[index];
  if ((await api("free")) < m.size - (local ? 0 : m.bytes))
    return toast("Free more space first.");
  downloading[index] = true;
  let div = () => $("#model" + index);
  if (div())
    div().textContent = local ? "Choose the model file…" : "Connecting…";
  let timer = setInterval(async () => {
    let status = (await api("status"))[index];
    if (div() && downloading[index])
      div().textContent =
        status.bytes === m.size
          ? "Verifying SHA-256…"
          : gb(status.bytes) + " of " + gb(m.size);
  }, 1200);
  let err;
  try {
    if (local && desktop) {
      let input = document.createElement("input");
      input.type = "file";
      let file = await new Promise((resolve) => {
        input.onchange = () => resolve(input.files[0]);
        input.oncancel = () => resolve();
        input.click();
      });
      if (!file) return;
      if (file.size !== m.size) throw Error("Wrong file size.");
      for (let offset = 0; offset < file.size; offset += 4194304)
        await api(
          "import",
          { index, offset },
          file.slice(offset, offset + 4194304),
        );
      await api("verify", { index });
    } else await api(local ? "import" : "download", { index });
  } catch (e) {
    err = e;
  } finally {
    clearInterval(timer);
    delete downloading[index];
    models = await api("status");
    if (div()) await setup();
    if (note) progress();
    if (screen === "settings") settings();
    if (err) report(err);
  }
}
const cityName = (r) =>
  r?.city?.slice(0, 3).filter(Boolean).join(", ") || r?.zone || "Not set";
// Only portable text fields cross the file boundary. Audio paths and alarms stay local.
const noteFileLimit = 8 * 1024 * 1024;
function portable(n) {
  function text(s) {
    if (typeof s !== "string") throw Error("Invalid note text.");
    return s;
  }
  function date(t) {
    if (!Number.isSafeInteger(t) || t < 0 || t > 8640000000000000)
      throw Error("Invalid date.");
    return t;
  }
  if (
    !Object.hasOwn(modes, n.mode) ||
    typeof n.mode !== "string" ||
    typeof n.id !== "string" ||
    !/^[a-z0-9-]{1,80}$/i.test(n.id)
  )
    throw Error("Invalid note.");
  const raw = n.raw.map((r) => ({ text: text(r.text), ms: date(r.ms ?? 0) }));
  const items = (rows) =>
    rows.map((x) => ({
      text: text(x.text),
      done: x.done === true,
      id:
        Number.isInteger(x.id) && x.id >= 0 && x.id < raw.length ? x.id : null,
    }));
  const plan = {
    summary: text(n.plan.summary ?? ""),
    experiment: text(n.plan.experiment ?? ""),
  };
  for (const k of ["decisions", "questions", "later"])
    plan[k] = items(n.plan[k] ?? []);
  const clean = {};
  raw.forEach((_, i) => {
    if (n.clean[i]) clean[i] = text(n.clean[i]);
  });
  return {
    id: n.id,
    mode: n.mode,
    title: text(n.title),
    body: text(n.body),
    created: date(n.created),
    updated: date(n.updated),
    pin: n.pin === true,
    lock: n.lock === true,
    raw,
    clean,
    plan,
    tasks: items(n.tasks),
  };
}
function exportNotes() {
  const notes = db.notes.filter((n) => !n.example);
  if (!notes.length) return toast("Create a note first. Examples are skipped.");
  const write = async (json) => {
    const content = json
      ? JSON.stringify({
          format: "off-script",
          version: 1,
          notes: notes.map(portable),
        })
      : notes.map(markdown).join("\n\n---\n\n");
    if (json && new Blob([content]).size > noteFileLimit)
      throw Error(
        "This archive exceeds the 8 MB import limit. Export Markdown instead.",
      );
    await output(
      "OffScript-" +
        new Date().toISOString().slice(0, 10) +
        (json ? ".json" : ".md"),
      content,
      json ? "application/json" : "text/markdown",
    );
    hide();
    toast("Notes exported");
  };
  dialog(
    "Export notes",
    "<p>Save " +
      notes.length +
      (notes.length === 1 ? " note" : " notes") +
      " with tasks and transcripts. Audio, reminders, examples and settings stay on this device.</p><small>Files are unencrypted. Choose a private folder.</small>" +
      btn(
        "Off Script archive (.json)",
        "file-down",
        () => write(true),
        "primary",
      ) +
      btn("Markdown (.md)", "file-text", () => write(false), "secondary"),
  );
}
async function readNoteFile() {
  if (android) return api("readNotes");
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".txt,.md,.markdown,.json";
  const file = await new Promise((resolve) => {
    picker.onchange = () => resolve(picker.files[0]);
    picker.oncancel = () => resolve();
    picker.click();
  });
  if (!file) return;
  if (file.size > noteFileLimit) throw Error("Choose a file up to 8 MB.");
  return {
    name: file.name,
    text: new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    ),
  };
}
function parseNotes({ name, text }) {
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.trim() || text.includes("\0"))
    throw Error("Choose a nonempty UTF-8 file.");
  if (/\.json$/i.test(name)) {
    try {
      const f = JSON.parse(text);
      if (
        f.format !== "off-script" ||
        f.version !== 1 ||
        !Array.isArray(f.notes) ||
        !f.notes.length
      )
        throw Error();
      const seen = new Set(db.notes.map((n) => n.id));
      const additions = [];
      for (const row of f.notes) {
        const data = portable(row);
        if (!seen.has(data.id)) additions.push({ ...base(data.mode), ...data });
        seen.add(data.id);
      }
      return additions;
    } catch {
      throw Error(
        "This isn’t a valid Off Script archive. No notes were changed.",
      );
    }
  }
  if (!/\.(txt|md|markdown)$/i.test(name))
    throw Error("Choose a .txt, .md or Off Script .json file.");
  let title = name.replace(/\.[^.]+$/, "");
  if (!/\.txt$/i.test(name) && /^# [^\n]+/.test(text)) {
    title = text.split("\n")[0].slice(2).trim();
    text = text.replace(/^# [^\n]+\n?\n?/, "");
  }
  return [base("note", title, text)];
}
async function importNotes() {
  const file = await readNoteFile();
  if (!file) return;
  const additions = parseNotes(file);
  if (!additions.length)
    return toast("These notes are already on this device.");
  confirmAction(
    additions.length === 1
      ? "Import note?"
      : "Import " + additions.length + " notes?",
    (additions.length === 1 ? nameOf(additions[0]).slice(0, 100) : file.name) +
      "\nExisting notes stay unchanged. Matching archive IDs are skipped.",
    "Import",
    async () => {
      db.notes = additions.concat(db.notes);
      try {
        await save();
      } catch (e) {
        db.notes = db.notes.filter((n) => !additions.includes(n));
        throw e;
      }
      filter = "All notes";
      go();
      toast(
        additions.length === 1
          ? "Note imported"
          : additions.length + " notes imported",
      );
    },
  );
}

let appVersion = "",
  release = null,
  checking,
  installing = false;
const autoChecks = () => localStorage.getItem("autoUpdates") !== "off";
function refreshUpdateUI() {
  const msg = installing
    ? "Downloading and verifying…"
    : checking
      ? "Checking GitHub…"
      : release
        ? "Version " + release.version + " available"
        : "Installed version " + appVersion;
  for (const el of document.querySelectorAll(".update-status"))
    el.textContent = msg;
  const offer = $("#update-offer");
  if (offer)
    offer.innerHTML = installing
      ? '<p role="status" class="muted">Downloading and verifying the update…</p>'
      : release
        ? btn(
            "Update available · " + release.version,
            "download",
            updatePrompt,
            "secondary wide",
          )
        : "";
}
async function checkRelease(manual = false) {
  if (installing) return toast("An update is downloading.");
  if (
    !manual &&
    (!autoChecks() ||
      now() - Number(localStorage.getItem("lastCheck")) < 86400000)
  )
    return;
  try {
    if (!checking) localStorage.setItem("lastCheck", String(now()));
    checking ??= api("checkUpdate");
    refreshUpdateUI();
    const r = await checking;
    release = r.version ? r : null;
    if (release) localStorage.setItem("availableVersion", release.version);
    else localStorage.removeItem("availableVersion");
    if (manual && !note && !modal.open) {
      if (release) updatePrompt();
      else toast("Off Script is up to date");
    }
  } catch (e) {
    if (manual) toast("Couldn’t check GitHub. " + e.message);
  } finally {
    checking = null;
    refreshUpdateUI();
  }
}
function updatePrompt() {
  if (installing) return toast("An update is downloading.");
  if (!release) return;
  const version = release.version;
  if (!release.size) return checkRelease(true);
  confirmAction(
    "Update Off Script?",
    "Download version " +
      version +
      " (" +
      (release.size / 1048576).toFixed(1) +
      " MB) from GitHub. Android may ask you to allow installs from Off Script. You’ll confirm before installation.",
    "Download and install",
    async () => {
      if (
        recording ||
        Object.keys(job).length ||
        Object.values(downloading).some(Boolean)
      )
        return toast("Finish recording or processing first.");
      installing = true;
      refreshUpdateUI();
      try {
        await saving;
        await api("installUpdate", { version });
      } finally {
        installing = false;
        refreshUpdateUI();
      }
    },
  );
}

function settings() {
  const toggle = (title, desc, checked, change) =>
    '<div class="entry"><button role="switch" aria-label="' +
    esc(title) +
    '" aria-checked="' +
    checked +
    '" ' +
    click(async (el) => {
      const value = el.getAttribute("aria-checked") !== "true";
      await change(value);
      el.setAttribute("aria-checked", String(value));
    }) +
    '><span class="fill"><span class="title">' +
    esc(title) +
    '</span><span class="snippet">' +
    esc(desc) +
    '</span></span><span class="switch" aria-hidden="true"></span></button></div>';

  const row = (i, t, desc, fn, status = false) =>
    '<div class="entry"><button ' +
    click(fn) +
    '><span class="tile" style="background:var(--nav)">' +
    icon(i) +
    '</span><span class="fill"><span class="title">' +
    t +
    '</span><span class="snippet' +
    (status ? " update-status" : "") +
    '">' +
    esc(desc) +
    "</span></span>" +
    icon(status ? "refresh-cw" : "chevron-right", 16) +
    "</button></div>";
  main.innerHTML =
    '<div class="settings"><h1>Settings</h1><h3>Appearance</h3><div role="group" aria-label="Appearance" class="appearance">' +
    [
      ["System", "monitor"],
      ["Light", "sun"],
      ["Dark", "moon"],
    ]
      .map(([name, glyph]) => {
        const mode = name.toLowerCase();
        return (
          '<button data-mode="' +
          mode +
          '" aria-pressed="' +
          (appearance.mode === mode) +
          '" ' +
          click(() => {
            appearance.select(mode);
            for (const button of main.querySelectorAll(".appearance button"))
              button.setAttribute(
                "aria-pressed",
                String(button.dataset.mode === mode),
              );
          }) +
          ">" +
          icon(glyph, 18) +
          name +
          "</button>"
        );
      })
      .join("") +
    '</div><h3>Recording and notes</h3><div class="collection">' +
    row(
      "hard-drive",
      "Offline models",
      models.filter((m) => m.ready).length +
        " of 2 installed · Transcription and writing",
      setup,
    ) +
    toggle(
      "Keep audio after transcription",
      "Save recordings for playback",
      db.retain,
      async (value) => {
        db.retain = value;
        try {
          await save();
        } catch (e) {
          db.retain = !value;
          throw e;
        }
      },
    ) +
    '</div><h3>Import and export</h3><div class="collection">' +
    row(
      "folder-open",
      "Import notes",
      "Text, Markdown or Off Script archive",
      importNotes,
    ) +
    row(
      "file-down",
      "Export notes",
      "Save all notes as JSON or Markdown",
      exportNotes,
    ) +
    '</div><h3>Reminders</h3><div class="collection">' +
    row("map-pin", "City and meal times", cityName(db.routine), () =>
      citySettings(),
    ) +
    row(
      "bell",
      "Alert delivery",
      android
        ? "Local Android notifications"
        : desktop
          ? "Keep Off Script running to receive alerts"
          : "While this page is open",
      () =>
        dialog(
          "Alert delivery",
          "<p>" +
            (android
              ? "Allow notifications to see reminders. When exact scheduling is unavailable, delivery can be delayed."
              : "Keep the app running for local reminders. Check Reminders for anything you missed while it was closed.") +
            "</p>",
        ),
    ) +
    "</div>" +
    (android
      ? '<h3>App updates</h3><div class="collection">' +
        toggle(
          "Check automatically",
          "Check GitHub daily, including previews",
          autoChecks(),
          (value) => {
            localStorage.setItem("autoUpdates", value ? "on" : "off");
            if (value) checkRelease();
          },
        ) +
        row(
          "refresh-cw",
          "Check for updates",
          "",
          () => (release ? updatePrompt() : checkRelease(true)),
          true,
        ) +
        "</div>"
      : "") +
    '<h3>Privacy</h3><div class="panel stack"><b class="row">' +
    icon("lock") +
    'On this device</b><p>Your notes and audio stay local unless you share them. Update checks send no notes to GitHub. Models download only on request.</p><p class="subtle">Offline city data from GeoNames · CC BY 4.0. No location access needed.</p></div>' +
    (db.notes.some((n) => n.example)
      ? btn(
          "Remove welcome note",
          "trash-2",
          () =>
            confirmAction(
              "Remove welcome note?",
              "Edited notes will stay.",
              "Remove",
              () => {
                db.notes = db.notes.filter((n) => !n.example);
                save();
                settings();
              },
            ),
          "subtle",
        )
      : "") +
    (desktop
      ? btn(
          "Quit Off Script",
          "x",
          () =>
            confirmAction(
              "Quit Off Script?",
              "Local alerts will pause until the next launch.",
              "Quit",
              async () => {
                await saving;
                main.innerHTML = "<h2>Off Script is closed.</h2>";
                fetch("/api", {
                  method: "POST",
                  headers: { "X-Offscript": token },
                  body: JSON.stringify({ cmd: "quit" }),
                }).catch(() => {});
              },
            ),
          "subtle",
        )
      : "") +
    "</div>";
  if (android) refreshUpdateUI();
}
function citySettings() {
  let r = db.routine;
  if (!r) return chooseCity();
  dialog(
    "City and meal times",
    "<p>" +
      esc(cityName(r)) +
      '</p><div class="box">Lunch · ' +
      (niceTime(r.lunch) || "Skipped") +
      "<br>Dinner · " +
      (niceTime(r.dinner) || "Skipped") +
      "<br>Delay · " +
      r.delay +
      " minutes</div>" +
      btn("Adjust routine", "clock-3", () => routineForm(r), "primary") +
      btn("Change city", "map-pin", () => chooseCity()) +
      btn("Reset meal times", "rotate-ccw", () =>
        routineForm(r.city ? preset(r.city) : { zone: r.zone, delay: 30 }),
      ) +
      btn(
        "Forget city",
        "trash-2",
        () =>
          confirmAction(
            "Forget city?",
            "This removes the saved city and its routine. Existing reminders keep their times.",
            "Forget",
            () => {
              delete db.routines[cityName(r)];
              delete db.routine;
              save();
              settings();
            },
          ),
        "danger",
      ),
  );
}
const normalize = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
function chooseCity(s) {
  let selected = null;
  dialog(
    "Which city do you live in?",
    "<p>We use your city to set your time zone and suggest reminder times for phrases like “after lunch” or “after dinner.” You can adjust meal times anytime.</p>" +
      field(
        "city",
        "City (optional)",
        "",
        "search",
        'placeholder="Search for your city…" role="combobox" aria-controls="cityList" aria-expanded="false" autocomplete="off"',
      ) +
      '<div class="list" id="cityList" role="listbox"></div><small>Your choice stays on this device. No location access needed.</small>' +
      btn(
        "Continue",
        null,
        () => {
          let p = preset(selected);
          let prev = db.routines[cityName(p)];
          routineForm(prev || p, s);
        },
        "primary continue",
      ) +
      btn(
        "Skip",
        null,
        () => {
          if (s) {
            db.skipped = true;
            save();
            review(s, null, true);
          } else hide();
        },
        "secondary",
      ),
  );
  let input = $("#city"),
    list = $("#cityList"),
    next = $(".continue");
  next.disabled = true;
  function update() {
    selected = null;
    next.disabled = true;
    let q = normalize(input.value.trim());
    let top = [],
      other = [];
    for (let c of cities) {
      if (!q || normalize(c[0]).startsWith(q)) {
        top.push(c);
        if (top.length > 18) break;
      } else if (other.length < 15 && normalize(c.join(" ")).includes(q))
        other.push(c);
    }
    list.innerHTML =
      top
        .concat(other)
        .slice(0, 18)
        .map(
          (c) =>
            '<button role="option" ' +
            click(() => {
              selected = c;
              input.value = cityName({ city: c });
              input.setAttribute("aria-expanded", "false");
              list.innerHTML = "";
              next.disabled = false;
              next.focus();
            }) +
            ">" +
            esc(c[0]) +
            "<small>" +
            esc(c.slice(1, 3).filter(Boolean).join(", ")) +
            "</small></button>",
        )
        .join("") +
      btn(
        "Set time zone and meal times manually",
        "globe",
        () => routineForm({ zone: deviceZone, delay: 30 }, s),
        "sm",
      );
    input.setAttribute("aria-expanded", "true");
  }
  input.oninput = update;
  input.onfocus = update;
  input.focus();
  modal.onkeydown = (e) => {
    if (!$("#city")) return;
    let items = [input, ...list.querySelectorAll("button")],
      i = items.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[
        Math.max(
          0,
          Math.min(items.length - 1, i + (e.key === "ArrowUp" ? -1 : 1)),
        )
      ].focus();
    }
    if (e.key === "Enter" && i === 0) items[1]?.click();
  };
}
const zones = () =>
  '<datalist id="zones">' +
  [...new Set(["UTC", ...cities.map((c) => c[3])])]
    .sort()
    .map((z) => '<option value="' + esc(z) + '">')
    .join("") +
  "</datalist>";
function routineForm(r, s) {
  let prior = db.routine;
  const manual = !r.city;
  dialog(
    "Review meal times",
    (manual
      ? field("zone", "Time zone", r.zone, "text", 'list="zones"') + zones()
      : "<b>" + esc(cityName(r)) + "</b><small>" + esc(r.zone) + "</small>") +
      '<div class="row">' +
      field("lunch", "Lunch", r.lunch, "time") +
      field("dinner", "Dinner", r.dinner, "time") +
      "</div><small>Clear a meal to skip it.</small>" +
      field(
        "delay",
        "Minutes after a meal",
        r.delay,
        "number",
        'min="0" max="720"',
      ) +
      "<details " +
      (r.lunchFixed || r.dinnerFixed ? "open" : "") +
      '><summary>Use fixed times instead</summary><div class="row">' +
      field("lunchFixed", "After lunch", r.lunchFixed, "time") +
      field("dinnerFixed", "After dinner", r.dinnerFixed, "time") +
      "</div></details>" +
      (prior && cityName(prior) !== cityName(r)
        ? btn(
            "Keep my previous meal times",
            null,
            () => routineForm({ ...prior, city: r.city, zone: r.zone }, s),
            "secondary sm",
          )
        : "") +
      btn("Save routine", null, () => finish(true), "primary") +
      (s ? btn("Use once", null, () => finish(false), "secondary") : ""),
  );
  function finish(store) {
    let v = { ...r, zone: manual ? $("#zone").value.trim() : r.zone };
    try {
      localParts(now(), v.zone);
    } catch {
      return toast("Choose a valid time zone.");
    }
    for (let k of ["lunch", "dinner", "lunchFixed", "dinnerFixed"])
      v[k] = $("#" + k).value;
    v.delay = Number($("#delay").value);
    if (!Number.isInteger(v.delay) || v.delay < 0 || v.delay > 720)
      return toast("Choose a delay from 0 to 720 minutes.");
    if (store) {
      db.routines[cityName(v)] = v;
      db.routine = v;
      db.skipped = false;
      save();
    }
    if (s) review(s, v, true);
    else {
      hide();
      settings();
    }
  }
}
function candidates(n) {
  if (n.example) return [];
  let found = [],
    spoken = [];
  for (let [i, row] of n.raw.entries()) {
    let prior = spoken.at(-1);
    if (
      prior &&
      prior.clip === row.clip &&
      /^(actually|sorry|make that|[a-z]+ in the (morning|afternoon|evening))\b/i.test(
        row.text.trim(),
      )
    )
      prior.text += " " + row.text.trim();
    else spoken.push({ ...row, i });
  }
  for (let row of [...spoken, { text: plainText(n.body) }]) {
    for (let item of detect(row.text)) {
      let key = item.phrase
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      if (
        found.some((x) => x.key === key) ||
        n.ignored.includes(key) ||
        db.alerts.some((a) => a.note === n.id && a.key === key)
      )
        continue;
      if (!n.anchors[key])
        n.anchors[key] = {
          anchor: row.anchor || now(),
          zone: row.zone || deviceZone,
          id: uid(),
        };
      let previous = db.alerts.find(
        (a) =>
          a.note === n.id && a.status === "saved" && a.title === item.title,
      );
      found.push({
        ...item,
        ...n.anchors[key],
        key,
        note: n.id,
        segment: row.i,
        previous,
      });
    }
  }
  let keep = new Set(found.map((x) => x.key));
  for (let key in n.anchors) if (!keep.has(key)) delete n.anchors[key];
  return found;
}
function suggestions() {
  if (!note || recording || !$("#suggest")) return;
  let n = note,
    items = candidates(n);
  let render = (s) =>
    '<div class="panel stack"><div class="bar"><b class="row">' +
    icon(s.event ? "calendar-days" : "bell", 17) +
    esc(s.title) +
    "</b>" +
    ib("Dismiss", "x", () => {
      n.ignored.push(s.key);
      save();
      suggestions();
    }) +
    '</div><p class="quote">' +
    esc(s.phrase) +
    '</p><div class="wrap">' +
    btn(
      s.previous
        ? "Review update"
        : s.event
          ? "Review event"
          : "Review reminder",
      null,
      () => review(s),
      "primary sm",
    ) +
    btn(
      "Dismiss",
      null,
      () => {
        n.ignored.push(s.key);
        save();
        suggestions();
      },
      "sm",
    ) +
    "</div></div>";
  document.querySelectorAll("[id^=inline]").forEach((x) => (x.innerHTML = ""));
  for (let s of items)
    if (s.segment != null && $("#inline" + s.segment))
      $("#inline" + s.segment).innerHTML += render(s);
  $("#suggest").innerHTML =
    (items.length ? "<h3>Suggestions</h3>" + items.map(render).join("") : "") +
    db.alerts
      .filter((a) => a.note === n.id && a.status === "saved")
      .map(alertRow)
      .join("");
}
function review(s, r = db.routine, skip = false) {
  let p = resolvePhrase(s.phrase || "", s.anchor || now(), r, s.zone);
  if (p.meal && !r && !skip && !db.skipped) return chooseCity(s);
  let old = s.existing,
    origin = db.notes.find((n) => n.id === s.note),
    dest = old?.dest || (s.event ? (android ? "calendar" : "ics") : "local");
  if (old) {
    let [d, t] = localParts(old.at, old.zone).split("T");
    p = {
      ...p,
      date: d,
      time: t,
      zone: old.zone,
      duration: old.duration,
      why: "",
    };
  }
  let title = s.title;
  if (/^do (this|it)$/i.test(title)) title = origin?.title || "";
  let draftTitle = s.editedTitle ?? title;
  dialog(
    old ? "Edit reminder" : s.event ? "Review event" : "Review reminder",
    (s.phrase ? '<p class="quote">' + esc(s.phrase) + "</p>" : "") +
      field("action", "Title", draftTitle) +
      (origin
        ? '<div class="bar"><small>' +
          esc(nameOf(origin)) +
          "</small>" +
          btn(
            "Use note title",
            null,
            () => ($("#action").value = nameOf(origin)),
            "secondary sm",
          ) +
          "</div>"
        : "") +
      (p.why
        ? '<div class="box"><b>Suggested · ' +
          niceTime(p.time) +
          "</b><p>" +
          esc(p.why) +
          "</p></div>"
        : "") +
      '<div class="row">' +
      field("date", "Date", p.date, "date") +
      field("time", "Time", p.time, "time") +
      "</div>" +
      (p.unknown
        ? "<p>Confirm the time zone for " + esc(p.unknown) + ".</p>"
        : "") +
      field("zone", "Time zone", p.zone, "text", 'list="zones"') +
      zones() +
      '<div class="bar"><small>' +
      esc(p.named || cityName(r)) +
      "</small>" +
      btn(
        "Change city",
        "map-pin",
        () => chooseCity({ ...s, editedTitle: $("#action").value }),
        "sm secondary",
      ) +
      "</div>" +
      (p.meal && r
        ? '<label class="row"><input type="checkbox" id="usual"> Make this my usual time</label>'
        : "") +
      '<label>Destination<select id="dest"><option value="local">Local reminder</option>' +
      (android ? '<option value="calendar">Open in Calendar</option>' : "") +
      '<option value="ics">Save calendar file (.ics)</option></select></label><div id="extra" class="stack"></div>' +
      '<div id="fold"></div><div id="absolute" class="subtle"></div><div id="error" class="danger" role="alert"></div>' +
      btn("Save", null, submit, "primary submit"),
  );
  let d = $("#dest");
  d.value = dest;
  function destination() {
    $("#extra").innerHTML =
      (d.value === "local"
        ? ""
        : field(
            "duration",
            "Duration in minutes",
            p.duration,
            "number",
            'min="1" max="10080"',
          ) +
          field(
            "description",
            "Description (optional)",
            old?.description || "",
          )) +
      (d.value === "calendar"
        ? "<small>Choose an alert in your calendar. Check there to confirm it was saved.</small>"
        : field(
            "offset",
            "Alert minutes before",
            old?.offset || 0,
            "number",
            'min="0" max="10080"',
          )) +
      (d.value === "local" && !android
        ? "<small>Keep Off Script running to receive this alert.</small>"
        : "");
    $(".submit").textContent =
      d.value === "local"
        ? old || s.previous
          ? "Update reminder"
          : "Add reminder"
        : d.value === "calendar"
          ? "Open in Calendar"
          : "Save .ics";
    $(".submit").ariaLabel = $(".submit").textContent;
  }
  d.onchange = destination;
  destination();
  const get = (key) => $("#" + key).value.trim();
  function show() {
    $("#fold").innerHTML = "";
    $("#error").textContent = "";
    let date = get("date"),
      t = get("time"),
      z = get("zone");
    $("#absolute").textContent =
      date && t
        ? date + " · " + niceTime(t) + " · " + z
        : "Choose the missing date or time.";
  }
  for (let i of ["date", "time", "zone"]) $("#" + i).oninput = show;
  show();
  async function submit(el) {
    const fail = (m) => {
      $("#error").textContent = m;
      $("#error").scrollIntoView({ block: "nearest" });
    };
    let title = get("action"),
      zone = get("zone"),
      date = get("date"),
      time = get("time"),
      local = date + "T" + time;
    if (!title || !zone || !time || !date)
      return fail("Enter a title, date, time and time zone.");
    let choices;
    try {
      choices = await api("resolve", { local, zone });
    } catch {
      return fail("Use a valid time zone from the list.");
    }
    if (!choices.length)
      return fail("This time does not exist in that zone. Change the time.");
    if (!el.isConnected) return;
    if (choices.length > 1 && !$("#choice")?.value) {
      $("#fold").innerHTML =
        '<label>This time occurs twice<select id="choice"><option value="">Choose one…</option>' +
        choices
          .map(
            (t) =>
              '<option value="' +
              t +
              '">' +
              new Date(t).toISOString() +
              "</option>",
          )
          .join("") +
        "</select></label>";
      return fail("Choose which occurrence you meant.");
    }
    let at = Number($("#choice")?.value || choices[0]),
      offset = Number($("#offset")?.value || 0),
      due = at - offset * 60000,
      duration = Number($("#duration")?.value || 0);
    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 10080 ||
      due <= now()
    )
      return fail("Choose a future alert time within one week of the event.");
    if (
      d.value !== "local" &&
      (!Number.isInteger(duration) || duration < 1 || duration > 10080)
    )
      return fail("Choose an event duration in minutes.");
    let prev = old || s.previous,
      a = {
        id: prev?.id || s.id || uid(),
        title,
        note: s.note,
        key: s.key,
        phrase: s.phrase,
        anchor: s.anchor,
        segment: s.segment,
        at,
        due,
        zone,
        dest: d.value,
        offset,
        duration,
        description: $("#description")?.value || "",
        status: "pending",
      };
    el.disabled = true;
    try {
      if (a.dest === "local") {
        if (android) await api("notify");
        let exact = android
          ? await api("alarm", { alert: { ...a, status: "saved" } })
          : true;
        a.status = "saved";
        a.approx = !exact;
      } else {
        if (a.dest === "calendar") await api("calendar", { alert: a });
        else await output("OffScript.ics", calendarFile(a), "text/calendar");
        a.status = "handed";
        if (prev && android) await api("alarm", { alert: a });
      }
      db.alerts = db.alerts.filter((x) => x.id !== a.id);
      db.alerts.push(a);
      if ($("#usual")?.checked && r) {
        let k = p.meal + (/after/i.test(s.phrase) ? "Fixed" : "");
        r[k] = time;
        db.routines[cityName(r)] = r;
        if (cityName(db.routine) === cityName(r)) db.routine = r;
      }
      if (origin && !db.notes.includes(origin)) db.notes.push(origin);
      await save();
      hide();
      if (note) suggestions();
      else if (screen === "alerts") alerts();
      toast(
        a.status === "handed"
          ? a.dest === "ics"
            ? "Calendar file prepared. Import it in your calendar."
            : "Opened in Calendar"
          : a.approx
            ? "Reminder saved. Delivery may be approximate."
            : "Reminder saved",
      );
    } catch (e) {
      fail(e.message);
    } finally {
      el.disabled = false;
    }
  }
}
function calendarFile(a) {
  let fmt = (ms) =>
    new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  let val = (x) =>
    x
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, "\\n")
      .replace(/[,;]/g, (c) => "\\" + c);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Off Script//Notes//EN",
    "BEGIN:VEVENT",
    "UID:" + a.id + "@offscript.local",
    "DTSTAMP:" + fmt(now()),
    "DTSTART:" + fmt(a.at),
    "DTEND:" + fmt(a.at + a.duration * 60000),
    "SUMMARY:" + val(a.title),
    "DESCRIPTION:" + val(a.description),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + val(a.title),
    "TRIGGER:-PT" + a.offset + "M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
function alertRow(a) {
  let n = db.notes.find((x) => x.id === a.note);
  let saved = a.status === "saved",
    when = new Date(a.at).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: a.zone,
    });
  async function update(type) {
    let change = { ...a, status: type };
    if (type === "snooze") {
      change.at = change.due = now() + 600000;
      change.offset = 0;
      change.status = "saved";
    }
    if (android) await api("alarm", { alert: change });
    Object.assign(a, change);
    await save();
    if (note) suggestions();
    else alerts();
  }
  return (
    '<div class="panel stack"><b class="row">' +
    icon("bell", 17) +
    esc(a.title) +
    '</b><p class="' +
    (saved && a.due <= now() ? "danger" : "muted") +
    '">' +
    (saved && a.due <= now() ? "Overdue · " : "") +
    esc(when) +
    " · " +
    esc(a.zone) +
    '</p><div class="wrap">' +
    (n && !note
      ? btn(nameOf(n), "file-text", () => edit(n), "secondary sm")
      : "") +
    (saved
      ? btn("Done", "check", () => update("done"), "sm secondary") +
        btn("Snooze 10 min", null, () => update("snooze"), "sm") +
        btn(
          "Edit",
          "pencil",
          () => review({ ...a, existing: a }, db.routine, true),
          "sm",
        ) +
        ib("Cancel reminder", "x", () => update("canceled"), "sm")
      : "<small>" +
        esc(
          a.status === "handed"
            ? a.dest === "ics"
              ? "Calendar file prepared"
              : "Opened in Calendar"
            : a.status,
        ) +
        "</small>") +
    "</div></div>"
  );
}
function alerts() {
  let rows = db.alerts.slice().sort((a, b) => a.due - b.due),
    active = rows.filter((a) => a.status === "saved"),
    past = rows.filter((a) => a.status !== "saved");
  main.innerHTML =
    '<div class="bar section"><h1>Reminders</h1>' +
    btn(
      "New",
      "plus",
      () => review({ id: uid(), title: "", anchor: now() }),
      "primary",
    ) +
    "</div>" +
    (active.map(alertRow).join("") ||
      empty(
        "bell",
        "No upcoming reminders",
        "Add a reminder here or review a suggestion in a note.",
      )) +
    (past.length
      ? '<h2 class="section">History</h2>' + past.map(alertRow).join("")
      : "");
}
function goBack() {
  if (activePopover) {
    closePopovers();
    return true;
  }
  if (modal.open) {
    hide();
    return true;
  }
  if (recording) {
    toast("Stop recording to leave this note.");
    return true;
  }
  if (note || screen !== "home") {
    go();
    return true;
  }
  return false;
}
function route(target) {
  if (recording || !target) return;
  if (target === "quick") return record("idea");
  let n = db.notes.find((x) => x.id === target);
  n ? edit(n) : go("alerts");
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !modal.open) goBack();
  if (!(e.ctrlKey || e.metaKey) || modal.open || recording) return;
  let k = e.key.toLowerCase();
  if (k === "k") {
    e.preventDefault();
    search();
  }
  if (k === "i" && e.altKey) {
    e.preventDefault();
    record("idea");
  }
  if (k === "s") {
    e.preventDefault();
    save();
    toast("Saved on this device");
  }
});
async function initialize() {
  db = await api("read");
  if (!db) {
    db = starter();
    await save();
  }
  models = await api("status");
  go();
  if (android) {
    let r = await api("level");
    if (r.active) {
      let n = db.notes.find((x) => x.clips.some((c) => c.id === r.id));
      if (n) {
        edit(n);
        recording = {
          clip: n.clips.find((c) => c.id === r.id),
          ms: (await api("size", { id: r.id })) / 32,
          stamp: now(),
          paused: r.paused,
        };
        editor();
        runMeter(recording);
        return;
      }
    }
    appVersion = await api("version");
    if (localStorage.getItem("installedVersion") !== appVersion) {
      localStorage.removeItem("availableVersion");
      localStorage.removeItem("lastCheck");
      localStorage.setItem("installedVersion", appVersion);
    }
    const cached = localStorage.getItem("availableVersion");
    if (autoChecks() && cached && cached !== appVersion) {
      release = { version: cached };
      refreshUpdateUI();
    }
    route(await api("launch"));
    checkRelease();
    document.addEventListener("visibilitychange", () => {
      if (
        !document.hidden &&
        !recording &&
        !checking &&
        !installing &&
        !release
      )
        checkRelease();
    });
  } else route(initial);
  let notified = new Set();
  setInterval(() => {
    let due = db.alerts.find(
      (a) =>
        a.status === "saved" && a.due <= now() && !notified.has(a.id + a.due),
    );
    if (due && !recording && !modal.open) {
      notified.add(due.id + due.due);
      toast("Reminder · " + due.title);
      if (screen === "alerts" && !modal.open) alerts();
      if (!note && screen === "home") home();
    }
  }, 3000);
}
initialize().catch((e) => {
  main.innerHTML = "<h2>Unable to open notes</h2><p>" + esc(e.message) + "</p>";
});
