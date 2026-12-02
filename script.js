/* ===== Personal Task & Deadline System — script.js ===== */
(() => {
  "use strict";

  const STORAGE_KEY = "personalTaskDeadlineSystem_v1"; // same key: your old tasks still load
  const $ = (id) => document.getElementById(id);

  const els = {
    form: $("taskForm"), name: $("taskName"), date: $("taskDate"),
    list: $("tasks"), search: $("search"), sort: $("sort"),
    total: $("total"), pending: $("pendingCount"), overdue: $("overdueCount"), complete: $("completeCount"),
    fAll: $("fAll"), fPending: $("fPending"), fOverdue: $("fOverdue"), fComplete: $("fComplete"),
    progressFill: $("progressFill"), progressText: $("progressText"),
    clearDone: $("clearDone"), toasts: $("toasts"), nav: $("nav")
  };

  /* ---------- State ---------- */
  let tasks = load();
  let filter = "all";
  let query = "";
  let sortBy = "date-asc";
  let editingId = null;
  let newId = null;
  const shown = {}; // last displayed stat numbers, for count-up animation

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(data) ? data.filter(t => t && t.id && t.name && t.deadline) : [];
    } catch { return []; }
  }
  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); } catch {}
  }
  function commit() { persist(); render(); }

  /* ---------- Date helpers ---------- */
  function todayISO() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function dayDiff(iso) {
    const a = new Date(iso + "T00:00:00"), b = new Date(todayISO() + "T00:00:00");
    return Math.round((a - b) / 86400000);
  }
  function statusOf(t) {
    if (t.completed) return "complete";
    return t.deadline < todayISO() ? "overdue" : "pending";
  }
  function readableDate(v) {
    return new Date(v + "T00:00:00").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }
  function dueText(t) {
    if (t.completed) return "Completed";
    const d = dayDiff(t.deadline);
    if (d === 0) return "Due today";
    if (d === 1) return "Due tomorrow";
    if (d > 1) return "Due in " + d + " days";
    if (d === -1) return "1 day overdue";
    return Math.abs(d) + " days overdue";
  }
  function makeId() {
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
  }

  /* ---------- Small UI helpers ---------- */
  function countTo(el, key, target) {
    const from = shown[key] ?? 0;
    shown[key] = target;
    if (from === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = target; return;
    }
    const start = performance.now(), dur = 500;
    (function step(now) {
      const p = Math.min((now - start) / dur, 1);
      el.textContent = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    })(start);
  }

  function toast(message, actionLabel, action) {
    const t = document.createElement("div");
    t.className = "toast";
    const span = document.createElement("span");
    span.textContent = message;
    t.appendChild(span);
    let timer;
    const close = () => { clearTimeout(timer); t.classList.add("out"); setTimeout(() => t.remove(), 300); };
    if (actionLabel) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = actionLabel;
      b.addEventListener("click", () => { action(); close(); });
      t.appendChild(b);
    }
    els.toasts.appendChild(t);
    timer = setTimeout(close, 4500);
  }

  /* ---------- Rendering ---------- */
  function render() {
    const counts = { pending: 0, overdue: 0, complete: 0 };
    tasks.forEach(t => counts[statusOf(t)]++);
    const total = tasks.length;

    countTo(els.total, "total", total);
    countTo(els.pending, "pending", counts.pending);
    countTo(els.overdue, "overdue", counts.overdue);
    countTo(els.complete, "complete", counts.complete);
    els.fAll.textContent = total;
    els.fPending.textContent = counts.pending;
    els.fOverdue.textContent = counts.overdue;
    els.fComplete.textContent = counts.complete;

    const pct = total ? Math.round((counts.complete / total) * 100) : 0;
    els.progressFill.style.width = pct + "%";
    els.progressText.textContent = pct + "%";

    const q = query.trim().toLowerCase();
    const visible = tasks
      .filter(t => (filter === "all" || statusOf(t) === filter) && (!q || t.name.toLowerCase().includes(q)))
      .sort(sorter);

    els.list.innerHTML = "";
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      const icon = document.createElement("b");
      icon.textContent = total ? "🔍" : "✨";
      const msg = document.createElement("span");
      msg.textContent = total ? "No tasks match this view." : "No tasks yet. Add your first task above!";
      empty.append(icon, msg);
      els.list.appendChild(empty);
      return;
    }
    visible.forEach(t => els.list.appendChild(buildTask(t)));
    newId = null;
  }

  function sorter(a, b) {
    switch (sortBy) {
      case "date-desc": return b.deadline.localeCompare(a.deadline);
      case "name": return a.name.localeCompare(b.name);
      case "added": return (b.created || 0) - (a.created || 0);
      default: return a.deadline.localeCompare(b.deadline);
    }
  }

  function button(text, cls, onClick, label) {
    const b = document.createElement("button");
    b.type = "button"; b.className = cls; b.textContent = text;
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", onClick);
    return b;
  }

  function buildTask(t) {
    const status = statusOf(t);
    const el = document.createElement("article");
    el.className = "task" + (t.completed ? " done" : "") + (status === "overdue" ? " overdue-card" : "") + (t.id === newId ? " enter" : "");
    el.dataset.id = t.id;

    const main = document.createElement("div");
    main.className = "task-main";
    const actions = document.createElement("div");
    actions.className = "task-actions";

    if (editingId === t.id) {
      const f = document.createElement("form");
      f.className = "edit-form";
      f.style.display = "grid";
      const n = document.createElement("input");
      n.type = "text"; n.value = t.name; n.maxLength = 100; n.required = true; n.setAttribute("aria-label", "Task name");
      const d = document.createElement("input");
      d.type = "date"; d.value = t.deadline; d.required = true; d.setAttribute("aria-label", "Deadline");
      f.append(n, d);
      f.addEventListener("submit", e => { e.preventDefault(); saveEdit(t.id, n.value, d.value); });
      f.addEventListener("keydown", e => { if (e.key === "Escape") { editingId = null; render(); } });
      main.appendChild(f);
      actions.append(
        button("Save", "small secondary", () => f.requestSubmit()),
        button("Cancel", "small", () => { editingId = null; render(); })
      );
      setTimeout(() => n.focus(), 0);
    } else {
      const check = button("✓", "check", () => toggle(t.id), t.completed ? "Reopen task" : "Mark task complete");
      const info = document.createElement("div");
      const title = document.createElement("div");
      title.className = "task-name"; title.textContent = t.name;
      const date = document.createElement("div");
      date.className = "task-date";
      date.textContent = "Deadline: " + readableDate(t.deadline) + " · " + dueText(t);
      info.append(title, date);
      main.append(check, info);

      const badge = document.createElement("span");
      badge.className = "status " + status;
      badge.textContent = status[0].toUpperCase() + status.slice(1);
      actions.append(
        badge,
        button(t.completed ? "Reopen" : "Mark Complete", "small secondary", () => toggle(t.id)),
        button("Edit", "small", () => { editingId = t.id; render(); }),
        button("Delete", "small delete", () => remove(t.id))
      );
    }
    el.append(main, actions);
    return el;
  }

  /* ---------- Actions ---------- */
  function toggle(id) {
    tasks = tasks.map(t => t.id === id ? { ...t, completed: !t.completed } : t);
    commit();
  }

  function saveEdit(id, name, deadline) {
    name = name.trim();
    if (!name || !deadline) return;
    tasks = tasks.map(t => t.id === id ? { ...t, name, deadline } : t);
    editingId = null;
    commit();
    toast("Task updated");
  }

  function remove(id) {
    const index = tasks.findIndex(t => t.id === id);
    if (index < 0) return;
    const removed = tasks[index];
    const card = els.list.querySelector('[data-id="' + id + '"]');
    const finish = () => {
      tasks = tasks.filter(t => t.id !== id);
      commit();
      toast("Task deleted", "Undo", () => {
        tasks.splice(Math.min(index, tasks.length), 0, removed);
        commit();
      });
    };
    if (card) { card.classList.add("leaving"); setTimeout(finish, 260); } else finish();
  }

  /* ---------- Events ---------- */
  els.form.addEventListener("submit", e => {
    e.preventDefault();
    const name = els.name.value.trim();
    const deadline = els.date.value;
    if (!name || !deadline) return;
    const task = { id: makeId(), name, deadline, completed: false, created: Date.now() };
    newId = task.id;
    tasks.push(task);
    els.name.value = "";
    els.date.value = "";
    commit();
    toast("Task added");
    els.name.focus();
  });

  document.querySelectorAll("[data-filter]").forEach(b => {
    b.addEventListener("click", () => {
      filter = b.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach(x => x.classList.toggle("active", x === b));
      render();
    });
  });

  let searchTimer;
  els.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { query = els.search.value; render(); }, 120);
  });
  els.sort.addEventListener("change", () => { sortBy = els.sort.value; render(); });

  els.clearDone.addEventListener("click", () => {
    const done = tasks.filter(t => t.completed);
    if (!done.length) { toast("No completed tasks to clear"); return; }
    const before = tasks.slice();
    tasks = tasks.filter(t => !t.completed);
    commit();
    toast(done.length + " completed task" + (done.length > 1 ? "s" : "") + " cleared", "Undo", () => { tasks = before; commit(); });
  });

  // Press "/" to jump to search (unless already typing)
  document.addEventListener("keydown", e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === "/" && !typing) { e.preventDefault(); els.search.focus(); els.search.scrollIntoView({ block: "center" }); }
  });

  // Keep tabs in sync
  window.addEventListener("storage", e => { if (e.key === STORAGE_KEY) { tasks = load(); render(); } });

  /* ---------- Polish: min date, header, nav highlight, reveal, midnight refresh ---------- */
  els.date.min = todayISO();
  els.date.value = ""; // user picks; min stops past dates for new tasks

  const onScroll = () => els.nav.classList.toggle("scrolled", window.scrollY > 12);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add("visible"); io.unobserve(en.target); } });
    }, { threshold: 0.12 });
    reveals.forEach(r => io.observe(r));
  } else reveals.forEach(r => r.classList.add("visible"));

  const links = [...document.querySelectorAll(".nav-links a")];
  if ("IntersectionObserver" in window) {
    const spy = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) links.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + en.target.id));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    ["top", "overview", "add", "list"].forEach(id => { const s = $(id); if (s) spy.observe(s); });
  }

  // Re-check overdue status every minute (handles midnight rollover)
  let lastDay = todayISO();
  setInterval(() => {
    const d = todayISO();
    if (d !== lastDay) { lastDay = d; els.date.min = d; render(); }
  }, 60000);

  render();
})();
