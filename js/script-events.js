function bindUI() {
  bindAdminBarcodeScanner();
  const guide = $("#usage-guide");
  const guideButton = $(".guide-toggle");
  if (guide && guideButton) {
    const steps = pageRole === "admin" ? [
      ["Inventario", "Busca o filtra libros. Usa Registrar libro para añadir ejemplares y selecciona una fila para ver su ficha."],
      ["Préstamos y devoluciones", "Revisa las solicitudes pendientes, aprueba préstamos y registra devoluciones. Desde los tickets puedes imprimir comprobantes."],
      ["Estudiantes", "Registra estudiantes aunque todavía no tengan préstamos. Selecciona un nombre para consultar su actividad."],
      ["Reseñas e historial", "Consulta las opiniones y revisa el historial de acciones desde las pestañas de administración."]
    ] : [
      ["Explorar la biblioteca", "Busca por título o usa los filtros de categoría, editorial y disponibilidad para encontrar un libro."],
      ["Solicitar un libro", "Abre la ficha de un libro disponible y envía una solicitud de préstamo. Biblioteca debe confirmar la solicitud."],
      ["Panel de estudiante", "Consulta tus solicitudes y libros leídos. Desde tu actividad puedes solicitar una devolución cuando corresponda."],
      ["Publicar una reseña", "En el panel, elige un libro para el que hayas enviado una solicitud y añade tu valoración y comentario."]
    ];
    const content = guide.querySelector(".usage-guide-content");
    const intro = document.createElement("p");
    intro.textContent = pageRole === "admin" ? "Guía rápida de administración de la biblioteca." : "Guía rápida para usar la biblioteca como estudiante.";
    content.append(intro);
    const list = document.createElement("ol");
    for (const [title, description] of steps) {
      const item = document.createElement("li");
      const heading = document.createElement("strong");
      heading.textContent = title;
      const detail = document.createElement("p");
      detail.textContent = description;
      item.append(heading, detail);
      list.append(item);
    }
    content.append(list);
    guideButton.addEventListener("click", () => guide.showModal());
    guide.querySelectorAll("[data-guide-close]").forEach((button) => button.addEventListener("click", () => guide.close()));
  }
  $("#add-student")?.addEventListener("click", addStudent);
  $("#student-directory-search")?.addEventListener("input", renderStudentDirectory);
  $("#student-directory-list")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-student-key]");
    if (!button) return;
    selectedStudentKey = button.dataset.studentKey;
    studentDirectoryView = "profile";
    renderStudentDirectory();
  });
  $("#student-profile-back")?.addEventListener("click", () => {
    studentDirectoryView = "list";
    selectedStudentKey = "";
    renderStudentDirectory();
    $("#estudiantes").scrollIntoView({ behavior: "smooth", block: "start" });
    $("#student-directory-search")?.focus({ preventScroll: true });
  });
  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || image.dataset.bookCoverImage !== "true") return;
    const fallback = image.dataset.fallbackCover;
    delete image.dataset.googleCover;
    delete image.dataset.fallbackCover;
    if (fallback && image.getAttribute("src") !== fallback) image.src = fallback;
    else image.hidden = true;
  }, true);
  document.querySelectorAll("select").forEach(attachCustomSelect);
  document.querySelectorAll(".filter-chip").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.classList.contains("selected")));
  });
  const filterList = $(".filter-list");
  filterList?.addEventListener("wheel", (event) => {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      filterList.scrollLeft += event.deltaY;
    }
  }, { passive: false });
  filterList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    const previous = $(".filter-chip.selected");
    previous?.classList.remove("selected");
    previous?.setAttribute("aria-pressed", "false");
    button.classList.add("selected");
    button.setAttribute("aria-pressed", "true");
    const mobileCategory = $("#mobile-category-filter");
    if (mobileCategory) {
      mobileCategory.value = button.dataset.category;
      refreshCustomSelect(mobileCategory);
    }
    renderCatalog(true);
  });
  $("#mobile-category-filter")?.addEventListener("change", (event) => {
    const button = [...(filterList?.querySelectorAll("[data-category]") || [])]
      .find((item) => item.dataset.category === event.target.value);
    button?.click();
  });
  $("#book-search")?.addEventListener("input", () => renderCatalog(true));
  $("#publisher-filter")?.addEventListener("change", () => renderCatalog(true));
  $("#catalog-sort")?.addEventListener("change", () => renderCatalog(true));
  $("#catalog-pagination")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    catalogPage += button.dataset.page === "next" ? 1 : -1;
    renderCatalog();
    $("#catalog-scroll").scrollTop = 0;
    $("#catalogo").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#book-grid")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-book]");
    if (button) showBookDetails(button.dataset.book);
  });
  $("#mobile-book-shelves")?.addEventListener("click", (event) => {
    const pageButton = event.target.closest("[data-shelf-page]");
    if (pageButton) {
      if (pageButton.disabled) return;
      const shelfLabel = pageButton.closest(".mobile-book-shelf")?.dataset.shelf;
      if (!shelfLabel) return;
      const currentPage = mobileShelfPages.get(shelfLabel) || 0;
      mobileShelfPages.set(shelfLabel, currentPage + Number(pageButton.dataset.shelfPage));
      renderCatalog();
      return;
    }
    const button = event.target.closest("[data-book]");
    if (button) showBookDetails(button.dataset.book);
  });
  $("#catalog-picks-list")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-book]");
    if (button) showBookDetails(button.dataset.book);
  });
  $("#dialog-alternatives")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-book]");
    if (button) showBookDetails(button.dataset.book);
  });

  $("#mobile-my-books")?.addEventListener("click", (event) => {
    const loanCard = event.target.closest("[data-open-return-loan]");
    if (loanCard) {
      const loan = data.loans.find((item) => item.id === loanCard.dataset.openReturnLoan && item.status !== "Devuelto");
      const book = loan && data.books.find((item) => item.id === loan.bookId);
      if (book) showBookDetails(book.id, loan.id);
      return;
    }
    const button = event.target.closest("[data-my-books-scroll]");
    if (!button) return;
    const list = $("#mobile-my-books-list");
    const card = list?.querySelector(".mobile-my-book-card");
    if (!list || !card) return;
    const direction = Number(button.dataset.myBooksScroll) || 1;
    const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
    list.scrollBy({ left: direction * (card.getBoundingClientRect().width + gap), behavior: "smooth" });
  });
  $("#mobile-my-books")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const loanCard = event.target.closest("[data-open-return-loan]");
    if (!loanCard || event.target !== loanCard) return;
    event.preventDefault();
    const loan = data.loans.find((item) => item.id === loanCard.dataset.openReturnLoan && item.status !== "Devuelto");
    const book = loan && data.books.find((item) => item.id === loan.bookId);
    if (book) showBookDetails(book.id, loan.id);
  });
  $("#available-only")?.addEventListener("change", () => renderCatalog(true));
  $("#book-dialog .dialog-close")?.addEventListener("click", () => $("#book-dialog").close());
  $("#dialog-view-all-reviews")?.addEventListener("click", (event) => {
    const button = event.currentTarget;
    if (button.dataset.bookId) renderBookReviews(button.dataset.bookId, true);
  });
  $(".management-tabs")?.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-panel]");
    if (tab) activateTab(tab.dataset.panel);
  });

  $("#add-book")?.addEventListener("click", () => addOrEditBook());
  $("#inventory-body")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-book]");
    const remove = event.target.closest("[data-delete-book]");
    if (edit || remove) {
      const book = data.books.find(({ id }) => String(id) === (edit?.dataset.editBook || remove?.dataset.deleteBook));
      if (!book) return;
      if (edit) addOrEditBook(book);
      if (remove) confirmBookDeletion(book);
      return;
    }
    const row = event.target.closest("[data-inventory-book]");
    const book = data.books.find(({ id }) => String(id) === row?.dataset.inventoryBook);
    if (book) showInventoryDetail(book);
  });
  $("#inventory-body")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = event.target.closest("[data-inventory-book]");
    if (!row || event.target !== row) return;
    event.preventDefault();
    const book = data.books.find(({ id }) => String(id) === row.dataset.inventoryBook);
    if (book) showInventoryDetail(book);
  });
  $("#inventory-detail")?.addEventListener("click", (event) => {
    const returnButton = event.target.closest("[data-return-loan]");
    if (returnButton) {
      if (confirm("¿Confirmar la devolución de este ejemplar?")) {
        runAction(returnButton, async () => {
          const result = await mutate(`/loans/${encodeURIComponent(returnButton.dataset.returnLoan)}/return`, "POST", undefined, "Devolución registrada. Inventario actualizado.");
          if (result?.returnTicketId) showReturnTicket(result.id);
        });
      }
      return;
    }
    const approve = event.target.closest("[data-approve-request]");
    if (approve) {
      const requestId = approve.dataset.approveRequest;
      runAction(approve, () => mutate(`/requests/${encodeURIComponent(requestId)}`, "PATCH", { approve: true }, "Préstamo aprobado y listo para retirar."));
      return;
    }
    const edit = event.target.closest("[data-edit-book]");
    if (!edit) return;
    const book = data.books.find(({ id }) => String(id) === edit.dataset.editBook);
    if (book) addOrEditBook(book);
  });
  $("#inventory-detail")?.addEventListener("change", (event) => {
    const select = event.target.closest("#inventory-request-select");
    if (!select) return;
    selectedInventoryRequestId = select.value;
    const book = data.books.find(({ id }) => String(id) === String(selectedInventoryBookId));
    if (book) showInventoryDetail(book);
  });
  $("#inventory-detail-close")?.addEventListener("click", closeInventoryDetail);
  $("#inventory-search")?.addEventListener("input", () => renderInventory(true));
  $("#inventory-filter")?.addEventListener("change", () => renderInventory(true));
  $("#inventory-publisher-filter")?.addEventListener("change", () => renderInventory(true));
  $("#inventory-pagination")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    inventoryPage += button.dataset.page === "next" ? 1 : -1;
    renderInventory();
    $("#panel-inventory .table-scroll").scrollTop = 0;
    $("#panel-inventory").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#add-loan")?.addEventListener("click", addLoan);
  $("#loans-body")?.addEventListener("click", (event) => {
    const returnTicketButton = event.target.closest("[data-view-return-ticket]");
    if (returnTicketButton) {
      showReturnTicket(returnTicketButton.dataset.viewReturnTicket);
      return;
    }
    const ticketButton = event.target.closest("[data-view-ticket]");
    if (ticketButton) {
      showLoanTicket(ticketButton.dataset.viewTicket);
      return;
    }
    const button = event.target.closest("[data-return-loan]");
    if (button && confirm("¿Confirmar la devolución de este ejemplar?")) {
      runAction(button, async () => {
        const result = await mutate(`/loans/${encodeURIComponent(button.dataset.returnLoan)}/return`, "POST", undefined, "Devolución registrada. Inventario actualizado.");
        if (result?.returnTicketId) showReturnTicket(result.id);
      });
      return;
    }
    const requestAction = event.target.closest("[data-approve-request], [data-reject-request]");
    if (!requestAction) return;
    const approve = Boolean(requestAction.dataset.approveRequest);
    const id = requestAction.dataset.approveRequest || requestAction.dataset.rejectRequest;
    runAction(requestAction, () => mutate(`/requests/${encodeURIComponent(id)}`, "PATCH", { approve }, approve ? "Solicitud aprobada." : "Solicitud rechazada."));
  });
  $("#loan-search")?.addEventListener("input", renderLoans);
  $("#student-requests-body")?.addEventListener("click", (event) => {
    const returnTicketButton = event.target.closest("[data-view-return-ticket]");
    if (returnTicketButton) showReturnTicket(returnTicketButton.dataset.viewReturnTicket);
  });
  $("#student-summary")?.addEventListener("click", (event) => {
    const readBooksButton = event.target.closest("#student-read-books-toggle");
    if (readBooksButton) {
      const section = $("#student-read-books");
      const closeReadBooks = selectedSummaryPanel === "read" && !section.hidden;
      selectedSummaryPanel = "read";
      section.hidden = closeReadBooks;
      setStudentActivityExpanded(false);
      if (!closeReadBooks) section.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const activityCard = event.target.closest("[data-activity-mode]");
    if (!activityCard) return;
    const nextMode = activityCard.dataset.activityMode;
    const shouldClose = selectedSummaryPanel === nextMode && !$("#student-request-details").hidden;
    selectedSummaryPanel = nextMode;
    if (shouldClose) {
      setStudentActivityExpanded(false);
      return;
    }
    studentActivityMode = nextMode;
    $("#student-read-books").hidden = true;
    renderStudentPanel();
    setStudentActivityExpanded(true, true);
  });
  $("#student-read-list")?.addEventListener("click", (event) => {
    const writeReviewButton = event.target.closest("[data-write-review]");
    if (writeReviewButton) {
      addReview(undefined, writeReviewButton.dataset.writeReview);
      return;
    }
    const seeReviewsButton = event.target.closest("[data-show-book-reviews]");
    if (seeReviewsButton) {
      showBookDetails(seeReviewsButton.dataset.showBookReviews);
      return;
    }
    const button = event.target.closest("[data-rerequest-book]");
    if (button) showBookDetails(button.dataset.rerequestBook);
  });
  $("#student-desktop-books-list")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-return-request-loan]");
    if (!button || button.disabled) return;
    const loanId = button.dataset.returnRequestLoan;
    runAction(button, () => mutate("/requests", "POST", { type: "return", loanId }, "Solicitud de devolución enviada. Espera la confirmación de biblioteca."));
  });
  $("#audit-body")?.addEventListener("click", (event) => {
    const returnTicketButton = event.target.closest("[data-view-return-ticket]");
    if (returnTicketButton) {
      showReturnTicket(returnTicketButton.dataset.viewReturnTicket);
      return;
    }
    const reviewTicketButton = event.target.closest("[data-view-review-ticket]");
    if (reviewTicketButton) {
      showReviewTicket(reviewTicketButton.dataset.viewReviewTicket);
      return;
    }
    const button = event.target.closest("[data-view-ticket]");
    if (button) showLoanTicket(button.dataset.viewTicket);
  });

  $(`#${reviewPrefix}add-review`)?.addEventListener("click", () => addReview());
  if (pageRole === "student") {
    $("#student-see-reviews")?.addEventListener("click", () => {
      $("#student-review-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  const bookFilter = reviewControl("review-book-filter");
  bookFilter?.addEventListener("change", renderReviews);
  reviewControl("review-sort").addEventListener("change", renderReviews);
  reviewControl("review-reset").addEventListener("click", () => {
    if (bookFilter) bookFilter.value = "all";
    const sort = reviewControl("review-sort");
    sort.value = "newest";
    if (bookFilter) refreshCustomSelect(bookFilter);
    refreshCustomSelect(sort);
    renderReviews();
    selectPickerInstances.get(bookFilter || sort)?.trigger.focus();
  });
  reviewControl("review-list").addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-review]");
    const remove = event.target.closest("[data-delete-review]");
    const review = data.reviews.find(({ id }) => id === (edit?.dataset.editReview || remove?.dataset.deleteReview));
    if (!review) return;
    if (edit && review.own) addReview(review);
    if (remove && data.user.role === "admin" && confirm(`¿Eliminar la reseña de ${review.user}?`)) {
      runAction(remove, () => mutate(`/reviews/${encodeURIComponent(review.id)}`, "DELETE", undefined, "Reseña eliminada."));
    }
  });
  $("#management-dialog-close").addEventListener("click", () => $("#management-dialog").close());
  $("#management-dialog").addEventListener("cancel", (event) => {
    if ($("#management-dialog-close").disabled) event.preventDefault();
  });
  $("#ticket-dialog-close")?.addEventListener("click", () => $("#ticket-dialog").close());
  $("#ticket-print")?.addEventListener("click", () => window.print());
}

function setupSectionNavigation() {
  if (sectionNavigationUpdate) {
    window.removeEventListener("scroll", sectionNavigationUpdate);
    window.removeEventListener("resize", sectionNavigationUpdate);
    window.removeEventListener("hashchange", sectionNavigationUpdate);
    window.removeEventListener("popstate", sectionNavigationUpdate);
  }
  const links = [...document.querySelectorAll(".main-nav .nav-link:not([hidden])")];
  const adminMobileTabs = [...document.querySelectorAll(".admin-bottom-nav [data-admin-page]")];
  const mobileStudentLinks = [...document.querySelectorAll(".student-bottom-nav .nav-link[href^='#']")];

  const setActive = (id) => {
    [...links, ...adminMobileTabs, ...mobileStudentLinks].forEach((link) => {
      const target = link.dataset.adminPage || link.getAttribute("href")?.slice(1);
      const active = target === id;
      link.classList.toggle("active", active);
      if (link.getAttribute("role") === "tab") {
        link.setAttribute("aria-selected", String(active));
        link.tabIndex = active ? 0 : -1;
      } else if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  };

  const managementPage = $("#gestion");
  const studentsPage = $("#estudiantes");
  if (pageRole === "admin" && managementPage && studentsPage) {
    const pages = [managementPage, studentsPage];
    const activateAdminPage = (pageId = location.hash.slice(1), updateHistory = false) => {
      if (typeof pageId !== "string") pageId = location.hash.slice(1);
      const currentPage = pages.find((page) => page.id === pageId) || managementPage;
      if (currentPage === studentsPage && (studentsPage.hidden || updateHistory)) {
        selectedStudentKey = "";
        studentDirectoryView = "list";
        const search = $("#student-directory-search");
        if (search) search.value = "";
        renderStudentDirectory();
      }
      if (updateHistory && location.hash !== `#${currentPage.id}`) history.pushState(null, "", `#${currentPage.id}`);
      pages.forEach((page) => { page.hidden = page !== currentPage; });
      setActive(currentPage.id);
      if (location.hash !== `#${currentPage.id}`) history.replaceState(null, "", `#${currentPage.id}`);
    };

    [$("#main-nav"), $("#admin-bottom-nav")].filter(Boolean).forEach((tablist) => {
      tablist.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-admin-page]");
        if (!tab) return;
        activateAdminPage(tab.dataset.adminPage, true);
      });
      tablist.addEventListener("keydown", (event) => {
        const tabs = [...tablist.querySelectorAll("[data-admin-page]:not([hidden])")];
        const currentIndex = tabs.indexOf(event.target.closest("[data-admin-page]"));
        if (currentIndex < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const nextIndex = event.key === "Home" ? 0
          : event.key === "End" ? tabs.length - 1
            : (currentIndex + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
        tabs[nextIndex].focus();
        tabs[nextIndex].click();
      });
    });
    sectionNavigationUpdate = activateAdminPage;
    window.addEventListener("popstate", sectionNavigationUpdate);
    activateAdminPage();
    return;
  }

  const libraryPage = $("#biblioteca");
  const studentPanelPage = $("#panel-estudiante");
  if (pageRole === "student" && libraryPage && studentPanelPage) {
    const pages = [libraryPage, studentPanelPage];
    const pageLinks = [...document.querySelectorAll("a[data-student-page]")];
    const activateStudentPage = () => {
      const currentPage = pages.find((page) => page.id === location.hash.slice(1)) || libraryPage;
      pages.forEach((page) => { page.hidden = page !== currentPage; });
      setActive(currentPage.id);
      if (location.hash !== `#${currentPage.id}`) history.replaceState(null, "", `#${currentPage.id}`);
      window.scrollTo(0, 0);
    };

    pageLinks.forEach((link) => {
      link.onclick = (event) => {
        event.preventDefault();
        if (location.hash === link.hash) activateStudentPage();
        else location.hash = link.hash;
      };
    });
    sectionNavigationUpdate = activateStudentPage;
    window.addEventListener("hashchange", sectionNavigationUpdate);
    window.addEventListener("popstate", sectionNavigationUpdate);
    activateStudentPage();
    return;
  }

  const sections = links.map((link) => $(link.getAttribute("href"))).filter((section) => section && !section.hidden);
  links.forEach((link) => {
    link.onclick = () => setActive(link.hash.slice(1));
  });
  sectionNavigationUpdate = () => {
    const activationPoint = $(".site-header").getBoundingClientRect().bottom + NAV_ACTIVATION_OFFSET;
    const current = sections.reduce((closest, section) => {
      const distance = Math.abs(section.getBoundingClientRect().top - activationPoint);
      return distance < closest.distance ? { section, distance } : closest;
    }, { section: sections[0], distance: Infinity }).section;
    setActive(current?.id);
  };

  setActive(sections.find((section) => `#${section.id}` === location.hash)?.id || sections[0]?.id);
  window.addEventListener("scroll", sectionNavigationUpdate, { passive: true });
  window.addEventListener("resize", sectionNavigationUpdate);
  sectionNavigationUpdate();
}

function setupPage() {
  const menuToggle = $(".menu-toggle");
  const mainNav = $("#main-nav");
  function showMenu(open) {
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Cerrar menú de navegación" : "Abrir menú de navegación");
    mainNav.classList.toggle("is-open", open);
  }
  menuToggle.addEventListener("click", () => showMenu(menuToggle.getAttribute("aria-expanded") !== "true"));
  mainNav.addEventListener("click", (event) => {
    if (event.target.closest("a, [role='tab']")) showMenu(false);
  });

  const themeToggle = $(".theme-toggle");
  const themeStorageKey = pageRole === "admin" ? "biblioteca-theme-admin" : "biblioteca-theme-student";
  const setTheme = (theme) => {
    const root = document.documentElement;
    root.classList.add("theme-instant");
    const isDark = theme === "dark";
    root.dataset.theme = isDark ? "dark" : "light";
    themeToggle.setAttribute("aria-pressed", String(isDark));
    themeToggle.setAttribute("aria-label", isDark ? "Activar modo claro" : "Activar modo nocturno");
    themeToggle.querySelector(".theme-toggle-icon").textContent = isDark ? "☀" : "☾";
    themeToggle.querySelector(".theme-toggle-label").textContent = isDark ? "Modo claro" : "Modo nocturno";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#121714" : "#f7f6f0");
    try { localStorage.setItem(themeStorageKey, isDark ? "dark" : "light"); } catch (error) {}
    void root.offsetHeight;
    root.classList.remove("theme-instant");
  };
  setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  themeToggle.addEventListener("click", () => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      if (dialog.id === "management-dialog" && $("#management-dialog-close").disabled) return;
      if (dialog.id === "delete-confirm-dialog" && $("#delete-confirm-submit").dataset.busy === "true") return;
      dialog.close();
    });
  });

  refreshState(true).catch((error) => showPageError(error.message));
  window.setInterval(() => {
    if (document.hidden || data.user?.role !== "admin" || document.querySelector("dialog[open]")) return;
    refreshState().catch(() => {});
  }, 15000);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) refreshState(true).catch((error) => showPageError(error.message));
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== localApp?.storageKey) return;
    refreshState(true).catch((error) => showPageError(error.message));
  });
}

bindUI();
setupPage();
