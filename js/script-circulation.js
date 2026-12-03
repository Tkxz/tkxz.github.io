let inventoryPage = 1;
let selectedInventoryRequestId = null;
let selectedInventoryLoanId = null;
let inventoryDefaultSelectionApplied = false;

function renderInventory(resetPage = false) {
  renderPublisherOptions("#inventory-publisher-filter");
  const query = $("#inventory-search").value.trim().toLocaleLowerCase("es");
  const filter = $("#inventory-filter").value;
  const selectedPublisher = $("#inventory-publisher-filter")?.value || "all";
  const books = data.books.filter((book) => {
    const availability = { available: book.available > 0, low: book.available === 1, out: book.available === 0, all: true };
    const [filterType, filterValue] = filter.includes(":") ? filter.split(/:(.*)/s).slice(0, 2) : ["all", "all"];
    const matchesFilter = filterType === "status" ? Boolean(availability[filterValue])
      : filterType === "theme" ? catalogFilterCategory(book) === filterValue
        : true;
    const matchesPublisher = selectedPublisher === "all" || publisherFilterKey(book.publisher) === selectedPublisher;
    return matchesFilter && matchesPublisher && `${book.title} ${book.author} ${book.isbn} ${book.category} ${book.publisher} ${book.year}`.toLocaleLowerCase("es").includes(query);
  });
  if (resetPage) inventoryPage = 1;
  const pagination = updateBookPagination("#inventory-pagination", "#inventory-page-status", inventoryPage, books.length);
  inventoryPage = pagination.page;
  const visibleBooks = books.slice(pagination.start, pagination.start + BOOKS_PER_PAGE);
  const totalCopies = books.reduce((sum, book) => sum + Number(book.total || 0), 0);
  $("#inventory-count-summary").textContent = `${books.length} ${books.length === 1 ? "título" : "títulos"} · ${totalCopies} ${totalCopies === 1 ? "ejemplar" : "ejemplares"}`;
  $("#inventory-body").innerHTML = visibleBooks.map((book) => {
    const cover = bookCoverImageMarkup(book, "inventory-row-cover-image");
    const fallback = `<span class="inventory-row-cover-fallback cover-art ${escapeHTML(book.cover || "cover-1")}" aria-hidden="true"><span class="cover-title">${escapeHTML(book.title)}</span></span>`;
    return `<tr tabindex="0" data-inventory-book="${escapeHTML(book.id)}" aria-selected="${book.id === selectedInventoryBookId}">
      <td><div class="inventory-book-cell">${cover || fallback}<span class="inventory-book-copy"><strong>${escapeHTML(book.title)}</strong><small>${escapeHTML(book.author)}</small><small>${escapeHTML(book.publisher || "Editorial sin registrar")} · Edición ${escapeHTML(book.year || "sin registrar")}</small></span><span class="inventory-mobile-actions"><button type="button" data-edit-book="${escapeHTML(book.id)}">Ajustar</button><button type="button" class="danger-action" data-delete-book="${escapeHTML(book.id)}">Eliminar</button></span></div></td>
      <td><span class="inventory-theme">${escapeHTML(primaryCategory(book.category) || "Colección")}</span></td>
      <td><span class="inventory-theme">${escapeHTML(bookLocationLabel(book))}</span></td>
      <td class="inventory-total-cell">${book.total}</td>
      <td><span class="stock-number ${book.available === 0 ? "danger" : book.available === 1 ? "warning" : ""}">${book.available}</span></td>
      <td><div class="row-actions"><button type="button" data-edit-book="${escapeHTML(book.id)}">Ajustar</button><button type="button" class="danger-action inventory-delete-action" data-delete-book="${escapeHTML(book.id)}" aria-label="Eliminar ${escapeHTML(book.title)}">×</button></div></td>
    </tr>`;
  }).join("");
  $("#inventory-empty").hidden = books.length > 0;
  if (!inventoryDefaultSelectionApplied) {
    const nextRequest = data.requests.find((request) => request.type === "loan" && request.status === "Pendiente" && visibleBooks.some((book) => String(book.id) === String(request.bookId)));
    if (nextRequest) {
      selectedInventoryBookId = nextRequest.bookId;
      selectedInventoryRequestId = nextRequest.id;
    } else {
      const activeLoan = data.loans.find((loan) => loan.status !== "Devuelto" && visibleBooks.some((book) => String(book.id) === String(loan.bookId)));
      selectedInventoryBookId = activeLoan?.bookId || visibleBooks[0]?.id || null;
      selectedInventoryLoanId = activeLoan?.id || null;
    }
    inventoryDefaultSelectionApplied = true;
  }
  if (selectedInventoryBookId) {
    const selectedBook = books.find(({ id }) => String(id) === String(selectedInventoryBookId));
    if (selectedBook) showInventoryDetail(selectedBook);
    else closeInventoryDetail();
  }
}

function showInventoryDetail(book) {
  if (!book) return closeInventoryDetail();
  selectedInventoryBookId = book.id;
  const detail = $("#inventory-detail");
  const coverImage = coverArtworkForBook(book);
  const coverClass = escapeHTML(book.cover || "cover-1");
  const pendingRequests = data.requests.filter((request) => request.type === "loan" && request.status === "Pendiente" && String(request.bookId) === String(book.id));
  const selectedRequest = pendingRequests.find((request) => String(request.id) === String(selectedInventoryRequestId)) || pendingRequests[0] || null;
  selectedInventoryRequestId = selectedRequest?.id || null;
  const activeLoans = data.loans.filter((loan) => loan.status !== "Devuelto" && String(loan.bookId) === String(book.id));
  const selectedLoan = activeLoans.find((loan) => String(loan.id) === String(selectedInventoryLoanId)) || activeLoans[0] || null;
  selectedInventoryLoanId = selectedLoan?.id || null;
  const requestOptions = pendingRequests.map((request) => `<option value="${escapeHTML(request.id)}"${String(request.id) === String(selectedRequest?.id) ? " selected" : ""}>${escapeHTML(request.student || "Estudiante")} · Por preparar</option>`).join("");
  const requestPanel = selectedRequest ? `
    <label class="inventory-request-label" for="inventory-request-select">Movimiento del título</label>
    <select class="inventory-request-select" id="inventory-request-select" aria-label="Seleccionar solicitud de retiro">${requestOptions}</select>
    <dl class="inventory-detail-stats inventory-request-stats">
      <div><dt>Solicitante</dt><dd>${escapeHTML(selectedRequest.student || "Estudiante")}</dd></div>
      <div><dt>Fecha de solicitud</dt><dd>${escapeHTML(formatDate(selectedRequest.createdAt))}</dd></div>
      <div><dt>Ejemplares disponibles</dt><dd>${book.available} <span>de ${book.total}</span></dd></div>
    </dl>
    <div class="inventory-detail-actions">
      <button class="action-button inventory-ready-button" type="button" data-approve-request="${escapeHTML(selectedRequest.id)}"${book.available < 1 ? " disabled" : ""}>✓ <span>Marcar listo para retirar</span></button>
      <button class="secondary-button inventory-detail-edit" type="button" data-edit-book="${escapeHTML(book.id)}">Ajustar inventario</button>
    </div>` : `
    <dl class="inventory-detail-stats">
      <div><dt>Ejemplares disponibles</dt><dd>${book.available} <span>de ${book.total}</span></dd></div>
      <div><dt>En circulación</dt><dd>${Math.max(0, book.total - book.available)}</dd></div>
      <div><dt>Zona</dt><dd>${escapeHTML(bookLocationLabel(book))}</dd></div>
      <div><dt>Estado físico</dt><dd>${escapeHTML(book.condition || "Sin registrar")}</dd></div>
      <div><dt>ISBN</dt><dd>${escapeHTML(book.isbn || "Sin registrar")}</dd></div>
    </dl>
    <button class="action-button inventory-detail-edit" type="button" data-edit-book="${escapeHTML(book.id)}">Ajustar inventario</button>`;
  const activeLoanPanel = selectedLoan ? `
    <dl class="inventory-detail-stats inventory-request-stats">
      <div><dt>Solicitante</dt><dd>${escapeHTML(selectedLoan.student || "Estudiante")}</dd></div>
      <div><dt>Fecha del préstamo</dt><dd>${escapeHTML(formatDate(selectedLoan.loanDate))}</dd></div>
      <div><dt>Fecha de devolución</dt><dd>${escapeHTML(formatDate(selectedLoan.dueDate))}</dd></div>
      <div><dt>Ejemplares disponibles</dt><dd>${book.available} <span>de ${book.total}</span></dd></div>
    </dl>
    <div class="inventory-detail-actions">
      <button class="action-button inventory-return-button" type="button" data-return-loan="${escapeHTML(selectedLoan.id)}">↩ <span>Registrar devolución</span></button>
      <button class="secondary-button inventory-detail-edit" type="button" data-edit-book="${escapeHTML(book.id)}">Ajustar inventario</button>
    </div>` : null;
  $("#inventory-detail-content").innerHTML = `
    ${selectedRequest ? '<h3 class="inventory-request-title">Preparar retiro</h3>' : selectedLoan ? '<h3 class="inventory-request-title">Préstamo activo</h3>' : ""}
    <div class="inventory-detail-top">
      <div class="inventory-detail-cover ${coverImage ? "inventory-detail-cover-photo" : `cover-art ${coverClass}`}" aria-hidden="true">${coverImage ? bookCoverImageMarkup(book, "inventory-detail-cover-image") : `<span class="cover-title">${escapeHTML(book.title)}</span>`}</div>
      <div class="inventory-detail-heading">${selectedRequest ? '<span class="inventory-request-state"><span class="inventory-request-dot"></span>Por preparar</span>' : selectedLoan ? '<span class="inventory-request-state is-loan"><span class="inventory-request-dot"></span>En circulación</span>' : `<span class="inventory-detail-kicker">${escapeHTML(book.category || "Colección")}</span>`}<h4>${escapeHTML(book.title)}</h4><p>${escapeHTML(book.author)}</p><p class="inventory-edition">${escapeHTML(book.publisher || "Editorial sin registrar")} · Año de edición ${escapeHTML(book.year || "sin registrar")}</p></div>
    </div>
    ${selectedRequest ? requestPanel : selectedLoan ? activeLoanPanel : `<span class="inventory-detail-kicker inventory-detail-section-title">Ficha del libro</span>${requestPanel}`}`;
  detail.hidden = false;
  $("#inventory-body").querySelectorAll("[data-inventory-book]").forEach((row) => {
    const selected = row.dataset.inventoryBook === String(book.id);
    row.classList.toggle("fila-elegida", selected);
    row.setAttribute("aria-selected", String(selected));
  });
}

function closeInventoryDetail() {
  selectedInventoryBookId = null;
  selectedInventoryRequestId = null;
  selectedInventoryLoanId = null;
  const detail = $("#inventory-detail");
  if (detail) detail.hidden = true;
  $("#inventory-body")?.querySelectorAll("[data-inventory-book]").forEach((row) => {
    row.classList.remove("fila-elegida");
    row.setAttribute("aria-selected", "false");
  });
}

function statusPill(status) {
  const style = { Rechazada: "overdue", Vencido: "overdue", Pendiente: "pending", Aprobada: "returned", Devuelto: "returned" };
  const label = status === "Vencido" ? "Fuera de plazo" : status;
  return `<span class="status-pill ${style[status] || "active"}">${escapeHTML(label)}</span>`;
}

function renderLoans() {
  const query = $("#loan-search").value.trim().toLocaleLowerCase("es");
  const requests = [...data.requests].reverse().filter((request) =>
    request.status === "Pendiente"
    && `${request.student} ${request.bookTitle || ""}`.toLocaleLowerCase("es").includes(query));
  const requestRows = requests.map((request) => {
    const book = data.books.find((item) => item.id === request.bookId);
    const title = book?.title || request.bookTitle || "Libro eliminado";
    const type = request.type === "loan" ? "Solicitud de préstamo" : "Solicitud de devolución";
    const ticketLoan = request.ticketId ? data.loans.find((loan) => loan.ticketId === request.ticketId) : null;
    const returnTicketLoan = request.ticketId ? data.loans.find((loan) => loan.returnTicketId === request.ticketId) : null;
    const ticket = returnTicketLoan
      ? `<div class="row-actions"><span>${escapeHTML(request.ticketId)}</span><button class="table-action" type="button" data-view-return-ticket="${escapeHTML(returnTicketLoan.id)}">Ver</button></div>`
      : ticketLoan
        ? `<div class="row-actions"><span>${escapeHTML(request.ticketId)}</span><button class="table-action" type="button" data-view-ticket="${escapeHTML(ticketLoan.id)}">Ver</button></div>`
        : request.type === "loan" ? `<small>${request.status === "Pendiente" ? "Se genera al aprobar" : "No generado"}</small>` : "—";
    const approvalLabel = request.type === "return" ? "Aprobar devolución" : "Aprobar préstamo";
    const action = request.status === "Pendiente"
      ? `<div class="row-actions"><button type="button" data-approve-request="${escapeHTML(request.id)}">${approvalLabel}</button><button type="button" class="danger-action" data-reject-request="${escapeHTML(request.id)}">Rechazar</button></div>`
      : "—";
    return { date: request.createdAt || "", html: `<tr class="loan-request-row"><td><strong>${escapeHTML(request.student)}</strong></td><td>${escapeHTML(title)}</td><td>${type}</td>
      <td>${formatDate(request.createdAt)}</td><td>${formatDate(request.dueDate)}</td><td>${ticket}</td><td>${statusPill(request.status)}</td><td>${action}</td></tr>` };
  });
  const rows = requestRows.sort((a, b) => b.date.localeCompare(a.date));
  $("#loans-body").innerHTML = rows.map(({ html }) => html).join("");
  $("#loans-empty").hidden = rows.length > 0;
  $("#pending-request-count").textContent = data.requests.filter((request) => request.status === "Pendiente").length;
}

function showLoanTicket(id) {
  const loan = data.loans.find((item) => item.id === id);
  if (!loan?.ticketId) {
    toast("No hay un ticket disponible para este préstamo.", "error");
    return;
  }
  $("#ticket-heading").textContent = "Ticket de préstamo";
  $("#ticket-student-label").textContent = "Estudiante";
  $("#ticket-book-label").textContent = "Libro";
  $("#ticket-loan-date-label").textContent = "Fecha de préstamo";
  $("#ticket-due-date-label").textContent = "Fecha de devolución";
  $("#ticket-returned-field").hidden = true;
  $("#ticket-return-status-field").hidden = true;
  $("#ticket-returned-at").classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-return-status").classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-comment-field").hidden = true;
  $("#ticket-id").textContent = loan.ticketId;
  $("#ticket-student").textContent = loan.user;
  $("#ticket-book").textContent = data.books.find((book) => book.id === loan.bookId)?.title || loan.bookTitle || "Libro eliminado";
  $("#ticket-loan-date").textContent = formatDate(loan.loanDate);
  $("#ticket-due-date").textContent = formatDate(loan.dueDate);
  $("#ticket-dialog").showModal();
}

function showReturnTicket(id) {
  const loan = data.loans.find((item) => item.id === id);
  if (!loan?.returnTicketId || !loan.returnedAt) {
    toast("No hay un ticket de devolución disponible.", "error");
    return;
  }
  const late = isLateReturn(loan);
  const dateClass = late ? "return-date--late" : "return-date--on-time";
  $("#ticket-heading").textContent = "Ticket de devolución";
  $("#ticket-student-label").textContent = "Estudiante";
  $("#ticket-book-label").textContent = "Libro";
  $("#ticket-loan-date-label").textContent = "Fecha de préstamo";
  $("#ticket-due-date-label").textContent = "Fecha límite elegida";
  $("#ticket-comment-field").hidden = true;
  $("#ticket-id").textContent = loan.returnTicketId;
  $("#ticket-student").textContent = loan.user;
  $("#ticket-book").textContent = data.books.find((book) => book.id === loan.bookId)?.title || loan.bookTitle || "Libro eliminado";
  $("#ticket-loan-date").textContent = formatDate(loan.loanDate);
  $("#ticket-due-date").textContent = formatDate(loan.dueDate);
  $("#ticket-returned-at").textContent = loan.returnedAt.length === 10
    ? `${formatDate(loan.returnedAt)} (hora no registrada)`
    : dateTime.format(new Date(loan.returnedAt));
  $("#ticket-returned-at").classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-returned-at").classList.add(dateClass);
  $("#ticket-return-status").textContent = late ? "Devuelto fuera de plazo" : "Devuelto dentro del plazo";
  $("#ticket-return-status").classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-return-status").classList.add(dateClass);
  $("#ticket-returned-field").hidden = false;
  $("#ticket-return-status-field").hidden = false;
  $("#ticket-dialog").showModal();
}

function showReviewTicket(id) {
  const entry = auditEntries.find((item) => item.id === id);
  const details = entry?.details;
  if (!details?.ticketId) {
    toast("No hay un ticket disponible para esta reseña eliminada.", "error");
    return;
  }
  $("#ticket-heading").textContent = "Ticket de moderación";
  $("#ticket-student-label").textContent = "Alumno";
  $("#ticket-book-label").textContent = "Libro";
  $("#ticket-loan-date-label").textContent = "Eliminado por";
  $("#ticket-due-date-label").textContent = "Fecha de eliminación";
  $("#ticket-returned-field").hidden = true;
  $("#ticket-return-status-field").hidden = true;
  $("#ticket-returned-at").classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-return-status").classList.remove("return-date--late", "return-date--on-time");
  $("#ticket-id").textContent = details.ticketId;
  $("#ticket-student").textContent = details.studentName || "—";
  $("#ticket-book").textContent = details.bookTitle || "Libro eliminado";
  $("#ticket-loan-date").textContent = entry.actor.name;
  $("#ticket-due-date").textContent = dateTime.format(new Date(entry.at));
  $("#ticket-comment").textContent = details.comment || "";
  $("#ticket-comment-field").hidden = false;
  $("#ticket-dialog").showModal();
}

function renderStudentPanel() {
  const { loans, requests } = data;
  const readBooks = getReadBooks();
  if (!studentPanelInitialized) {
    selectedSummaryPanel = "active";
    studentActivityMode = "active";
    $("#student-read-books").hidden = true;
    $("#student-request-details").hidden = false;
    $("#student-activity").hidden = false;
    studentPanelInitialized = true;
  }
  const pendingLoans = requests.filter((request) => request.type === "loan" && request.status === "Pendiente").length;
  const activityOpen = !$("#student-request-details").hidden;
  const readBooksOpen = !$("#student-read-books").hidden;
  const currentLoans = loans.filter((loan) => loan.status !== "Devuelto")
    .sort((a, b) => String(a.dueDate || "").localeCompare(String(b.dueDate || "")));
  const desktopBooksSection = $("#student-desktop-books");
  desktopBooksSection.hidden = currentLoans.length === 0;
  $("#student-desktop-books-list").innerHTML = currentLoans.map((loan) => {
    const book = data.books.find((item) => String(item.id) === String(loan.bookId));
    const returnPending = requests.some((request) => request.type === "return" && request.loanId === loan.id && request.status === "Pendiente");
    const title = book?.title || loan.bookTitle || "Libro eliminado";
    const cover = book && coverArtworkForBook(book)
      ? bookCoverImageMarkup(book, "student-desktop-book-cover")
      : `<span class="student-desktop-book-cover-fallback cover-art ${escapeHTML(book?.cover || "cover-1")}" aria-hidden="true"><span class="cover-title">${escapeHTML(title)}</span></span>`;
    return `<article class="student-desktop-book-card">${cover}<div class="student-desktop-book-copy"><span class="student-desktop-book-status${loan.status === "Vencido" ? " is-overdue" : ""}">${loan.status === "Vencido" ? "Devolución atrasada" : "Préstamo activo"}</span><h4>${escapeHTML(title)}</h4><p>${escapeHTML(book?.author || "Autor no disponible")}</p><small class="due-date-indicator ${dueDateTone(loan.dueDate)}">Fecha límite: ${escapeHTML(formatDate(loan.dueDate))}</small></div><button class="action-button" type="button" data-return-request-loan="${escapeHTML(loan.id)}"${returnPending ? " disabled" : ""}>${returnPending ? "Devolución solicitada" : "Solicitar devolución"}</button></article>`;
  }).join("");
  $("#student-summary").innerHTML = [
    ["Préstamos activos", currentLoans.length, "Ver libros por devolver", "active"],
    ["Préstamos pendientes", pendingLoans, "Ver solicitudes pendientes", "pending"],
    ["Libros leídos", readBooks.length, "Ver libros devueltos", "read"],
  ].map(([label, count, note, key]) => key === "read"
    ? `<button class="stat-card stat-card-button" id="student-read-books-toggle" type="button" aria-controls="student-read-books" aria-expanded="${readBooksOpen}" aria-pressed="${selectedSummaryPanel === "read"}"><span>${label}</span><strong>${count}</strong><small>${note}</small></button>`
    : `<button class="stat-card stat-card-button" type="button" data-activity-mode="${key}" aria-controls="student-request-details" aria-expanded="${activityOpen && selectedSummaryPanel === key}" aria-pressed="${selectedSummaryPanel === key}"><span>${label}</span><strong>${count}</strong><small>${note}</small></button>`).join("");

  $("#student-read-list").innerHTML = readBooks.map((book) => `
    <article class="student-read-card">
      ${coverArtworkForBook(book) ? bookCoverImageMarkup(book, "student-read-cover") : `<span class="student-read-cover-fallback cover-art ${escapeHTML(book.cover || "cover-1")}" aria-hidden="true"></span>`}
      <div class="student-read-copy"><span class="read-badge">Leído</span><h4>${escapeHTML(book.title)}</h4><p>${escapeHTML(book.author || "Autor no disponible")}</p></div>
      <div class="student-read-actions">
        ${data.books.some((item) => item.id === book.id) ? `<button class="secondary-button" type="button" data-show-book-reviews="${escapeHTML(book.id)}">Ver reseñas</button><button class="action-button" type="button" data-write-review="${escapeHTML(book.id)}">Escribir reseña</button>` : '<small>Ya no está en el catálogo</small>'}
        ${book.available === null ? "" : `<button class="secondary-button rerequest-book-button" type="button" data-rerequest-book="${escapeHTML(book.id)}"${book.available < 1 ? " disabled" : ""}>${book.available > 0 ? 'Volver a pedir <span aria-hidden="true">→</span>' : "Sin ejemplares disponibles"}</button>`}
      </div>
    </article>
  `).join("");
  $("#student-read-books-empty").hidden = readBooks.length > 0;

  const rows = [
    ...requests.map((item) => ({ kind: "request", item, when: item.createdAt, dueDate: item.dueDate, ticketId: item.ticketId, ticketRequested: item.ticketRequested, label: item.type === "loan" ? "Solicitud de préstamo" : "Solicitud de devolución" })),
    ...loans.map((item) => ({ kind: "loan", item, when: item.loanDate, dueDate: item.dueDate, ticketId: item.ticketId, returnTicketId: item.returnTicketId, returnedAt: item.returnedAt, label: "Préstamo" })),
  ];
  rows.sort((a, b) => b.when.localeCompare(a.when));
  const visibleRows = rows.filter(({ kind, item }) => studentActivityMode === "active"
    ? kind === "loan" && item.status !== "Devuelto"
    : studentActivityMode === "pending"
      ? kind === "request" && item.type === "loan" && item.status === "Pendiente"
      : true);
  const activityTable = $("#student-requests-body").closest("table");
  activityTable.classList.remove("is-active-mode", "is-pending-mode", "is-history-mode");
  activityTable.classList.add(`is-${studentActivityMode}-mode`);
  $("#student-requests-count").textContent = visibleRows.length;
  const activityTitle = $("#student-requests-title");
  if (activityTitle) activityTitle.textContent = studentActivityMode === "active" ? "Préstamos activos"
    : studentActivityMode === "pending" ? "Préstamos pendientes" : "Tu actividad";
  $("#student-requests-body").innerHTML = visibleRows.map(({ item, dueDate, ticketId, returnTicketId, returnedAt, ticketRequested, label }) => {
    const book = data.books.find((entry) => entry.id === item.bookId);
    const returnTicketLoan = item.type === "return" && ticketId
      ? data.loans.find((loan) => loan.returnTicketId === ticketId)
      : null;
    const loanTicket = ticketId && item.type !== "return" ? escapeHTML(ticketId)
      : item.type === "return" ? "—"
      : ticketRequested ? (item.status === "Pendiente" ? "Al aprobar" : "No generado") : "Se genera al aprobar";
    const returnTicket = returnTicketId
      ? `<div class="row-actions"><span>${escapeHTML(returnTicketId)}</span><button class="table-action" type="button" data-view-return-ticket="${escapeHTML(item.id)}">Ver devolución</button></div>`
      : returnTicketLoan
        ? `<div class="row-actions"><span>${escapeHTML(ticketId)}</span><button class="table-action" type="button" data-view-return-ticket="${escapeHTML(returnTicketLoan.id)}">Ver devolución</button></div>`
        : "";
    const returnDate = returnedAt
      ? `<small class="return-date ${isLateReturn(item) ? "return-date--late" : "return-date--on-time"}">Real: ${escapeHTML(returnedAt.length === 10 ? `${formatDate(returnedAt)} (hora no registrada)` : dateTime.format(new Date(returnedAt)))} · ${isLateReturn(item) ? "Fuera de plazo" : "A tiempo"}</small>`
      : "";
    const ticket = returnTicket ? `${item.type === "return" ? "" : `<small>Préstamo: ${loanTicket}</small>`}${returnTicket}`
      : loanTicket;
    const readBadge = item.type !== "return" && item.status === "Devuelto" ? '<span class="read-badge">Leído</span>' : "";
    return `<tr><td><strong>${escapeHTML(book?.title || item.bookTitle || "Libro eliminado")}</strong>${readBadge}</td><td>${label}</td><td>${formatDate(item.createdAt || item.loanDate)}</td><td>${formatDate(dueDate)}${returnDate}</td><td>${ticket}</td><td>${statusPill(item.status)}</td></tr>`;
  }).join("");
  $("#student-requests-empty").textContent = studentActivityMode === "active" ? "No tienes préstamos activos."
    : studentActivityMode === "pending" ? "No tienes préstamos pendientes." : "Aún no tienes solicitudes ni préstamos registrados.";
  $("#student-requests-empty").hidden = visibleRows.length > 0;
}

function setStudentActivityExpanded(expanded, scrollToActivity = false) {
  const details = $("#student-request-details");
  const section = $("#student-activity");
  if (!details) return;
  details.hidden = !expanded;
  if (section) section.hidden = !expanded;
  document.querySelectorAll("[data-activity-mode]").forEach((button) => {
    const selected = button.dataset.activityMode === selectedSummaryPanel;
    button.setAttribute("aria-expanded", String(expanded && selected));
    button.setAttribute("aria-pressed", String(selected));
  });
  const readBooksButton = $("#student-read-books-toggle");
  const readBooksSection = $("#student-read-books");
  readBooksButton?.setAttribute("aria-expanded", String(Boolean(readBooksSection && !readBooksSection.hidden)));
  readBooksButton?.setAttribute("aria-pressed", String(selectedSummaryPanel === "read"));
  if (scrollToActivity && expanded) $("#student-activity")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function getReadBooks() {
  const returnedLoans = data.loans
    .filter((loan) => loan.status === "Devuelto")
    .sort((a, b) => (b.returnedAt || b.loanDate).localeCompare(a.returnedAt || a.loanDate));
  const booksById = new Map();
  returnedLoans.forEach((loan) => {
    if (booksById.has(loan.bookId)) return;
    const book = data.books.find((item) => item.id === loan.bookId);
    booksById.set(loan.bookId, {
      id: loan.bookId,
      title: book?.title || loan.bookTitle || "Libro eliminado",
      author: book?.author || "",
      available: book ? book.available : null,
    });
  });
  return [...booksById.values()];
}

const reviewPrefix = pageRole === "student" ? "student-" : "";
const reviewControl = (name) => $(`#${reviewPrefix}${name}`);

function renderReviews() {
  const select = reviewControl("review-book-filter");
  const bookNames = new Map(data.reviews.map((review) => [review.bookId, review.bookTitle || "Libro eliminado"]));
  data.books.forEach((book) => { bookNames.set(book.id, book.title); });
  if (select) {
    const previous = select.value;
    select.replaceChildren(new Option("Todos los libros", "all"), ...[...bookNames].map(([id, title]) => new Option(title, id)));
    if ([...select.options].some((option) => option.value === previous)) select.value = previous;
    refreshCustomSelect(select);
  }

  const bookFilter = select?.value || "all";
  const sort = reviewControl("review-sort").value;
  const reviews = data.reviews.filter((review) => bookFilter === "all" || review.bookId === bookFilter);
  reviews.sort((a, b) => {
    const ratingOrder = sort === "highest" ? b.rating - a.rating : sort === "lowest" ? a.rating - b.rating : 0;
    return ratingOrder || b.createdAt.localeCompare(a.createdAt);
  });
  reviewControl("review-list").innerHTML = reviews.map((review) => {
    const edit = review.own && data.user.role === "admin" ? `<button type="button" data-edit-review="${escapeHTML(review.id)}">Editar</button>` : "";
    const moderate = data.user.role === "admin" ? `<button type="button" class="danger-action" data-delete-review="${escapeHTML(review.id)}" aria-label="Eliminar reseña de ${escapeHTML(review.user)}">Eliminar</button>` : "";
    return `<article class="review-card">
      <div class="review-top"><div><strong>${escapeHTML(review.user)}</strong><small>${escapeHTML(bookNames.get(review.bookId))}</small></div>
      <span class="review-stars" aria-label="${review.rating} de 5 estrellas">${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}</span></div>
      <p>${escapeHTML(review.comment)}</p>
      <div class="review-bottom"><small>${formatDate(review.updatedAt || review.createdAt)}${review.updatedAt ? " · Editada" : ""}</small>
      <div class="row-actions">${edit}${moderate}</div></div></article>`;
  }).join("");
  const empty = reviewControl("reviews-empty");
  empty.hidden = reviews.length > 0;
  empty.textContent = bookFilter === "all" ? "Aún no hay reseñas publicadas." : "No hay reseñas para el libro seleccionado.";
  const reviewTools = reviewControl("review-tools");
  if (reviewTools) reviewTools.hidden = data.reviews.length === 0;
  const seeReviews = $("#student-see-reviews");
  if (seeReviews) seeReviews.hidden = data.reviews.length === 0;
  reviewControl("review-reset").disabled = bookFilter === "all" && sort === "newest";
}

function renderAll() {
  if (data.user.role === "student") {
    renderCategoryFilters();
    renderCatalog();
    renderStudentPanel();
  }
  if (data.user.role === "admin") {
    renderStats();
    renderAdminAnalytics();
    renderStudentDirectory();
    renderInventory();
    renderLoans();
  }
  renderReviews();
}

async function loadHistory() {
  if (data.user?.role !== "admin") return;
  const version = renderVersion;
  const empty = $("#audit-empty");
  empty.hidden = false;
  empty.textContent = "Cargando historial…";
  $("#audit-body").replaceChildren();
  try {
    const { entries } = await api("/audit");
    if (version !== renderVersion) return;
    auditEntries = entries;
    $("#audit-body").innerHTML = entries.map(({ id, at, action, target, actor, details }) => {
      const request = data.requests.find((item) => item.id === target.id);
      const ticketLoan = data.loans.find((loan) => loan.id === target.id)
        || (request?.ticketId && data.loans.find((loan) => loan.ticketId === request.ticketId));
      const returnTicketLoan = details?.ticketType === "return"
        ? data.loans.find((loan) => loan.id === details.loanId)
        : null;
      const ticket = details?.ticketType === "return" && returnTicketLoan
        ? `<button class="table-action" type="button" data-view-return-ticket="${escapeHTML(returnTicketLoan.id)}">Ver ticket</button>`
        : details?.ticketId
          ? `<button class="table-action" type="button" data-view-review-ticket="${escapeHTML(id)}">Ver ticket</button>`
          : ticketLoan?.ticketId
        ? `<button class="table-action" type="button" data-view-ticket="${escapeHTML(ticketLoan.id)}">Ver ticket</button>`
        : "—";
      const mobileTicket = ticket === "—" ? "" : `<span class="audit-mobile-ticket">${ticket}</span>`;
      const legacyStudentName = /^Reseña de (.+?)(?: sobre «|$)/.exec(target.label)?.[1];
      const studentName = action === "Eliminar reseña" ? details?.studentName || legacyStudentName || "—" : "—";
      const deletedComment = action === "Eliminar reseña" && details?.comment
        ? `<small>Comentario eliminado: ${escapeHTML(details.comment)}</small>`
        : "";
      return `<tr>
      <td><time datetime="${escapeHTML(at)}">${dateTime.format(new Date(at))}</time></td>
      <td>${escapeHTML(action)}</td><td>${escapeHTML(target.label)}${deletedComment}<small>${escapeHTML(target.id)}</small>${mobileTicket}</td><td>${ticket}</td><td>${escapeHTML(studentName)}</td>
      <td>${escapeHTML(actor.name)}</td><td>${escapeHTML(roleNames[actor.role] || actor.role)}</td><td>${escapeHTML(actor.identifier || "—")}</td>
    </tr>`;
    }).join("");
    empty.textContent = "Aún no hay acciones registradas.";
    empty.hidden = entries.length > 0;
  } catch (error) {
    if (version === renderVersion) displayError(error, empty);
  }
}

function activateTab(name) {
  const next = $(`.management-tab[data-panel="${name}"]`);
  if (!next || next.hidden) return;
  document.querySelectorAll(".management-tab").forEach((tab) => {
    const active = tab === next;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".management-panel").forEach((panel) => {
    const active = panel.id === `panel-${name}`;
    panel.hidden = !active;
    panel.classList.toggle("active", active);
  });
  if (name === "audit") loadHistory();
}
