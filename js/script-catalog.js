function renderAdminAnalytics() {
  const requestCounts = new Map();
  const studentRequestCounts = new Map();
  for (const request of data.requests.filter((item) => item.type === "loan")) {
    if (request.bookId) requestCounts.set(request.bookId, (requestCounts.get(request.bookId) || 0) + 1);
    const studentName = String(request.student || "Estudiante").trim();
    studentRequestCounts.set(studentName, (studentRequestCounts.get(studentName) || 0) + 1);
  }
  const rankedBooks = [...requestCounts].map(([bookId, count]) => ({
    book: data.books.find((item) => String(item.id) === String(bookId)), count,
  })).filter((item) => item.book).sort((a, b) => b.count - a.count || a.book.title.localeCompare(b.book.title, "es"));
  const ratingCounts = new Map();
  const ratingSums = new Map();
  const studentReviewCounts = new Map();
  for (const review of data.reviews) {
    ratingCounts.set(review.bookId, (ratingCounts.get(review.bookId) || 0) + 1);
    ratingSums.set(review.bookId, (ratingSums.get(review.bookId) || 0) + Number(review.rating || 0));
    const studentName = String(review.user || "Estudiante").trim();
    studentReviewCounts.set(studentName, (studentReviewCounts.get(studentName) || 0) + 1);
  }
  const bestRated = [...ratingCounts].map(([bookId, count]) => ({
    book: data.books.find((item) => String(item.id) === String(bookId)),
    average: ratingSums.get(bookId) / count, count,
  })).filter((item) => item.book).sort((a, b) => b.average - a.average || b.count - a.count || a.book.title.localeCompare(b.book.title, "es"));
  const topStudents = (counts) => [...counts].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es")).slice(0, 3);
  const studentList = (rows, emptyMessage) => rows.length
    ? `<ol class="analytics-ranking">${rows.map((row) => `<li><span>${escapeHTML(row.name)}</span><strong>${row.count}</strong></li>`).join("")}</ol>`
    : `<p class="analytics-empty">${emptyMessage}</p>`;
  const cards = [
    `<article class="analytics-card"><span>Libro más pedido</span>${rankedBooks[0] ? `<strong>${escapeHTML(rankedBooks[0].book.title)}</strong><small>${rankedBooks[0].count} ${rankedBooks[0].count === 1 ? "préstamo" : "préstamos"}</small>` : '<p class="analytics-empty">Sin préstamos registrados.</p>'}</article>`,
    `<article class="analytics-card"><span>Mejor rankeado</span>${bestRated[0] ? `<strong>${escapeHTML(bestRated[0].book.title)}</strong><small>★ ${bestRated[0].average.toFixed(1)} · ${bestRated[0].count} ${bestRated[0].count === 1 ? "reseña" : "reseñas"}</small>` : '<p class="analytics-empty">Sin reseñas publicadas.</p>'}</article>`,
    `<article class="analytics-card"><span>Top estudiantes · solicitudes</span>${studentList(topStudents(studentRequestCounts), "Sin solicitudes registradas.")}</article>`,
    `<article class="analytics-card"><span>Top estudiantes · reseñas</span>${studentList(topStudents(studentReviewCounts), "Sin reseñas publicadas.")}</article>`,
  ];
  $("#admin-analytics-grid").innerHTML = cards.join("");
}

function renderStudentDirectory() {
  const students = new Map();
  const normalizeName = (value) => String(value || "").trim().toLocaleLowerCase("es").replace(/\s+/g, " ");
  for (const student of data.students || []) {
    const id = String(student.id);
    const key = `id:${id}`;
    students.set(key, { key, id, name: student.name, classroom: student.classroom || "", loans: [], requests: [], reviews: [], latest: "" });
  }
  const addActivity = (record, kind, nameValue, dateValue) => {
    const name = String(nameValue || "Estudiante").trim() || "Estudiante";
    const id = String(record.studentId || "").trim();
    const normalizedName = normalizeName(name);
    const matches = [...students.values()].filter((student) => normalizeName(student.name) === normalizedName);
    const useId = id && !(id === "local-student" && normalizedName !== "estudiante");
    const key = useId ? `id:${id}` : matches.length === 1 ? matches[0].key : `name:${normalizedName}`;
    if (!students.has(key)) students.set(key, { key, id: useId ? id : "", name, classroom: "", loans: [], requests: [], reviews: [], latest: "" });
    const student = students.get(key);
    if (student.name === "Estudiante" && name !== "Estudiante") student.name = name;
    student[kind].push(record);
    if (dateValue && dateValue > student.latest) student.latest = dateValue;
  };

  data.loans.forEach((loan) => addActivity(loan, "loans", loan.user, loan.loanDate));
  data.requests.forEach((request) => addActivity(request, "requests", request.student, request.createdAt));
  data.reviews.forEach((review) => addActivity(review, "reviews", review.user, review.updatedAt || review.createdAt));

  const query = $("#student-directory-search")?.value.trim().toLocaleLowerCase("es") || "";
  const filtered = [...students.values()]
    .filter((student) => `${student.name} ${student.id} ${student.classroom}`.toLocaleLowerCase("es").includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, "es") || a.key.localeCompare(b.key));
  const selected = studentDirectoryView === "profile" ? filtered.find((student) => student.key === selectedStudentKey) || null : null;
  selectedStudentKey = selected?.key || "";
  $("#estudiantes")?.classList.toggle("is-profile-open", Boolean(selected) && studentDirectoryView === "profile");

  $("#student-directory-list").innerHTML = filtered.map((student) => {
    const activeLoans = student.loans.filter((loan) => loan.status !== "Devuelto").length;
    const pendingRequests = student.requests.filter((request) => request.status === "Pendiente").length;
    return `<button class="student-directory-item${student.key === selectedStudentKey ? " selected" : ""}" type="button" role="option" aria-selected="${student.key === selectedStudentKey}" data-student-key="${escapeHTML(student.key)}"><span class="student-directory-avatar" aria-hidden="true">${escapeHTML(student.name.slice(0, 1).toLocaleUpperCase("es"))}</span><span class="student-directory-item-copy"><strong>${escapeHTML(student.name)}</strong><small>${student.classroom ? escapeHTML(student.classroom) : student.id === "local-student" ? "Perfil local" : student.id ? `ID ${escapeHTML(student.id)}` : "Sin identificador de cuenta"}</small></span><span class="student-directory-item-count">${activeLoans + pendingRequests}</span></button>`;
  }).join("");
  $("#student-directory-empty").hidden = filtered.length > 0;

  const empty = $("#student-profile-empty");
  const profile = $("#student-profile-content");
  if (!selected) {
    empty.textContent = filtered.length ? "Selecciona un estudiante para ver su actividad." : "No se encontraron estudiantes con esa búsqueda.";
    empty.hidden = false;
    profile.hidden = true;
    return;
  }

  empty.hidden = true;
  profile.hidden = false;
  $("#student-profile-name").textContent = selected.name;
  $("#student-profile-identifier").textContent = selected.id
    ? `Identificador registrado: ${selected.id}`
    : "Perfil agrupado por nombre; no tiene identificador de cuenta individual.";

  const activeLoans = selected.loans.filter((loan) => loan.status !== "Devuelto");
  const pendingRequests = selected.requests.filter((request) => request.status === "Pendiente");
  $("#student-profile-stats").innerHTML = [
    ["Libros prestados", activeLoans.length],
    ["Solicitudes pendientes", pendingRequests.length],
    ["Reseñas", selected.reviews.length],
  ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");

  const loanPriority = { Vencido: 1, Activo: 2, Devuelto: 4 };
  const books = [...selected.loans].sort((a, b) => (loanPriority[a.status] || 4) - (loanPriority[b.status] || 4)
    || String(a.dueDate || "").localeCompare(String(b.dueDate || ""))
    || String(b.loanDate || "").localeCompare(String(a.loanDate || "")));
  $("#student-profile-books").innerHTML = books.map((loan) => {
    const book = data.books.find((item) => String(item.id) === String(loan.bookId));
    const title = book?.title || loan.bookTitle || "Libro eliminado del catálogo";
    return `<article class="student-activity-row"><div><strong>${escapeHTML(title)}</strong><small>Préstamo: ${escapeHTML(formatDate(loan.loanDate))} · Vence: ${escapeHTML(formatDate(loan.dueDate))}</small></div>${statusPill(loan.status)}</article>`;
  }).join("");
  $("#student-profile-books-count").textContent = String(books.length);
  $("#student-profile-books-empty").hidden = books.length > 0;

  const requestPriority = { Pendiente: 3 };
  const requests = [...pendingRequests].sort((a, b) => (requestPriority[a.status] || 5) - (requestPriority[b.status] || 5)
    || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  $("#student-profile-requests").innerHTML = requests.map((request) => {
    const book = data.books.find((item) => String(item.id) === String(request.bookId));
    const title = book?.title || request.bookTitle || "Libro eliminado del catálogo";
    const movement = request.type === "return" ? "Devolución" : "Préstamo";
    return `<article class="student-activity-row"><div><strong>${escapeHTML(title)}</strong><small>${movement} · ${escapeHTML(formatDate(request.createdAt))}</small></div>${statusPill(request.status)}</article>`;
  }).join("");
  $("#student-profile-requests-count").textContent = String(requests.length);
  $("#student-profile-requests-empty").hidden = requests.length > 0;

  const reviews = [...selected.reviews].sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
  $("#student-profile-reviews").innerHTML = reviews.map((review) => {
    const book = data.books.find((item) => String(item.id) === String(review.bookId));
    const title = book?.title || review.bookTitle || "Libro eliminado del catálogo";
    const rating = Math.max(0, Math.min(5, Number(review.rating) || 0));
    return `<article class="student-profile-review"><div><strong>${escapeHTML(title)}</strong><span class="review-stars" aria-label="${rating} de 5 estrellas">${"★".repeat(rating)}${"☆".repeat(5 - rating)}</span></div><p>${escapeHTML(review.comment)}</p><small>${escapeHTML(formatDate(review.updatedAt || review.createdAt))}</small></article>`;
  }).join("");
  $("#student-profile-reviews-count").textContent = String(reviews.length);
  $("#student-profile-reviews-empty").hidden = reviews.length > 0;
}

const ratingSummaryCache = new WeakMap();
function ratingSummary(bookId) {
  let summaries = ratingSummaryCache.get(data.reviews);
  if (!summaries) {
    summaries = new Map();
    data.reviews.forEach((review) => {
      const summary = summaries.get(review.bookId) || { count: 0, average: 0 };
      summary.count += 1;
      summary.average += Number(review.rating) || 0;
      summaries.set(review.bookId, summary);
    });
    summaries.forEach((summary) => { summary.average /= summary.count; });
    ratingSummaryCache.set(data.reviews, summaries);
  }
  return summaries.get(bookId) || { count: 0, average: 0 };
}

function renderBookReviews(bookId, showAll = false) {
  const allReviews = data.reviews
    .filter((review) => review.bookId === bookId)
    .sort((a, b) => b.rating - a.rating || (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  const reviews = showAll ? allReviews : allReviews.slice(0, 3);
  const viewAllButton = $("#dialog-view-all-reviews");
  if (viewAllButton) {
    viewAllButton.dataset.bookId = bookId;
    viewAllButton.hidden = showAll;
    viewAllButton.disabled = allReviews.length === 0;
  }

  $("#dialog-review-list").innerHTML = reviews.map((review) => `
    <article class="dialog-review-card">
      <div class="dialog-review-top">
        <strong>${escapeHTML(review.user)}</strong>
        <span class="review-stars" aria-label="${review.rating} de 5 estrellas">${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}</span>
      </div>
      <p>${escapeHTML(review.comment)}</p>
      <small>${formatDate(review.updatedAt || review.createdAt)}${review.updatedAt ? " · Editada" : ""}</small>
    </article>
  `).join("");
  $("#dialog-reviews-empty").hidden = reviews.length > 0;
}

function primaryCategory(category) {
  return String(category || "").split("/")[0].trim();
}

const catalogFilterCategories = [
  "Cuentos y leyendas",
  "Divulgación",
  "Literatura Infantil",
  "Misterio y fantasía",
  "Narrativa",
  "Poesía",
  "Teatro",
];

function publisherFilterKey(value) {
  return String(value || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
}

function renderPublisherOptions(selector) {
  const select = $(selector);
  if (!select) return;
  const selected = select.value || "all";
  const publishers = new Map();
  data.books.forEach((book) => {
    const publisher = String(book.publisher || "").trim();
    const key = publisherFilterKey(publisher);
    if (key && !publishers.has(key)) publishers.set(key, publisher);
  });
  const sorted = [...publishers].sort((a, b) => a[1].localeCompare(b[1], "es"));
  select.innerHTML = `<option value="all">Todas las editoriales</option>${sorted.map(([key, publisher]) => `<option value="${escapeHTML(key)}">${escapeHTML(publisher)}</option>`).join("")}`;
  select.value = publishers.has(selected) ? selected : "all";
  refreshCustomSelect(select);
}

function catalogFilterCategory(book) {
  const category = primaryCategory(book.category).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
  if (/^(teatro|artes escenicas)/.test(category)) return "Teatro";
  if (/^(poesia|prosa poetica)/.test(category)) return "Poesía";
  if (/^(cuento|folclore|leyenda|mito|fabula)/.test(category)) return "Cuentos y leyendas";
  if (/infantil/.test(category)) return "Literatura Infantil";
  if (/^(divulgacion|biografia|ecologia|educacion|ensayo|filosofia|geografia|historia|naturaleza|no ficcion|referencia|religion)/.test(category)) return "Divulgación";
  if (/misterio|fantasia|ciencia ficcion|policial|aventura/.test(category)) return "Misterio y fantasía";
  return "Narrativa";
}

function renderCategoryFilters() {
  const filterList = $(".filter-list");
  if (!filterList) return;
  renderPublisherOptions("#publisher-filter");

  const selected = filterList.querySelector(".filter-chip.selected")?.dataset.category || "Todos";
  const counts = new Map(catalogFilterCategories.map((category) => [category, 0]));
  data.books.forEach((book) => {
    const category = catalogFilterCategory(book);
    counts.set(category, counts.get(category) + 1);
  });

  filterList.innerHTML = [
    `<button class="filter-chip${selected === "Todos" ? " selected" : ""}" type="button" data-category="Todos" aria-pressed="${selected === "Todos"}">Todos <span>${data.books.length}</span></button>`,
    ...catalogFilterCategories.map((category) => {
      const count = counts.get(category);
      return `<button class="filter-chip${selected === category ? " selected" : ""}" type="button" data-category="${escapeHTML(category)}" aria-pressed="${selected === category}">${escapeHTML(category)} <span>${count}</span></button>`;
    }),
  ].join("");

  const mobileCategory = $("#mobile-category-filter");
  if (mobileCategory) {
    mobileCategory.replaceChildren(
      new Option("Todas las categorías", "Todos"),
      ...catalogFilterCategories.map((category) => new Option(`${category} (${counts.get(category)})`, category)),
    );
    mobileCategory.value = selected;
    refreshCustomSelect(mobileCategory);
  }

  if (selected !== "Todos" && !counts.has(selected)) {
    const todos = filterList.querySelector("[data-category='Todos']");
    filterList.querySelector(".selected")?.classList.remove("selected");
    todos?.classList.add("selected");
    todos?.setAttribute("aria-pressed", "true");
  }

  requestAnimationFrame(() => {
    const active = filterList.querySelector(".filter-chip.selected");
    if (!active) return;
    const listRect = filterList.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    if (activeRect.right > listRect.right) filterList.scrollLeft += activeRect.right - listRect.right + 8;
    if (activeRect.left < listRect.left) filterList.scrollLeft -= listRect.left - activeRect.left + 8;
  });
}

const BOOKS_PER_PAGE = 15;
let catalogPage = 1;
let selectedInventoryBookId = null;
const mobileShelfPages = new Map();

function updateBookPagination(containerSelector, statusSelector, currentPage, totalItems) {
  const pageCount = Math.max(1, Math.ceil(totalItems / BOOKS_PER_PAGE));
  const page = Math.min(currentPage, pageCount);
  const pagination = $(containerSelector);
  pagination.hidden = pageCount <= 1;
  $(statusSelector).textContent = `Página ${page} de ${pageCount}`;
  pagination.querySelector('[data-page="previous"]').disabled = page === 1;
  pagination.querySelector('[data-page="next"]').disabled = page === pageCount;
  return { page, start: (page - 1) * BOOKS_PER_PAGE };
}

function renderMobileMyBooks() {
  const section = $("#mobile-my-books");
  const list = $("#mobile-my-books-list");
  if (!section || !list) return [];
  const requested = data.requests
    .filter((item) => item.type === "loan" && (item.status === "Pendiente"
      || (item.status === "Aprobada" && !data.loans.some((loan) => item.ticketId && loan.ticketId === item.ticketId))))
    .map((item) => ({
      book: data.books.find((book) => book.id === item.bookId),
      title: item.bookTitle,
      status: item.status === "Aprobada" ? "Listo para retirar" : "Solicitud pendiente",
      date: item.dueDate || item.createdAt,
      dateLabel: item.status === "Aprobada" ? "Próximo retiro" : "Solicitud enviada",
      icon: item.status === "Aprobada" ? "✓" : "◷",
    }));
  const borrowed = data.loans
    .filter((item) => item.status !== "Devuelto")
    .map((item) => ({
      book: data.books.find((book) => book.id === item.bookId),
      loanId: item.id,
      returnPending: data.requests.some((request) => request.type === "return" && request.loanId === item.id && request.status === "Pendiente"),
      title: item.bookTitle,
      status: item.status === "Vencido" ? "Devolución pendiente" : "Préstamo activo",
      date: item.dueDate || item.loanDate,
      dateLabel: item.status === "Vencido" ? "Fecha de devolución" : "Próxima devolución",
      icon: item.status === "Vencido" ? "!" : "↗",
    }));
  const items = [...requested, ...borrowed]
    .filter((item) => item.title || item.book)
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  list.innerHTML = items.length ? items.map(({ book, title, status, date, dateLabel, icon, loanId, returnPending }) => `
    <article class="mobile-my-book-card${status === "Listo para retirar" ? " is-ready" : ""}${loanId ? " is-selectable" : ""}"${loanId ? ` role="button" tabindex="0" data-open-return-loan="${escapeHTML(loanId)}" aria-label="Ver ${escapeHTML(book?.title || title || "libro")} y solicitar devolución"` : ""}>
      <div class="mobile-my-book-copy">
        <div class="mobile-my-book-status"><span aria-hidden="true">${icon}</span>${status}</div>
        <h4>${escapeHTML(book?.title || title || "Libro")}</h4>
        <p>${escapeHTML(book?.author || "Biblioteca escolar")}</p>
        ${date ? `<small class="due-date-indicator ${loanId ? dueDateTone(date) : ""}"><strong>${escapeHTML(dateLabel)}</strong> · ${escapeHTML(formatDate(String(date).slice(0, 10)))}</small>` : ""}
        ${loanId ? `<span class="mobile-my-book-open-hint">${returnPending ? "Ver solicitud de devolución" : "Ver libro y solicitar devolución"}</span>` : ""}
      </div>
      ${book ? (bookCoverImageMarkup(book, "mobile-my-book-cover") || `<span class="mobile-my-book-cover-fallback cover-art ${escapeHTML(book.cover || "cover-1")}" aria-hidden="true"></span>`) : ""}
    </article>`).join("") : '<p class="mobile-my-books-empty">Aún no tienes libros en seguimiento. Encuentra tu próxima lectura.</p>';
  section.hidden = false;
  return items.map((item) => item.book).filter(Boolean);
}

function renderMobileBookShelves(books) {
  const shelves = $("#mobile-book-shelves");
  if (!shelves) return;
  const booksPerPage = 6;
  const readBookIds = new Set(getReadBooks().map((book) => book.id));
  const mobileShelfGroups = [
    ["Cuentos y leyendas", ["Cuentos y leyendas"]],
    ["Narrativa y aventuras", ["Narrativa", "Misterio y fantasía"]],
    ["Literatura Infantil", ["Literatura Infantil"]],
    ["Divulgación", ["Divulgación"]],
    ["Poesía", ["Poesía"]],
    ["Teatro", ["Teatro"]],
  ];
  shelves.innerHTML = mobileShelfGroups.map(([label, categories]) => {
    const booksInCategory = books.filter((book) => categories.includes(catalogFilterCategory(book)));
    if (!booksInCategory.length) return "";
    const pageCount = Math.ceil(booksInCategory.length / booksPerPage);
    const page = Math.min(mobileShelfPages.get(label) || 0, pageCount - 1);
    mobileShelfPages.set(label, page);
    const pageStart = page * booksPerPage;
    const shelfBooks = booksInCategory.slice(pageStart, pageStart + booksPerPage);
    const shelfCount = `${pageStart + 1}–${pageStart + shelfBooks.length} de ${booksInCategory.length} ${booksInCategory.length === 1 ? "título" : "títulos"}`;
    const controls = pageCount > 1 ? `<div class="mobile-shelf-controls"><button type="button" data-shelf-page="-1" aria-label="Mostrar los seis libros anteriores de ${escapeHTML(label)}"${page === 0 ? " disabled" : ""}>‹</button><button type="button" data-shelf-page="1" aria-label="Mostrar los siguientes seis libros de ${escapeHTML(label)}"${page === pageCount - 1 ? " disabled" : ""}>›</button></div>` : "";
    return `<section class="mobile-book-shelf" data-shelf="${escapeHTML(label)}" aria-label="${escapeHTML(label)}">
      <div class="mobile-shelf-heading"><h3>${escapeHTML(label)}<small aria-live="polite">${shelfCount}</small></h3>${controls}</div>
      <div class="mobile-shelf-scroll">${shelfBooks.map((book) => {
        const shelfCover = bookCoverImageMarkup(book, "mobile-shelf-cover");
        const image = shelfCover ? `<span class="mobile-shelf-frame">${shelfCover}</span>` : "";
        const fallback = `<span class="mobile-shelf-cover-fallback cover-art ${escapeHTML(book.cover || "cover-1")}" aria-hidden="true"><span class="cover-title">${escapeHTML(book.title)}</span></span>`;
        const availability = book.available > 0 ? "Disponible" : "Lista de espera";
        return `<button class="mobile-book-tile${readBookIds.has(book.id) ? " is-read" : ""}" type="button" data-book="${escapeHTML(book.id)}" aria-label="Ver ${escapeHTML(book.title)} de ${escapeHTML(book.author)}">
          ${image || fallback}<strong>${escapeHTML(book.title)}</strong><span>${escapeHTML(book.author)}</span><small class="mobile-tile-availability${book.available > 0 ? " is-available" : " is-waiting"}">${availability}</small><small class="mobile-tile-action">Ver detalles ↗</small><small class="mobile-tile-edition">${escapeHTML(book.publisher || "Editorial sin registrar")} · ${escapeHTML(book.year || "Edición sin registrar")}</small>
        </button>`;
      }).join("")}</div>
    </section>`;
  }).join("");
}

function catalogPopularity() {
  const counts = new Map();
  data.requests.filter((request) => request.type === "loan").forEach((request) => {
    const id = String(request.bookId || "");
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  });
  return counts;
}

function renderCatalogPicks() {
  const section = $("#catalog-picks");
  const list = $("#catalog-picks-list");
  if (!section || !list) return [];
  const popularity = catalogPopularity();
  const hasSignals = popularity.size > 0 || data.reviews.length > 0;
  const description = $("#catalog-picks .catalog-picks-heading p");
  if (description) description.textContent = hasSignals
    ? "Títulos disponibles, ordenados según las solicitudes y reseñas de estudiantes."
    : "Títulos disponibles para explorar la colección.";
  const picks = [...data.books].filter((book) => Number(book.available) > 0)
    .sort((a, b) => (popularity.get(String(b.id)) || 0) - (popularity.get(String(a.id)) || 0)
      || ratingSummary(b.id).average - ratingSummary(a.id).average
      || Number(b.available) - Number(a.available)
      || a.title.localeCompare(b.title, "es"))
    .slice(0, 5);
  section.hidden = picks.length === 0;
  list.innerHTML = picks.map((book) => {
    const cover = bookCoverImageMarkup(book, "catalog-pick-cover");
    const fallback = `<span class="catalog-pick-cover-fallback cover-art ${escapeHTML(book.cover || "cover-1")}" aria-hidden="true"><span class="cover-title">${escapeHTML(book.title)}</span></span>`;
    const rating = ratingSummary(book.id);
    return `<button class="catalog-pick" type="button" data-book="${escapeHTML(book.id)}" aria-label="Ver detalles de ${escapeHTML(book.title)}">
      ${cover || fallback}<span class="catalog-pick-copy"><strong>${escapeHTML(book.title)}</strong><small>${escapeHTML(book.author)}</small><small class="catalog-pick-meta">${rating.count ? `★ ${rating.average.toFixed(1)} · ` : ""}${book.available} ${book.available === 1 ? "ejemplar disponible" : "ejemplares disponibles"}</small></span>
    </button>`;
  }).join("");
  return picks;
}

function sortCatalogBooks(books, sortMode) {
  const popularity = catalogPopularity();
  return [...books].sort((a, b) => {
    if (sortMode === "title") return a.title.localeCompare(b.title, "es");
    if (sortMode === "available") return Number(b.available) - Number(a.available) || a.title.localeCompare(b.title, "es");
    if (sortMode === "popular") return (popularity.get(String(b.id)) || 0) - (popularity.get(String(a.id)) || 0)
      || ratingSummary(b.id).average - ratingSummary(a.id).average || a.title.localeCompare(b.title, "es");
    return (popularity.get(String(b.id)) || 0) - (popularity.get(String(a.id)) || 0)
      || ratingSummary(b.id).average - ratingSummary(a.id).average
      || Number(b.available) - Number(a.available)
      || a.title.localeCompare(b.title, "es");
  });
}

function renderCatalog(resetScroll = false) {
  const grid = $("#book-grid");
  if (!grid) return;
  renderPublisherOptions("#publisher-filter");
  const query = $("#book-search").value.trim().toLocaleLowerCase("es");
  const selected = $(".filter-chip.selected")?.dataset.category || "Todos";
  const selectedPublisher = $("#publisher-filter")?.value || "all";
  const sortMode = $("#catalog-sort")?.value || "recommended";
  const availableOnly = Boolean($("#available-only")?.checked);
  const readBookIds = new Set(getReadBooks().map((book) => book.id));
  const matching = data.books.filter((book) =>
    (selected === "Todos" || catalogFilterCategory(book) === selected)
    && (selectedPublisher === "all" || publisherFilterKey(book.publisher) === selectedPublisher)
    && (!availableOnly || book.available > 0)
    && `${book.title} ${book.author} ${book.category} ${book.isbn} ${book.publisher} ${book.year}`.toLocaleLowerCase("es").includes(query)
  );
  const visible = sortCatalogBooks(matching, sortMode);
  if (resetScroll) {
    catalogPage = 1;
    mobileShelfPages.clear();
  }
  const pagination = updateBookPagination("#catalog-pagination", "#catalog-page-status", catalogPage, visible.length);
  catalogPage = pagination.page;
  const pageBooks = visible.slice(pagination.start, pagination.start + BOOKS_PER_PAGE);
  const picksSection = $("#catalog-picks");
  const hasFilters = Boolean(query || selected !== "Todos" || selectedPublisher !== "all" || availableOnly);
  if (picksSection) picksSection.hidden = hasFilters;
  if (!hasFilters) renderCatalogPicks();
  grid.innerHTML = pageBooks.map((book) => {
    const rating = ratingSummary(book.id);
    const isRead = readBookIds.has(book.id);
    const coverImage = coverArtworkForBook(book);
    const coverMarkup = bookCoverImageMarkup(book, "book-cover-image");
    const availabilityClass = book.available > 0 ? "is-available" : "is-unavailable";
    const availabilityLabel = book.available > 0 ? `${book.available} disponibles` : "Sin disponibilidad";
    return `<article class="book-card${isRead ? " is-read" : ""}">
      <div class="book-card-top"><span class="book-category">${escapeHTML(book.category)}</span>${isRead ? '<span class="read-badge"><span aria-hidden="true">✓</span> Leído</span>' : ""}</div>
      <button class="book-cover ${coverImage ? "book-cover-photo" : `cover-art ${escapeHTML(book.cover || "cover-1")}`}" type="button" data-book="${escapeHTML(book.id)}" aria-label="Ver detalles de ${escapeHTML(book.title)}">${coverImage ? coverMarkup : `<span class="cover-title">${escapeHTML(book.title)}</span><span class="cover-author">${escapeHTML(book.author)}</span>`}</button>
      <div class="book-info"><div><h3>${escapeHTML(book.title)}</h3><p class="book-author">${escapeHTML(book.author)}</p><p class="catalog-availability ${availabilityClass}"><span aria-hidden="true"></span>${availabilityLabel}</p><button class="book-arrow" type="button" data-book="${escapeHTML(book.id)}" aria-label="Ver detalles y opciones de préstamo de ${escapeHTML(book.title)}">Ver detalles ↗</button><p class="catalog-rating">${rating.count ? `★ ${rating.average.toFixed(1)} (${rating.count} reseñas)` : "Sin valoraciones"}</p><div class="catalog-secondary-meta"><p class="catalog-edition">${escapeHTML(book.publisher || "Editorial sin registrar")} · Edición ${escapeHTML(book.year || "sin registrar")}</p><p class="catalog-location">${escapeHTML(bookLocationLabel(book))}</p></div></div></div></article>`;
  }).join("");
  renderMobileBookShelves(visible);
  renderMobileMyBooks();
  const scroll = $("#catalog-scroll");
  scroll.hidden = visible.length === 0;
  if (resetScroll) scroll.scrollTop = 0;
  $("#empty-state").hidden = visible.length > 0;
  $("#results-count").textContent = visible.length
    ? `${visible.length} ${visible.length === 1 ? "libro encontrado" : "libros encontrados"}`
    : "0 libros encontrados";
  const totalCount = $(".filter-chip[data-category='Todos'] span");
  if (totalCount) totalCount.textContent = data.books.length;
}

function showBookDetails(id, returnLoanId = null) {
  const book = data.books.find((item) => item.id === id);
  if (!book) return;
  const cover = $("#dialog-cover");
  const coverImage = coverArtworkForBook(book);
  cover.className = `dialog-cover${coverImage ? " dialog-cover-photo" : ` cover-art ${book.cover || "cover-1"}`}`;
  cover.innerHTML = coverImage ? bookCoverImageMarkup(book, "dialog-cover-image") : `<span class="cover-title">${escapeHTML(book.title)}</span><span class="cover-author">${escapeHTML(book.author)}</span>`;
  $("#book-dialog").dataset.bookId = book.id;
  $("#dialog-category").textContent = book.category;
  $("#dialog-title").textContent = book.title;
  $("#dialog-author").textContent = `Por ${book.author}`;
  $("#dialog-description").textContent = book.description || "Sin descripción disponible.";
  const rating = ratingSummary(book.id);
  $("#dialog-meta").textContent = [book.publisher ? `Editorial: ${book.publisher}` : "Editorial sin registrar", book.year ? `Año de edición: ${book.year}` : "Año de edición sin registrar", book.pages, bookLocationLabel(book), `Estado físico: ${book.condition || "No especificado"}`, book.isbn ? `ISBN: ${book.isbn}` : "ISBN no registrado", rating.count ? `★ ${rating.average.toFixed(1)}/5 (${rating.count} reseñas)` : "Sin valoraciones"].filter(Boolean).join(" · ");
  renderBookReviews(book.id);
  const availabilityNote = $(".availability-note");
  availabilityNote.classList.toggle("is-unavailable", Number(book.available) < 1);
  availabilityNote.textContent = Number(book.available) > 0
    ? `${book.available} ${book.available === 1 ? "ejemplar disponible" : "ejemplares disponibles"} para solicitar.`
    : "Sin ejemplares disponibles ahora.";
  const alternatives = $("#dialog-alternatives");
  if (Number(book.available) < 1) {
    const alternativesList = data.books.filter((candidate) => String(candidate.id) !== String(book.id)
      && Number(candidate.available) > 0 && catalogFilterCategory(candidate) === catalogFilterCategory(book));
    const suggestions = (alternativesList.length ? alternativesList : data.books.filter((candidate) => String(candidate.id) !== String(book.id) && Number(candidate.available) > 0))
      .sort((a, b) => ratingSummary(b.id).average - ratingSummary(a.id).average || Number(b.available) - Number(a.available) || a.title.localeCompare(b.title, "es"))
      .slice(0, 3);
    alternatives.hidden = suggestions.length === 0;
    alternatives.innerHTML = suggestions.length
      ? `<h3>Prueba también</h3><div class="dialog-alternatives-list">${suggestions.map((candidate) => `<button type="button" data-book="${escapeHTML(candidate.id)}"><strong>${escapeHTML(candidate.title)}</strong><span>${escapeHTML(candidate.author)} · ${candidate.available} disponibles</span></button>`).join("")}</div>`
      : "";
  } else {
    alternatives.hidden = true;
    alternatives.innerHTML = "";
  }
  $("#student-loan-form")?.remove();
  $("#student-return-form")?.remove();
  if (data.user?.role === "student") {
    if (returnLoanId) {
      const loan = data.loans.find((item) => item.id === returnLoanId && item.status !== "Devuelto");
      if (loan) {
        const returnPending = data.requests.some((request) => request.type === "return" && request.loanId === loan.id && request.status === "Pendiente");
        const form = document.createElement("form");
        form.id = "student-return-form";
        form.className = "student-loan-form";
        const submit = document.createElement("button");
        submit.id = "student-return-request";
        submit.className = "action-button";
        submit.type = "submit";
        submit.textContent = returnPending ? "Devolución solicitada" : "Solicitar devolución";
        submit.disabled = returnPending;
        const errorRegion = document.createElement("p");
        errorRegion.className = "form-error";
        errorRegion.setAttribute("role", "alert");
        errorRegion.hidden = true;
        form.append(errorRegion, submit);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          runAction(submit, async () => {
            await mutate("/requests", "POST", { type: "return", loanId: loan.id }, "Solicitud de devolución enviada. Espera la confirmación de biblioteca.");
            if (form.isConnected) $("#book-dialog").close();
          }, errorRegion);
        });
        $(".dialog-copy").append(form);
      }
    } else {
      if (Number(book.available) > 0) {
        const form = document.createElement("form");
        form.id = "student-loan-form";
        form.className = "student-loan-form";
        const dueDateField = document.createElement("label");
        dueDateField.className = "form-field";
        dueDateField.append("Fecha de devolución (máximo 14 días)");
        const dueDate = document.createElement("input");
        dueDate.type = "date";
        dueDate.name = "dueDate";
        dueDate.required = true;
        dueDate.min = dateToday();
        dueDate.max = dateAfterDays(dateToday(), 14);
        dueDate.value = dueDate.max;
        dueDateField.append(dueDate);
        attachDatePicker(dueDate);

        const errorRegion = document.createElement("p");
        errorRegion.className = "form-error";
        errorRegion.setAttribute("role", "alert");
        errorRegion.hidden = true;
        const submit = document.createElement("button");
        submit.id = "student-book-request";
        submit.className = "action-button";
        submit.type = "submit";
        submit.textContent = "Solicitar préstamo";
        form.append(dueDateField, errorRegion, submit);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          runAction(submit, async () => {
            await mutate("/requests", "POST", {
              type: "loan",
              bookId: book.id,
              dueDate: dueDate.value,
              ticketRequested: true,
            }, "Solicitud enviada. Espera la aprobación de biblioteca.");
            if (form.isConnected) $("#book-dialog").close();
          }, errorRegion);
        });
        $(".dialog-copy").append(form);
      }
    }
  }
  const dialog = $("#book-dialog");
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
