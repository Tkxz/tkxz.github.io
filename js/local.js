(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BibliotecaLocal = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  const storageKey = "biblioteca-local-v1";
  const seedCatalogVersion = 5;
  const craIsbnUpdatedBookIds = new Set([
    "b1", "b2", "b4", "b8", "b9", "b19", "b21", "b24", "b25", "b27", "b28", "b29", "b30", "b31", "b33", "b34", "b38", "b44", "b46", "b47", "b50", "b51", "b55", "b56", "b60", "b62", "b63", "b68", "b73", "b78", "b79", "b80", "b83", "b85", "b88", "b90", "b94", "b98", "b99", "b100", "b101", "b102", "b103", "b110", "b114", "b115", "b118", "b120", "b123", "b124", "b125", "b126", "b128", "b129", "b132", "b134", "b135", "b140", "b142", "b144", "b147", "b153", "b154", "b157", "b158", "b159", "b160", "b161", "b163", "b164", "b166", "b167", "b170", "b171", "b175", "b176", "b178", "b183", "b189", "b190", "b193", "b197", "b198", "b201", "b205", "b207", "b209", "b214", "b218", "b223", "b224", "b225", "b227", "b240", "b243", "b249", "b250", "b253", "b264", "b266", "b267", "b269", "b284", "b287", "b288", "b292", "b294", "b296", "b297", "b299", "b302", "b305", "b315", "b325", "b329", "b331", "b333", "b336", "b337", "b339", "b342", "b343", "b355", "b356", "b361", "b362", "b367", "b372", "b377", "b378", "b380", "b385", "b389", "b393", "b394", "b397", "b399", "b401", "b402", "b407", "b408", "b410", "b414", "b415", "b421", "b430", "b436", "b440", "b448", "b452", "b454", "b456", "b457", "b463", "b464", "b465", "b468", "b472", "b475", "b476", "b477", "b485", "b494", "b496", "b500", "b504", "b505", "b513", "b514", "b516", "b518", "b521", "b531", "b532", "b533", "b536", "b541", "b544", "b545", "b547", "b549", "b552", "b553",
  ]);
  const conditions = ["Nuevo", "Bueno", "Regular", "Deteriorado"];
  const schoolDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
  });

  function failure(status, code, message) {
    throw Object.assign(new Error(message), { status, code });
  }

  function generateId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  function publicUser({ id, identifier, role, name }) {
    return { id, identifier, role, name };
  }

  function textField(value, label, { min = 1, max = 100 } = {}) {
    if (min === 0 && value === undefined) return "";
    const text = typeof value === "string" ? value.trim() : "";
    if ((value !== undefined && typeof value !== "string") || text.length < min || text.length > max) {
      failure(400, "invalid_field", `${label} debe tener entre ${min} y ${max} caracteres.`);
    }
    return text;
  }

  function integerField(value, label, min, max) {
    const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
    if (!Number.isInteger(number) || number < min || number > max) {
      failure(400, "invalid_field", `${label} debe ser un número entero entre ${min} y ${max}.`);
    }
    return number;
  }

  function dateField(value) {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const date = new Date(`${value}T00:00:00Z`);
      if (!Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value) return value;
    }
    failure(400, "invalid_date", "Indica fechas válidas para el préstamo y la devolución.");
  }

  function dueAfterTwoWeeks(today) {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 14);
    return date.toISOString().slice(0, 10);
  }

  function findRecord(records, id, label) {
    const record = records.find((item) => item.id === id);
    if (!record) failure(404, "not_found", `${label} no existe.`);
    return record;
  }

  function reviewWords(text) {
    return text.normalize("NFKD").toLocaleLowerCase("es-CL")
      .replace(/[\p{M}\p{Cf}]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function checkReview(comment, expressions) {
    const normalized = ` ${reviewWords(comment)} `;
    if (expressions.some((expression) => normalized.includes(` ${reviewWords(expression)} `))) {
      failure(422, "prohibited_expression", "Revisa el texto de tu reseña y elimina las obscenidades o los insultos antes de guardarla.");
    }
  }

  function validateBook(input, books, previous) {
    const isbn = textField(input.isbn, "El ISBN", { max: 20 });
    const isbnKey = (value) => value.replace(/[\s-]+/g, "").toUpperCase();
    if (books.some((book) => book.id !== previous?.id && isbnKey(book.isbn) === isbnKey(isbn))) {
      failure(409, "duplicate_isbn", "Ya existe un libro con ese ISBN.");
    }
    const total = integerField(input.total, "El total de ejemplares", 0, 10000);
    const checkedOut = previous ? previous.total - previous.available : 0;
    if (total < checkedOut) failure(409, "insufficient_total", "El total no puede ser inferior a los ejemplares prestados.");
    if (!conditions.includes(input.condition)) failure(400, "invalid_condition", "Selecciona un estado físico válido.");
    const locationType = input.locationType ?? previous?.locationType ?? "Biblioteca";
    if (!["Biblioteca", "Sala de clases"].includes(locationType)) failure(400, "invalid_location", "Selecciona Biblioteca o Sala de clases.");
    const classroom = locationType === "Sala de clases" ? (input.classroom ?? previous?.classroom ?? "") : "";
    if (locationType === "Sala de clases" && !["Pre-kínder", "Kínder", "1ro", "2do", "3ro", "4to", "5to", "6to", "7mo", "8vo"].includes(classroom)) {
      failure(400, "invalid_classroom", "Selecciona Pre-kínder, Kínder o un curso entre 1ro y 8vo básico.");
    }
    const coverImage = input.coverImage ?? previous?.coverImage ?? "";
    const validCoverImage = coverImage === ""
      || (typeof coverImage === "string" && coverImage.length <= 800000 && (
        /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(coverImage)
        || /^(?:assets\/portadas\/|portadas_libros\/)[A-Za-z0-9_./-]+\.(?:webp|png|jpe?g)$/i.test(coverImage)
      ));
    if (!validCoverImage) failure(400, "invalid_cover", "La portada debe ser una imagen válida y ligera.");
    return {
      title: textField(input.title, "El título", { max: 120 }),
      author: textField(input.author, "El autor"),
      isbn,
      publisher: textField(input.publisher, "La editorial"),
      year: input.year === "" || input.year == null ? null : integerField(input.year, "El año de edición", 0, 2100),
      category: textField(input.category, "La categoría", { max: 50 }),
      description: textField(input.description, "La descripción", { min: 0, max: 600 }),
      total,
      available: total - checkedOut,
      condition: input.condition,
      locationType,
      classroom,
      coverImage,
    };
  }

  function isReturned(loan) {
    return Boolean(loan.returnedAt) || loan.status === "Devuelto";
  }

  function catalogBook(book) {
    const { id, title, author, category, pages, cover, coverImage, description, isbn, publisher, year, available, condition, locationType, classroom } = book;
    return { id, title, author, category, pages, cover, coverImage, description, isbn, publisher, year, available, condition, locationType, classroom };
  }

  function publicLoan(loan, today) {
    const { id, user, studentId, bookId, bookTitle, loanDate, dueDate, returnedAt, ticketId, returnTicketId } = loan;
    const status = isReturned(loan) ? "Devuelto" : dueDate < today ? "Vencido" : "Activo";
    return { id, user, studentId, bookId, bookTitle, loanDate, dueDate, returnedAt, ticketId, returnTicketId, status };
  }

  function publicRequest(request) {
    const { id, type, student, studentId, bookId, bookTitle, loanId, status, createdAt, dueDate, ticketRequested, ticketId } = request;
    return { id, type, student, studentId, bookId, bookTitle, loanId, status, createdAt, dueDate, ticketRequested: type === "loan" ? true : Boolean(ticketRequested), ticketId };
  }

  function publicReview(review, actor) {
    const { id, user, bookId, bookTitle, rating, comment, createdAt, updatedAt } = review;
    return { id, user, studentId: review.ownerId, bookId, bookTitle, rating, comment, createdAt, updatedAt, own: review.ownerId === actor.id };
  }

  function requireRole(actor, ...roles) {
    if (!actor) failure(401, "authentication_required", "Inicia sesión para continuar.");
    if (!roles.includes(actor.role)) failure(403, "forbidden", "No tienes permisos para realizar esta acción.");
  }

  function auditEntry(state, actor, now, action, type, id, label, createId, details) {
    state.audit.push({
      id: createId(),
      at: now.toISOString(),
      action,
      target: { id, type, label },
      actor: publicUser(actor),
      ...(details ? { details } : {}),
    });
  }

  function availableBook(state, id) {
    const book = findRecord(state.books, id, "El libro");
    if (book.available < 1) failure(409, "book_unavailable", "Este libro no tiene ejemplares disponibles.");
    return book;
  }

  function issueLoan(state, book, { user, studentId, loanDate, dueDate, ticketId }, today, createId) {
    const loan = {
      id: createId(), user, studentId, bookId: book.id, bookTitle: book.title,
      loanDate, dueDate, ticketId: ticketId || null, returnedAt: null, status: dueDate < today ? "Vencido" : "Activo",
    };
    book.available -= 1;
    state.loans.push(loan);
    return loan;
  }

  function registerReturn(state, loan, returnedAt, returnTicketId) {
    if (isReturned(loan)) failure(409, "already_returned", "Este préstamo ya fue devuelto.");
    const book = findRecord(state.books, loan.bookId, "El libro asociado al préstamo");
    book.available = Math.min(book.total, book.available + 1);
    loan.returnedAt = returnedAt.toISOString();
    loan.returnTicketId = returnTicketId;
    loan.status = "Devuelto";
    for (const request of state.requests) {
      if (request.type === "return" && request.loanId === loan.id && request.status === "Pendiente") request.status = "Aprobada";
    }
    return book;
  }

  function createLocalApp({
    storage = globalThis.localStorage,
    role,
    seed = globalThis.BIBLIOTECA_DATA,
    now = () => new Date(),
    createId = generateId,
  } = {}) {
    if (!storage || typeof storage.getItem !== "function" || typeof storage.setItem !== "function") {
      throw new Error("Este navegador no permite almacenamiento local. Abre la biblioteca en un navegador con localStorage habilitado.");
    }
    if (!seed || !Array.isArray(seed.initialBooks) || !Array.isArray(seed.prohibitedExpressions)) {
      throw new Error("Faltan los datos locales de la biblioteca. Comprueba que js/data.js se haya cargado antes que js/local.js.");
    }
    if (role !== "student" && role !== "admin") {
      throw new Error("Indica si esta página corresponde a estudiantes o administración.");
    }

    function reconcileInventory(state) {
      let changed = false;
      for (const original of seed.initialBooks) {
        const book = state.books.find((item) => item.id === original.id);
        if (!book) continue;
        const untrackedSeedCopies = Math.max(0, original.total - original.available);
        const activeLoans = state.loans.filter((loan) => loan.bookId === book.id && !isReturned(loan)).length;
        const untrackedCopies = Math.min(
          untrackedSeedCopies,
          Math.max(0, book.total - book.available - activeLoans),
        );
        if (untrackedCopies > 0) {
          book.available += untrackedCopies;
          changed = true;
        }
      }
      return changed;
    }

    function freshState() {
      const state = {
        books: structuredClone(seed.initialBooks),
        students: [{ id: "local-student", name: "Estudiante", classroom: "" }],
        reviews: [],
        loans: [],
        requests: [],
        audit: [],
        seedCatalogVersion,
      };
      reconcileInventory(state);
      return state;
    }

    function migrateSeedCatalog(state) {
      if (Number(state.seedCatalogVersion) >= seedCatalogVersion) return false;
      const applyCraIsbnMigration = Number(state.seedCatalogVersion || 0) < 5;
      const booksById = new Map(state.books.map((book) => [book.id, book]));
      const validCovers = new Set(seed.initialBooks.map((book) => book.cover).filter(Boolean));
      for (const original of seed.initialBooks) {
        const book = booksById.get(original.id);
        if (!book) {
          const addedBook = structuredClone(original);
          state.books.push(addedBook);
          booksById.set(addedBook.id, addedBook);
          continue;
        }
        if (typeof book.author !== "string" || !book.author.trim() || /^autor no identificado$/i.test(book.author.trim())) {
          book.author = original.author;
        }
        if (applyCraIsbnMigration && craIsbnUpdatedBookIds.has(original.id) && book.isbn !== original.isbn) {
          book.isbn = original.isbn;
        }
        if (!validCovers.has(book.cover)) book.cover = original.cover || "cover-1";
      }
      state.seedCatalogVersion = seedCatalogVersion;
      return true;
    }

    function migrateReturnTickets(state, createId) {
      let changed = false;
      for (const loan of state.loans) {
        if (!isReturned(loan)) continue;
        const returnRequests = state.requests.filter((request) => request.type === "return" && request.loanId === loan.id);
        const returnRequestIds = new Set(returnRequests.map((request) => request.id));
        const returnEntries = state.audit.filter((entry) =>
          (entry.action === "Registrar devolución" && entry.target?.id === loan.id)
          || (entry.action === "Aprobar petición" && returnRequestIds.has(entry.target?.id)));
        const returnEntry = returnEntries.find((entry) => entry.action === "Registrar devolución") || returnEntries[0];
        const recordedTicket = returnEntries.find((entry) => entry.details?.ticketType === "return" && entry.details.ticketId)?.details.ticketId;
        const requestTicket = returnRequests.find((request) => request.ticketId?.startsWith("JMC-D-"))?.ticketId;
        const ticketId = loan.returnTicketId || recordedTicket || requestTicket || `JMC-D-${createId()}`;
        const returnTimestamp = returnEntry?.at ? new Date(returnEntry.at) : null;

        if (loan.returnTicketId !== ticketId) {
          loan.returnTicketId = ticketId;
          changed = true;
        }
        if ((!loan.returnedAt || loan.returnedAt.length === 10) && returnTimestamp && !Number.isNaN(returnTimestamp.valueOf())) {
          loan.returnedAt = returnTimestamp.toISOString();
          changed = true;
        }
        for (const request of returnRequests) {
          if (request.status === "Aprobada" && request.ticketId !== ticketId) {
            request.ticketId = ticketId;
            changed = true;
          }
        }
        for (const entry of returnEntries) {
          if (entry.details?.ticketId === ticketId && entry.details.ticketType === "return" && entry.details.loanId === loan.id) continue;
          entry.details = { ...entry.details, ticketId, ticketType: "return", loanId: loan.id };
          changed = true;
        }
      }
      return changed;
    }

    function readState() {
      const serialized = storage.getItem(storageKey);
      if (serialized === null) {
        const state = freshState();
        writeState(state);
        return state;
      }
      try {
        const state = JSON.parse(serialized);
        if (!state || !Array.isArray(state.books)) throw new TypeError();
        state.reviews ||= [];
        state.loans ||= [];
        state.requests ||= [];
        state.audit ||= [];
        let studentsMigrated = false;
        if (!Array.isArray(state.students)) {
          state.students = [{ id: "local-student", name: "Estudiante", classroom: "" }];
          studentsMigrated = true;
        }
        for (const user of Array.isArray(state.users) ? state.users : []) {
          if (user.role !== "student" || !user.id || !user.name) continue;
          if (!state.students.some((student) => student.id === user.id)) {
            state.students.push({ id: user.id, name: user.name, classroom: user.classroom || "" });
            studentsMigrated = true;
          }
        }
        const seedCatalogMigrated = migrateSeedCatalog(state);
        const returnTicketsMigrated = migrateReturnTickets(state, createId);
        const hadUsers = Object.hasOwn(state, "users");
        delete state.users;
        const inventoryReconciled = reconcileInventory(state);
        if (hadUsers || studentsMigrated || inventoryReconciled || seedCatalogMigrated || returnTicketsMigrated) writeState(state);
        return state;
      } catch {
        throw new Error("Los datos guardados de la biblioteca están dañados. Exporta una copia antes de restablecer el almacenamiento local.");
      }
    }

    function writeState(state) {
      try {
        storage.setItem(storageKey, JSON.stringify(state));
      } catch (error) {
        if (error?.name === "QuotaExceededError") {
          throw new Error("El almacenamiento local está lleno. Libera espacio del navegador antes de continuar.");
        }
        throw error;
      }
    }

    function update(mutator) {
      const state = readState();
      const result = mutator(state);
      writeState(state);
      return result;
    }

    function pageUser() {
      return {
        id: `local-${role}`,
        identifier: "",
        role,
        name: role === "student" ? "Estudiante" : "Administración",
      };
    }

    function reviewFields(state, actor, input, previous) {
      const book = state.books.find((item) => item.id === input.bookId);
      if (!book && (!previous || input.bookId !== previous.bookId)) failure(404, "not_found", "El libro no existe.");
      const requestedBook = state.loans.some((loan) => loan.studentId === actor.id && loan.bookId === input.bookId)
        || state.requests.some((request) => request.type === "loan" && request.studentId === actor.id && request.bookId === input.bookId);
      if (actor.role === "student" && !requestedBook) {
        failure(403, "book_not_requested", "Solo puedes reseñar libros que hayas solicitado.");
      }
      const comment = textField(input.comment, "El comentario", { min: 5, max: 600 });
      checkReview(comment, seed.prohibitedExpressions);
      if (state.reviews.some((review) => review.ownerId === actor.id && review.bookId === input.bookId && review.id !== previous?.id)) {
        failure(409, "duplicate_review", "No puedes editarla ni hacer otra. Si hay algún problema, comunícate en la sala de computación.");
      }
      return {
        bookId: input.bookId,
        bookTitle: book?.title ?? previous.bookTitle,
        rating: integerField(input.rating, "La calificación", 1, 5),
        comment,
      };
    }

    function getState(actor) {
      requireRole(actor, "student", "admin");
      const state = readState();
      const today = schoolDate.format(now());
      const visibleToActor = (record) => actor.role === "admin" || record.studentId === actor.id;
      return {
        user: publicUser(actor),
        students: actor.role === "admin" ? state.students : [],
        books: actor.role === "admin" ? state.books : state.books.map(catalogBook),
        loans: state.loans.filter(visibleToActor).map((loan) => publicLoan(loan, today)),
        reviews: state.reviews.map((review) => publicReview(review, actor)),
        requests: state.requests.filter(visibleToActor).map(publicRequest),
      };
    }

    function applyMutation(actor, collection, id, suffix, method, body) {
      if (collection === "students" && method === "POST" && !id) {
        requireRole(actor, "admin");
        return update((state) => {
          const name = textField(body.name, "El nombre del estudiante");
          const classroom = textField(body.classroom, "El curso", { min: 0, max: 40 });
          const normalize = (value) => String(value || "").trim().toLocaleLowerCase("es").replace(/\s+/g, " ");
          if (state.students.some((student) => normalize(student.name) === normalize(name) && normalize(student.classroom) === normalize(classroom))) {
            failure(409, "duplicate_student", "Ya existe un estudiante con ese nombre y curso.");
          }
          const student = { id: createId(), name, classroom };
          state.students.push(student);
          auditEntry(state, actor, now(), "Registrar estudiante", "estudiante", student.id, name, createId);
          return student;
        });
      }
      if (collection === "books" && method === "POST" && !id) {
        requireRole(actor, "admin");
        return update((state) => {
          const current = now();
          const book = {
            ...validateBook(body, state.books),
            id: createId(), cover: "cover-1", pages: "", registeredAt: current.toISOString(),
          };
          state.books.push(book);
          auditEntry(state, actor, current, "Crear libro", "libro", book.id, book.title, createId);
        });
      }
      if (collection === "books" && method === "PATCH" && id && !suffix) {
        requireRole(actor, "admin");
        return update((state) => {
          const book = findRecord(state.books, id, "El libro");
          Object.assign(book, validateBook(body, state.books, book));
          auditEntry(state, actor, now(), "Editar libro", "libro", book.id, book.title, createId);
        });
      }
      if (collection === "books" && method === "DELETE" && id && !suffix) {
        requireRole(actor, "admin");
        return update((state) => {
          const book = findRecord(state.books, id, "El libro");
          if (state.loans.some((loan) => loan.bookId === id && !isReturned(loan))) failure(409, "active_loans", "No puedes eliminar un libro con préstamos activos.");
          for (const record of [...state.loans, ...state.reviews, ...state.requests]) {
            if (record.bookId === id) record.bookTitle = book.title;
          }
          const current = now();
          for (const request of state.requests) {
            if (request.bookId === id && request.status === "Pendiente") {
              request.status = "Rechazada";
              auditEntry(state, actor, current, "Rechazar petición", "petición", request.id, book.title, createId);
            }
          }
          state.books = state.books.filter((record) => record.id !== id);
          auditEntry(state, actor, current, "Eliminar libro", "libro", book.id, book.title, createId);
        });
      }
      if (collection === "reviews" && method === "POST" && !id) {
        requireRole(actor, "student", "admin");
        return update((state) => {
          const fields = reviewFields(state, actor, body);
          state.reviews.push({
            ...fields, id: createId(), ownerId: actor.id, user: actor.name,
            createdAt: now().toISOString(), updatedAt: null,
          });
        });
      }
      if (collection === "reviews" && method === "PATCH" && id && !suffix) {
        requireRole(actor, "student", "admin");
        return update((state) => {
          const review = findRecord(state.reviews, id, "La reseña");
          if (review.ownerId !== actor.id) failure(403, "forbidden", "Solo puedes editar tus propias reseñas.");
          Object.assign(review, reviewFields(state, actor, body, review), { updatedAt: now().toISOString() });
        });
      }
      if (collection === "reviews" && method === "DELETE" && id && !suffix) {
        requireRole(actor, "admin");
        return update((state) => {
          const review = findRecord(state.reviews, id, "La reseña");
          const title = state.books.find((book) => book.id === review.bookId)?.title ?? review.bookTitle;
          const label = title ? `Reseña de ${review.user} sobre «${title}»` : `Reseña de ${review.user}`;
          const ticketId = `JMC-R-${createId()}`;
          state.reviews = state.reviews.filter((record) => record.id !== id);
          auditEntry(state, actor, now(), "Eliminar reseña", "reseña", id, label, createId, {
            ticketId,
            studentName: review.user,
            bookTitle: title || "Libro eliminado",
            comment: review.comment,
          });
        });
      }
      if (collection === "loans" && method === "POST" && !id) {
        requireRole(actor, "admin");
        return update((state) => {
          const book = availableBook(state, body.bookId);
          const current = now();
          const today = schoolDate.format(current);
          const loanDate = dateField(body.loanDate);
          const dueDate = dateField(body.dueDate);
          if (loanDate > today) failure(400, "invalid_date_range", "La fecha de préstamo no puede ser futura.");
          if (dueDate < loanDate || dueDate > dueAfterTwoWeeks(loanDate)) {
            failure(400, "invalid_date_range", "La devolución debe quedar entre la fecha del préstamo y los próximos 14 días.");
          }
          const user = textField(body.user, "El nombre del estudiante");
          const ticketId = `JMC-${createId()}`;
          const matches = state.students.filter((student) => student.name.trim().toLocaleLowerCase("es") === user.toLocaleLowerCase("es"));
          const loan = issueLoan(state, book, { user, studentId: matches.length === 1 ? matches[0].id : null, loanDate, dueDate, ticketId }, today, createId);
          auditEntry(state, actor, current, "Registrar préstamo", "préstamo", loan.id, book.title, createId);
          return publicLoan(loan, today);
        });
      }
      if (collection === "loans" && method === "POST" && id && suffix === "/return") {
        requireRole(actor, "admin");
        return update((state) => {
          const loan = findRecord(state.loans, id, "El préstamo");
          const current = now();
          const returnTicketId = `JMC-D-${createId()}`;
          const book = registerReturn(state, loan, current, returnTicketId);
          auditEntry(state, actor, current, "Registrar devolución", "préstamo", id, book.title, createId, {
            ticketId: returnTicketId,
            ticketType: "return",
            loanId: loan.id,
          });
          return publicLoan(loan, schoolDate.format(current));
        });
      }
      if (collection === "requests" && method === "POST" && !id) {
        requireRole(actor, "student");
        return update((state) => {
          if (body.type !== "loan" && body.type !== "return") failure(400, "invalid_request_type", "Selecciona un tipo de solicitud válido.");
          if (body.type === "return") {
            const loan = findRecord(state.loans, body.loanId, "El préstamo");
            if (loan.studentId !== actor.id) failure(403, "return_request_owner", "Solo puedes solicitar la devolución de tus propios préstamos.");
            if (isReturned(loan)) failure(409, "loan_already_returned", "Este libro ya fue devuelto.");
            const book = state.books.find((item) => item.id === loan.bookId);
            if (!book) failure(404, "book_not_found", "No se encontró el libro asociado al préstamo.");
            const duplicateReturn = state.requests.some((request) =>
              request.status === "Pendiente" && request.type === "return" && request.loanId === loan.id);
            if (duplicateReturn) failure(409, "duplicate_return_request", "Ya enviaste una solicitud de devolución para este préstamo.");
            const current = now();
            const today = schoolDate.format(current);
            state.requests.push({
              id: createId(), type: "return", studentId: actor.id, student: actor.name,
              bookId: book.id, bookTitle: book.title, loanId: loan.id,
              dueDate: loan.dueDate || null, ticketRequested: true, ticketId: null,
              status: "Pendiente", createdAt: today,
            });
            return;
          }
          const book = availableBook(state, body.bookId);
          const dueDate = dateField(body.dueDate);
          const ticketRequested = true;
          const current = now();
          const today = schoolDate.format(current);
          if (dueDate < today || dueDate > dueAfterTwoWeeks(today)) {
            failure(400, "invalid_due_date", "Elige una fecha de devolución entre hoy y los próximos 14 días.");
          }
          const duplicate = state.requests.some((request) =>
            request.status === "Pendiente" && request.type === body.type
            && request.studentId === actor.id && request.bookId === book.id);
          if (duplicate) failure(409, "duplicate_request", "Ya tienes una petición pendiente para este movimiento.");
          state.requests.push({
            id: createId(), type: body.type, studentId: actor.id, student: actor.name,
            bookId: book.id, bookTitle: book.title, dueDate, ticketRequested, ticketId: null,
            status: "Pendiente", createdAt: today,
          });
        });
      }
      if (collection === "requests" && method === "PATCH" && id && !suffix) {
        requireRole(actor, "admin");
        if (typeof body.approve !== "boolean") failure(400, "invalid_decision", "Indica si quieres aprobar o rechazar la petición.");
        return update((state) => {
          const request = findRecord(state.requests, id, "La petición");
          if (request.status !== "Pendiente") failure(409, "request_resolved", "Esta petición ya fue resuelta.");
          const current = now();
          const today = schoolDate.format(current);
          if (body.approve && request.type === "loan") {
            const book = availableBook(state, request.bookId);
            const dueDate = request.dueDate || dueAfterTwoWeeks(today);
            if (dueDate < today) failure(409, "request_due_date_expired", "La fecha elegida ya pasó. Rechaza esta petición para que el estudiante pueda enviar otra.");
            const ticketId = `JMC-${createId()}`;
            issueLoan(state, book, { user: request.student, studentId: request.studentId, loanDate: today, dueDate, ticketId }, today, createId);
            request.ticketId = ticketId;
          }
          let auditDetails;
          if (body.approve && request.type === "return") {
            const loan = findRecord(state.loans, request.loanId, "El préstamo");
            const returnTicketId = `JMC-D-${createId()}`;
            registerReturn(state, loan, current, returnTicketId);
            request.ticketId = returnTicketId;
            auditDetails = { ticketId: returnTicketId, ticketType: "return", loanId: loan.id };
          }
          request.status = body.approve ? "Aprobada" : "Rechazada";
          const title = state.books.find((item) => item.id === request.bookId)?.title ?? request.bookTitle ?? "Libro";
          auditEntry(state, actor, current, body.approve ? "Aprobar petición" : "Rechazar petición", "petición", id, title, createId, auditDetails);
        });
      }
      failure(404, "NOT_FOUND", "No se encontró lo solicitado.");
    }

    async function request(path, method = "GET", body) {
      const state = readState();
      const actor = pageUser();
      requireRole(actor, "student", "admin");
      if (method === "GET" && path === "/state") return getState(actor);
      if (method === "GET" && path === "/audit") {
        requireRole(actor, "admin");
        return { entries: [...state.audit].reverse() };
      }

      const match = /^\/(books|reviews|loans|requests|students)(?:\/([^/]+)(\/return)?)?$/.exec(path);
      if (!match) failure(404, "NOT_FOUND", "No se encontró lo solicitado.");
      let id;
      try {
        id = match[2] ? decodeURIComponent(match[2]) : undefined;
      } catch {
        failure(400, "invalid_id", "El identificador no es válido.");
      }
      return applyMutation(actor, match[1], id, match[3] || "", method, body);
    }

    return { request, storageKey };
  }

  return { createLocalApp, storageKey };
});
