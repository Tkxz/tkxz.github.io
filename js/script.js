let data = { user: null, books: [], reviews: [], requests: [], loans: [] };
let auditEntries = [];
let stateRequest = 0;
let renderVersion = 0;
let studentActivityMode = "history";
let selectedSummaryPanel = "read";
let studentPanelInitialized = false;
let selectedStudentKey = "";
let studentDirectoryView = "list";
let localApp;
const NAV_ACTIVATION_OFFSET = 48;

function toast(message, type = "success") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  $("#toast-region").append(item);
  setTimeout(() => item.remove(), 3600);
}

async function api(path, method = "GET", body) {
  localApp ||= window.BibliotecaLocal.createLocalApp({ role: pageRole, seed: window.BIBLIOTECA_DATA });
  return localApp.request(path, method, body);
}

function roleAllowsPage(role) {
  return pageRole === "student" ? role === "student" : role === "admin";
}

let sectionNavigationUpdate;
function showPageError(message = "") {
  if (!message) return;
  toast(message, "error");
  const loader = $("#page-loading");
  if (loader && !loader.hidden) {
    loader.querySelector(".loading-layout").hidden = true;
    const error = loader.querySelector(".loading-error");
    error.textContent = message;
    error.hidden = false;
    loader.setAttribute("aria-busy", "false");
  }
}

function clearRenderedData() {
  renderVersion += 1;
  studentPanelInitialized = false;
  selectedSummaryPanel = "read";
  studentActivityMode = "history";
  auditEntries = [];
  closeDatePicker();
  closeSelectPicker();
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  if (sectionNavigationUpdate) {
    window.removeEventListener("scroll", sectionNavigationUpdate);
    window.removeEventListener("resize", sectionNavigationUpdate);
    window.removeEventListener("hashchange", sectionNavigationUpdate);
    window.removeEventListener("popstate", sectionNavigationUpdate);
    sectionNavigationUpdate = null;
  }
  document.querySelectorAll("#management-form, #inventory-body, #loans-body, #requests-body, #audit-body, #student-requests-body, #management-stats, #student-summary, #book-grid, #review-list, #student-review-list, #student-name, #review-book-filter")
    .forEach((region) => region.replaceChildren());
  if ($("#student-read-books")) $("#student-read-books").hidden = true;
  if ($("#student-activity")) $("#student-activity").hidden = true;
  if ($("#student-request-details")) $("#student-request-details").hidden = true;
  ["ticket-id", "ticket-student", "ticket-book", "ticket-loan-date", "ticket-due-date", "ticket-returned-at", "ticket-return-status", "ticket-comment"].forEach((id) => {
    const field = $(`#${id}`);
    if (field) field.textContent = "";
  });
  $("#ticket-returned-field").hidden = true;
  $("#ticket-return-status-field").hidden = true;
  $("#ticket-returned-at")?.classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-return-status")?.classList.remove("return-date--late", "return-date--on-time");
  const ticketCommentField = $("#ticket-comment-field");
  if (ticketCommentField) ticketCommentField.hidden = true;
  [
    ["ticket-heading", "Ticket de préstamo"],
    ["ticket-student-label", "Estudiante"],
    ["ticket-book-label", "Libro"],
    ["ticket-loan-date-label", "Fecha de préstamo"],
    ["ticket-due-date-label", "Fecha de devolución"],
  ].forEach(([id, value]) => {
    const field = $(`#${id}`);
    if (field) field.textContent = value;
  });
  $("#management-form").onsubmit = null;
  const menuToggle = $(".menu-toggle");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Abrir menú de navegación");
  $("#main-nav").classList.remove("is-open");
}

function renderPage() {
  clearRenderedData();
  const user = data.user;
  const pageMatchesRole = Boolean(user && roleAllowsPage(user.role));
  $("#main-nav").hidden = !pageMatchesRole;
  $(".menu-toggle").hidden = !pageMatchesRole;
  document.querySelectorAll("#main-nav a, #main-nav [role='tab']").forEach((link) => { link.hidden = !pageMatchesRole; });
  $("#app-main").hidden = false;

  if (!pageMatchesRole) {
    showPageError(user ? "El perfil configurado no coincide con esta página." : "No se pudo cargar el perfil configurado para esta página.");
    return;
  }
  const pageLoading = $("#page-loading");
  if (pageLoading) pageLoading.hidden = true;

  if ($("#student-dashboard")) {
    $("#student-dashboard").hidden = false;
    $("#student-name").textContent = user.name;
  } else {
    $("#gestion").hidden = false;
    const admin = user.role === "admin";
    document.querySelectorAll("[data-admin-only]").forEach((control) => { control.hidden = !admin; });
    $("#management-kicker").textContent = "Administración bibliotecaria";
    const emphasis = document.createElement("em");
    emphasis.textContent = "la colección.";
    $("#management-heading").replaceChildren("Gestión de ", emphasis);
    $("#management-nav").textContent = "Administración";
    activateTab("inventory");
  }
  renderAll();
  setupSectionNavigation();
}

async function refreshState(applyAccess = false) {
  const request = ++stateRequest;
  const next = await api("/state").catch((error) => {
    if (request === stateRequest) throw error;
  });
  if (request !== stateRequest) return;
  const accessChanged = data.user?.id !== next.user?.id || data.user?.role !== next.user?.role;
  const stateChanged = JSON.stringify(data) !== JSON.stringify(next);
  if (applyAccess || accessChanged) {
    data = next;
    renderPage();
  } else if (stateChanged) {
    data = next;
    if (roleAllowsPage(data.user?.role)) renderAll();
  }
}
function displayError(error, region) {
  if (region) {
    region.textContent = error.message;
    region.hidden = false;
  } else {
    toast(error.message, "error");
  }
}

async function mutate(path, method, body, message) {
  const result = await api(path, method, body);
  try {
    await refreshState();
  } catch (error) {
    displayError(error);
  }
  toast(message);
  return result;
}

async function runAction(button, action, errorRegion) {
  button.disabled = true;
  if (errorRegion) errorRegion.hidden = true;
  try {
    await action();
  } catch (error) {
    displayError(error, errorRegion);
  } finally {
    button.disabled = false;
  }
}

function bookStats() {
  const total = data.books.reduce((sum, book) => sum + book.total, 0);
  const available = data.books.reduce((sum, book) => sum + book.available, 0);
  return {
    available,
    borrowed: data.loans.filter((loan) => loan.status !== "Devuelto").length,
    low: data.books.filter((book) => book.available === 1).length,
    out: data.books.filter((book) => book.available === 0).length,
  };
}

function animateStatValue(element, target) {
  const previous = Number(element.textContent || 0);
  element.dataset.value = String(target);
  const firstRender = element.dataset.initialized !== "true";
  element.dataset.initialized = "true";
  if (previous === target) {
    element.textContent = target;
    return;
  }
  const card = element.closest(".stat-card");
  if (card) {
    const direction = firstRender
      ? (card.dataset.statKey === "out" && target > 0 ? "is-decreasing" : "is-increasing")
      : target > previous ? "is-increasing" : "is-decreasing";
    card.classList.remove("is-updating", "is-trend-animating", "is-increasing", "is-decreasing");
    void card.offsetWidth;
    if (!firstRender) card.classList.add("is-updating");
    card.classList.add("is-trend-animating", direction);
    window.clearTimeout(card.highlightTimer);
    card.highlightTimer = window.setTimeout(() => card.classList.remove("is-updating", "is-trend-animating", "is-increasing", "is-decreasing"), previous === 0 ? 2050 : 1350);
  }
  if (element.counterFrame) cancelAnimationFrame(element.counterFrame);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const startedAt = performance.now() + (previous === 0 ? 180 : 0);
  const duration = reducedMotion ? 1050 : previous === 0 ? 1650 : 1050;
  const tick = (now) => {
    const progress = Math.max(0, Math.min((now - startedAt) / duration, 1));
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = Math.round(previous + (target - previous) * eased);
    if (progress < 1) element.counterFrame = requestAnimationFrame(tick);
    else element.counterFrame = null;
  };
  element.counterAnimation?.cancel();
  if (!reducedMotion) {
    element.counterAnimation = element.animate?.([
      { opacity: .55, transform: "translateY(7px) scale(.86)" },
      { opacity: 1, transform: "translateY(0) scale(1.05)", offset: .72 },
      { opacity: 1, transform: "translateY(0) scale(1)" },
    ], { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  element.counterFrame = requestAnimationFrame(tick);
}

function renderStats() {
  const stats = bookStats();
  const metrics = [
    ["titles", "Títulos registrados", data.books.length, "Colección"],
    ["available", "Ejemplares disponibles", stats.available, "En estantería"],
    ["borrowed", "Ejemplares prestados", stats.borrowed, "En circulación"],
    ["low", "Bajo stock", stats.low, "Una unidad disponible"],
    ["out", "Sin disponibilidad", stats.out, "Agotados"],
  ];
  const container = $("#management-stats");
  if (!container.querySelector("[data-stat-key]")) {
    container.innerHTML = metrics.map(([key, label, , note]) => `<article class="stat-card" data-stat-key="${key}"><span>${label}</span><strong class="stat-value" data-value="0">0</strong><small>${note}</small></article>`).join("");
  }
  metrics.forEach(([key, , value]) => {
    const card = container.querySelector(`[data-stat-key="${key}"]`);
    const number = card?.querySelector(".stat-value");
    if (key === "out") card?.classList.toggle("has-count", Number(value) > 0);
    if (number) animateStatValue(number, value);
  });
}

function bookLocationLabel(book) {
  if (book.locationType !== "Sala de clases") return "Biblioteca";
  const classroom = book.classroom || "Curso sin indicar";
  const gradeLabel = ["Pre-kínder", "Kínder"].includes(classroom) ? classroom : `${classroom} básico`;
  return `Sala de clases · ${gradeLabel}`;
}
