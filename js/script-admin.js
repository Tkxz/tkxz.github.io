function normalizeCraFieldName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function craValue(record, terms) {
  const match = Object.entries(record || {}).find(([key]) => terms.some((term) => normalizeCraFieldName(key).includes(term)));
  return match?.[1] == null ? "" : String(match[1]).trim();
}

const CRA_ISBN_ALIASES = {
  "9788427725577": ["9788427725560"],
  "9788426409966": ["9788426418678", "9789871138630"],
};
let staticCraManifestPromise;
const staticCraShardPromises = new Map();

function fetchStaticCraJson(url, label) {
  return fetch(url, { cache: "no-store" }).then(async (response) => {
    if (!response.ok) {
      const message = response.status === 404
        ? "El índice CRA aún no está publicado. Ejecuta el workflow de actualización en GitHub Actions y vuelve a intentar."
        : `No se pudo cargar ${label} (HTTP ${response.status}).`;
      throw new Error(message);
    }
    return response.json();
  });
}

function loadStaticCraManifest() {
  if (!staticCraManifestPromise) {
    const url = new URL(`./api/catalogo-cra-manifest.json?v=${Math.floor(Date.now() / 60000)}`, document.baseURI);
    staticCraManifestPromise = fetchStaticCraJson(url, "el manifiesto CRA").catch((error) => {
      staticCraManifestPromise = null;
      throw error;
    });
  }
  return staticCraManifestPromise;
}

function loadStaticCraShard(shardId) {
  if (!/^(?:0[0-9]|[12][0-9]|3[01])$/.test(shardId)) throw new Error("El manifiesto CRA contiene un fragmento no válido.");
  if (!staticCraShardPromises.has(shardId)) {
    const url = new URL(`./api/catalogo-cra/${encodeURIComponent(shardId)}.json`, document.baseURI);
    staticCraShardPromises.set(shardId, fetchStaticCraJson(url, `el fragmento CRA ${shardId}`).catch((error) => {
      staticCraShardPromises.delete(shardId);
      throw error;
    }));
  }
  return staticCraShardPromises.get(shardId);
}

async function lookupCraISBN(value) {
  const isbn = normalizeBookISBN(value);
  const apiBaseOverride = globalThis.BIBLIOTECA_CRA_API_URL;
  const localHost = ["localhost", "127.0.0.1", ""].includes(location.hostname);
  if (apiBaseOverride || localHost) {
    const apiBase = (apiBaseOverride || "http://localhost:3000").replace(/\/$/, "");
    const response = await fetch(`${apiBase}/api/libros/${encodeURIComponent(isbn)}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `La API respondió HTTP ${response.status}.`);
    return result;
  }

  const catalog = await loadStaticCraManifest();
  const queryIsbns = new Set([isbn, ...(catalog.isbnAliases?.[isbn] || CRA_ISBN_ALIASES[isbn] || [])]);
  for (const [knownIsbn, aliases] of Object.entries(catalog.isbnAliases || CRA_ISBN_ALIASES)) {
    if (aliases.includes(isbn)) queryIsbns.add(knownIsbn);
  }
  const shardIds = new Set([...queryIsbns].flatMap((queryIsbn) => catalog.isbnShards?.[queryIsbn] || []));
  const shards = await Promise.all([...shardIds].map(loadStaticCraShard));
  const matches = shards.flatMap((shard) => shard.records || []).filter((record) =>
    (record.isbns || []).some((item) => queryIsbns.has(normalizeBookISBN(typeof item === "object" ? item.valor : item))));
  const books = matches.map((record) => {
    const foundIsbn = (record.isbns || []).map((item) => typeof item === "object" ? item.valor : item)
      .find((item) => queryIsbns.has(normalizeBookISBN(item)));
    const exact = normalizeBookISBN(foundIsbn) === isbn;
    return {
      isbnSolicitado: isbn,
      isbnCoincidente: foundIsbn,
      coincidenciaPor: exact ? "ISBN exacto" : "ISBN alternativo de la misma obra",
      hoja: record.hoja,
      ...(record.datos || {}),
    };
  });
  return {
    consulta: { isbn, isbnsAlternativosBuscados: [...queryIsbns].filter((item) => item !== isbn) },
    cantidad: books.length,
    libros: books,
    fuente: catalog.fuente,
  };
}

function bindIsbnLookup(form) {
  const input = form.querySelector('[name="isbn"]');
  const searchButton = form.querySelector("[data-isbn-search]");
  const scanButton = form.querySelector("[data-isbn-scan]");
  const barcodeButton = form.querySelector("[data-isbn-barcode-toggle]");
  const barcodePreview = form.querySelector("[data-isbn-barcode-preview]");
  const status = form.querySelector("[data-isbn-status]");
  const cameraPanel = form.querySelector("[data-isbn-camera]");
  const video = form.querySelector("[data-isbn-video]");
  const stopButton = form.querySelector("[data-isbn-stop]");
  if (!input || !searchButton || !status || !cameraPanel || !video) return;

  let stream;
  let scanTimer;
  let scanning = false;
  let detector;
  let zxingControls;
  const setStatus = (message, kind = "") => {
    status.textContent = message;
    status.dataset.state = kind;
  };
  const stopCamera = () => {
    scanning = false;
    clearTimeout(scanTimer);
    zxingControls?.stop();
    zxingControls = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    cameraPanel.hidden = true;
    if (scanButton) scanButton.disabled = false;
  };

  const lookup = async () => {
    const isbn = normalizeBookISBN(input.value);
    if (![10, 13].includes(isbn.length)) {
      setStatus("Ingresa o escanea un ISBN de 10 o 13 dígitos.", "error");
      input.focus();
      return;
    }
    searchButton.disabled = true;
    setStatus("Buscando en el catálogo CRA…", "loading");
    try {
      const result = await lookupCraISBN(isbn);
      const record = result.libros?.[0];
      if (!record) {
        setStatus("No aparece en el catálogo CRA. Puedes completar los datos manualmente.", "error");
        return;
      }

      const values = {
        title: craValue(record, ["titulo", "title", "nombredelrecurso"]),
        author: craValue(record, ["autor", "author", "responsabilidad"]),
        publisher: craValue(record, ["editorial", "publisher"]),
        year: craValue(record, ["anodeedicion", "anopublicacion", "year", "fechapublicacion", "ano"]),
        category: craValue(record, ["materia", "tematica", "categoria", "asignatura"]),
        description: craValue(record, ["resena", "descripcion", "description"]),
      };
      for (const [name, value] of Object.entries(values)) {
        const field = form.elements.namedItem(name);
        if (!field || !value) continue;
        if (name === "year") {
          const year = value.match(/\b(?:1[5-9]|20|21)\d{2}\b/)?.[0];
          if (year) field.value = year;
          continue;
        }
        field.value = value.slice(0, field.maxLength > 0 ? field.maxLength : value.length);
      }
      const matchNote = record.coincidenciaPor === "ISBN exacto" ? "ISBN exacto" : `edición impresa (${record.isbnCoincidente || "ISBN alternativo"})`;
      setStatus(`Datos cargados desde CRA (${matchNote}). Revísalos antes de guardar.`, "success");
    } catch (error) {
      setStatus(`No se pudo consultar la API CRA: ${error.message}`, "error");
    } finally {
      searchButton.disabled = false;
    }
  };

  searchButton.addEventListener("click", lookup);
  barcodeButton?.addEventListener("click", () => {
    if (!barcodePreview) return;
    if (!barcodePreview.hidden) {
      barcodePreview.hidden = true;
      barcodeButton.textContent = "Ver código de barras";
      return;
    }
    const barcode = ean13Svg(input.value);
    if (!barcode) {
      setStatus("Ingresa un ISBN válido para generar su código de barras EAN-13.", "error");
      return;
    }
    barcodePreview.innerHTML = barcode;
    barcodePreview.hidden = false;
    barcodeButton.textContent = "Ocultar código de barras";
  });
  input.addEventListener("input", () => {
    if (!barcodePreview || barcodePreview.hidden) return;
    const barcode = ean13Svg(input.value);
    barcodePreview.innerHTML = barcode || "";
    if (!barcode) {
      barcodePreview.hidden = true;
      barcodeButton.textContent = "Ver código de barras";
    }
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      lookup();
    }
  });
  scanButton?.addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("La cámara requiere abrir la app desde localhost o HTTPS.", "error");
      return;
    }
    try {
      scanButton.disabled = true;
      if (!("BarcodeDetector" in globalThis)) {
        cameraPanel.hidden = false;
        setStatus("Cargando lector compatible con este navegador…", "loading");
        scanning = true;
        zxingControls = await startZXingScan(video, (rawValue) => {
          if (!scanning) return;
          const isbn = normalizeBookISBN(rawValue);
          if (![10, 13].includes(isbn.length)) return;
          input.value = isbn;
          stopCamera();
          setStatus("ISBN escaneado. Consultando catálogo CRA…", "loading");
          lookup();
        });
        if (!scanning) {
          zxingControls?.stop();
          zxingControls = null;
        } else {
          setStatus("Apunta la cámara al código de barras del libro.", "loading");
        }
        return;
      }
      detector = new BarcodeDetector({ formats: ["ean_13"] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      video.srcObject = stream;
      cameraPanel.hidden = false;
      await video.play();
      scanning = true;
      setStatus("Apunta la cámara al código de barras del libro.", "loading");
      const scanFrame = async () => {
        if (!scanning) return;
        try {
          const codes = await detector.detect(video);
          const code = codes.find((item) => [10, 13].includes(normalizeBookISBN(item.rawValue).length));
          if (code) {
            input.value = normalizeBookISBN(code.rawValue);
            stopCamera();
            setStatus("ISBN escaneado. Consultando catálogo CRA…", "loading");
            await lookup();
            return;
          }
        } catch (error) {
          stopCamera();
          setStatus(`No se pudo leer el código: ${error.message}`, "error");
          return;
        }
        scanTimer = setTimeout(scanFrame, 250);
      };
      scanFrame();
    } catch (error) {
      stopCamera();
      setStatus(`No se pudo iniciar la cámara: ${error.message}`, "error");
    }
  });
  stopButton?.addEventListener("click", () => {
    stopCamera();
    setStatus("Escaneo detenido.");
  });
  $("#management-dialog")?.addEventListener("close", stopCamera, { once: true });
}

function bindAdminBarcodeScanner() {
  const dialog = $("#cra-barcode-dialog");
  const input = $("#cra-barcode-isbn");
  const status = $("#cra-barcode-status");
  const results = $("#cra-barcode-results");
  const cameraPanel = $("#cra-barcode-camera");
  const video = $("#cra-barcode-video");
  const scanButton = $("#cra-barcode-camera-start");
  if (!dialog || !input || !status || !results || !cameraPanel || !video || !scanButton) return;

  let stream;
  let scanTimer;
  let scanning = false;
  let detector;
  let zxingControls;
  const setStatus = (message, kind = "") => {
    status.textContent = message;
    status.dataset.state = kind;
  };
  const stopCamera = () => {
    scanning = false;
    clearTimeout(scanTimer);
    zxingControls?.stop();
    zxingControls = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    cameraPanel.hidden = true;
    scanButton.disabled = false;
  };
  const renderRecords = (records, result, isbn) => {
    if (!records.length) {
      results.innerHTML = `<p class="cra-barcode-empty">No se encontraron datos para el ISBN ${escapeHTML(isbn)} en el catálogo CRA.</p>`;
      return;
    }
    const sourceName = result.fuente?.nombre || result.fuente;
    const source = sourceName ? `<p class="cra-barcode-source">Fuente: ${escapeHTML(sourceName)}${result.fuente?.ultimaCarga ? ` · Actualizado ${escapeHTML(formatDate(result.fuente.ultimaCarga))}` : ""}</p>` : "";
    results.innerHTML = `${source}${records.map((record, index) => {
      const fields = Object.entries(record || {}).filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "");
      const title = craValue(record, ["titulo", "title", "nombredelrecurso"]) || `Resultado ${index + 1}`;
      const rows = fields.map(([key, value]) => {
        const label = String(key).replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
        const displayValue = typeof value === "object" ? JSON.stringify(value) : String(value);
        return `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(displayValue)}</dd></div>`;
      }).join("");
      const matchedIsbn = normalizeBookISBN(craValue(record, ["isbncoincidente"]) || isbn);
      const localBook = data.books.find((book) => normalizeBookISBN(book.isbn) === matchedIsbn || normalizeBookISBN(book.isbn) === isbn);
      const localFields = localBook ? [
        ["ISBN", localBook.isbn], ["Editorial", localBook.publisher], ["Año de edición", localBook.year],
        ["Categoría", localBook.category], ["Descripción", localBook.description],
        ["Ejemplares totales", localBook.total], ["Disponibles", localBook.available],
        ["Ubicación", bookLocationLabel(localBook)], ["Estado físico", localBook.condition],
      ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "")
        .map(([label, value]) => `<div><dt>${escapeHTML(label)} · Inventario JMC</dt><dd>${escapeHTML(value)}</dd></div>`).join("") : "";
      return `<article class="cra-barcode-record"><h3>${escapeHTML(title)}</h3><dl>${rows || "<div><dt>Información</dt><dd>Sin datos adicionales.</dd></div>"}${localFields}</dl></article>`;
    }).join("")}`;
  };
  const lookup = async () => {
    const isbn = normalizeBookISBN(input.value);
    if (![10, 13].includes(isbn.length)) {
      setStatus("Ingresa o escanea un ISBN de 10 o 13 dígitos.", "error");
      input.focus();
      return;
    }
    setStatus("Consultando el catálogo CRA…", "loading");
    results.replaceChildren();
    try {
      const result = await lookupCraISBN(isbn);
      const records = Array.isArray(result.libros) ? result.libros : [];
      renderRecords(records, result, isbn);
      setStatus(records.length ? `${records.length} resultado(s) encontrado(s) para ISBN ${isbn}.` : `Sin resultados para ISBN ${isbn}.`, records.length ? "success" : "error");
    } catch (error) {
      setStatus(`No se pudo consultar la API CRA: ${error.message}`, "error");
    }
  };

  $("#cra-barcode-open")?.addEventListener("click", () => {
    input.value = "";
    results.replaceChildren();
    setStatus("Escanea el ISBN del libro o escríbelo para consultar el catálogo.");
    dialog.showModal();
    input.focus();
  });
  $("#cra-barcode-search")?.addEventListener("click", lookup);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    lookup();
  });
  scanButton.addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("La cámara requiere abrir la app desde localhost o HTTPS.", "error");
      return;
    }
    try {
      scanButton.disabled = true;
      const supportedFormats = "BarcodeDetector" in globalThis && typeof BarcodeDetector.getSupportedFormats === "function"
        ? await BarcodeDetector.getSupportedFormats() : [];
      if (!("BarcodeDetector" in globalThis) || !supportedFormats.includes("ean_13")) {
        cameraPanel.hidden = false;
        setStatus("Cargando lector compatible con este navegador…", "loading");
        scanning = true;
        zxingControls = await startZXingScan(video, async (rawValue) => {
          if (!scanning) return;
          const isbn = normalizeBookISBN(rawValue);
          if (![10, 13].includes(isbn.length)) return;
          input.value = isbn;
          stopCamera();
          await lookup();
        });
        if (scanning) setStatus("Apunta la cámara al código de barras ISBN del libro.", "loading");
        return;
      }
      detector = new BarcodeDetector({ formats: ["ean_13"] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      video.srcObject = stream;
      cameraPanel.hidden = false;
      await video.play();
      scanning = true;
      setStatus("Apunta la cámara al código de barras ISBN del libro.", "loading");
      const scanFrame = async () => {
        if (!scanning) return;
        try {
          const codes = await detector.detect(video);
          const code = codes.find((item) => [10, 13].includes(normalizeBookISBN(item.rawValue).length));
          if (code) {
            input.value = normalizeBookISBN(code.rawValue);
            stopCamera();
            await lookup();
            return;
          }
        } catch (error) {
          stopCamera();
          setStatus(`No se pudo leer el código: ${error.message}`, "error");
          return;
        }
        scanTimer = setTimeout(scanFrame, 250);
      };
      scanFrame();
    } catch (error) {
      stopCamera();
      setStatus(`No se pudo iniciar la cámara: ${error.message}`, "error");
    }
  });
  $("#cra-barcode-camera-stop")?.addEventListener("click", () => {
    stopCamera();
    setStatus("Escaneo detenido.");
  });
  $("#cra-barcode-close")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", stopCamera);
}

function openForm(title, fields, onSubmit) {
  const dialog = $("#management-dialog");
  const form = $("#management-form");
  $("#management-dialog-title").textContent = title;
  form.innerHTML = fields.map((field) => {
    const value = field.value ?? "";
    const required = field.required === false ? "" : "required";
    const name = escapeHTML(field.name);
    let input;
    if (field.type === "select" || field.type === "rating") {
      input = `<select name="${name}" ${field.type === "rating" ? "data-rating-picker" : ""} ${required}>${field.options.map(([key, label]) =>
        `<option value="${escapeHTML(key)}" ${String(value) === String(key) ? "selected" : ""}>${escapeHTML(label)}</option>`).join("")}</select>`;
    } else if (field.type === "cover") {
      const preview = value ? `<img class="cover-upload-preview" src="${escapeHTML(value)}" alt="Vista previa de portada">` : "";
      input = `<div class="cover-upload-control"><div class="cover-upload-preview-frame${value ? " has-image" : ""}" data-cover-preview-frame>${preview}<span data-cover-empty${value ? " hidden" : ""}>Sin portada</span></div><div class="cover-upload-actions"><input type="hidden" name="coverImage" value="${escapeHTML(value)}"><label class="secondary-button cover-upload-label">Añadir o cambiar imagen<input class="cover-upload-file" name="coverImageFile" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" aria-label="Añadir o cambiar imagen"></label><button class="secondary-button" type="button" data-remove-cover${value ? "" : " hidden"}>Quitar imagen</button></div><small>Solo JPG o PNG, máximo 5 MB. Resolución máxima: 30 megapíxeles. La portada se optimiza al cargar.</small></div>`;
    } else if (field.type === "isbn") {
      input = `<div class="isbn-lookup"><label class="isbn-field-label" for="${name}">${escapeHTML(field.label)}</label><input id="${name}" name="${name}" type="text" inputmode="numeric" autocomplete="off" value="${escapeHTML(value)}" maxlength="20" ${required}><div class="isbn-lookup-actions"><button class="secondary-button" type="button" data-isbn-scan>Escanear ISBN</button><button class="secondary-button" type="button" data-isbn-search>Buscar en CRA</button><button class="secondary-button" type="button" data-isbn-barcode-toggle>Ver código de barras</button></div><div class="isbn-barcode-preview" data-isbn-barcode-preview hidden></div><p class="isbn-lookup-status" data-isbn-status aria-live="polite"></p><div class="isbn-camera" data-isbn-camera hidden><video data-isbn-video playsinline muted></video><button class="secondary-button" type="button" data-isbn-stop>Detener cámara</button></div></div>`;
    } else if (field.type === "checkbox") {
      input = `<input name="${name}" type="checkbox" value="true" ${field.checked ? "checked" : ""}>`;
    } else if (field.type === "textarea") {
      input = `<textarea name="${name}" maxlength="${field.maxlength || 1000}" ${required}>${escapeHTML(value)}</textarea>`;
    } else {
      input = `<input name="${name}" type="${field.type || "text"}" value="${escapeHTML(value)}"
        ${field.min !== undefined ? `min="${field.min}"` : ""} ${field.max !== undefined ? `max="${field.max}"` : ""}
        ${field.maxlength ? `maxlength="${field.maxlength}"` : ""} ${required}>`;
    }
    const wrapper = field.type === "cover" || field.type === "isbn" ? "div" : "label";
    const conditional = field.name === "classroom" ? " data-classroom-field" : "";
    const label = field.type === "isbn" ? "" : escapeHTML(field.label);
    return `<${wrapper} class="form-field"${conditional}>${label}${input}</${wrapper}>`;
  }).join("") + `<p class="form-error" id="management-form-error" role="alert" hidden></p>
    <div class="form-actions"><button class="secondary-button" type="button" id="cancel-management">Cancelar</button><button class="action-button" type="submit">Guardar</button></div>`;
  form.querySelectorAll('input[type="date"]').forEach(attachDatePicker);
  form.querySelectorAll("select").forEach(attachCustomSelect);
  bindIsbnLookup(form);
  const locationSelect = form.querySelector('[name="locationType"]');
  const classroomSelect = form.querySelector('[name="classroom"]');
  const classroomField = form.querySelector("[data-classroom-field]");
  if (locationSelect && classroomSelect && classroomField) {
    const updateClassroomVisibility = () => {
      const isClassroom = locationSelect.value === "Sala de clases";
      classroomField.hidden = !isClassroom;
      classroomSelect.disabled = !isClassroom;
      classroomSelect.required = isClassroom;
      if (!isClassroom) classroomSelect.value = "";
      refreshCustomSelect(classroomSelect);
    };
    locationSelect.addEventListener("change", updateClassroomVisibility);
    updateClassroomVisibility();
  }
  const coverFileInput = form.querySelector('[name="coverImageFile"]');
  const coverValueInput = form.querySelector('[name="coverImage"]');
  if (coverFileInput && coverValueInput) {
    const previewFrame = form.querySelector("[data-cover-preview-frame]");
    const removeCoverButton = form.querySelector("[data-remove-cover]");
    const showPreview = (src) => {
      previewFrame.innerHTML = src
        ? `<img class="cover-upload-preview" src="${escapeHTML(src)}" alt="Vista previa de portada">`
        : "<span data-cover-empty>Sin portada</span>";
      previewFrame.classList.toggle("has-image", Boolean(src));
      removeCoverButton.hidden = !src;
    };
    coverFileInput.addEventListener("change", async () => {
      const file = coverFileInput.files?.[0];
      if (!file) return;
      try {
        const encoded = await encodeUploadedCover(file);
        coverValueInput.value = encoded;
        showPreview(encoded);
      } catch (error) {
        coverFileInput.value = "";
        toast(error.message, "error");
      }
    });
    removeCoverButton.addEventListener("click", () => {
      coverValueInput.value = "";
      coverFileInput.value = "";
      showPreview("");
    });
  }
  const loanDateInput = form.querySelector('[name="loanDate"]');
  const dueDateInput = form.querySelector('[name="dueDate"]');
  if (loanDateInput && dueDateInput) {
    loanDateInput.addEventListener("change", () => {
      updateDatePickerBounds(loanDateInput, "", dateToday());
      updateDatePickerBounds(dueDateInput, loanDateInput.value, dateAfterDays(loanDateInput.value, 14));
    });
  }

  $("#cancel-management").addEventListener("click", () => dialog.close());
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    const errorRegion = $("#management-form-error");
    const cancel = $("#cancel-management");
    const close = $("#management-dialog-close");
    submit.disabled = cancel.disabled = close.disabled = true;
    errorRegion.hidden = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      delete values.coverImageFile;
      const result = await onSubmit(values);
      dialog.close();
      if (result?.ticketId) showLoanTicket(result.id);
    } catch (error) {
      displayError(error, errorRegion);
    } finally {
      submit.disabled = cancel.disabled = close.disabled = false;
    }
  };
  dialog.showModal();
}

function bookFields(book = {}) {
  return [
    { name: "title", label: "Título", value: book.title, maxlength: 120 },
    { name: "author", label: "Autor", value: book.author, maxlength: 100 },
    { name: "isbn", label: "ISBN", type: "isbn", value: book.isbn, maxlength: 20 },
    { name: "publisher", label: "Editorial", value: book.publisher, maxlength: 100 },
    { name: "year", label: "Año de edición", type: "number", value: book.year ?? "", min: 0, max: 2100, required: false },
    { name: "category", label: "Categoría", value: book.category || "Narrativa", maxlength: 50 },
    { name: "description", label: "Descripción", type: "textarea", value: book.description, required: false, maxlength: 600 },
    { name: "total", label: "Cantidad total de ejemplares", type: "number", value: book.total ?? 1, min: 0, max: 10000 },
    { name: "condition", label: "Estado físico", type: "select", value: book.condition || "Bueno", options: [["Nuevo", "Nuevo"], ["Bueno", "Bueno"], ["Regular", "Regular"], ["Deteriorado", "Deteriorado"]] },
    { name: "locationType", label: "Zona", type: "select", value: book.locationType || "Biblioteca", options: [["Biblioteca", "Biblioteca"], ["Sala de clases", "Sala de clases"]] },
    { name: "classroom", label: "Curso", type: "select", dependsOn: "locationType", value: book.classroom || "1ro", required: false, options: [["Pre-kínder", "Pre-kínder"], ["Kínder", "Kínder"], ["1ro", "1ro básico"], ["2do", "2do básico"], ["3ro", "3ro básico"], ["4to", "4to básico"], ["5to", "5to básico"], ["6to", "6to básico"], ["7mo", "7mo básico"], ["8vo", "8vo básico"]] },
    { name: "coverImage", label: "Portada del libro", type: "cover", value: coverArtworkForBook(book) },
  ];
}

function confirmBookDeletion(book) {
  const dialog = $("#delete-confirm-dialog");
  const form = $("#delete-confirm-form");
  const checkbox = $("#delete-confirm-checkbox");
  const submit = $("#delete-confirm-submit");
  const cancel = $("#delete-confirm-cancel");
  const close = $("#delete-confirm-close");
  const errorRegion = $("#delete-confirm-error");
  if (!dialog || !form || !checkbox || !submit || !cancel || !close || !errorRegion) {
    toast("No se pudo abrir la confirmación para eliminar el libro.", "error");
    return;
  }

  $("#delete-confirm-book").textContent = book.title;
  checkbox.checked = false;
  checkbox.disabled = false;
  submit.disabled = true;
  cancel.disabled = false;
  close.disabled = false;
  errorRegion.hidden = true;
  errorRegion.textContent = "";
  submit.dataset.busy = "false";
  checkbox.onchange = () => { submit.disabled = !checkbox.checked; };
  cancel.onclick = close.onclick = () => {
    if (submit.dataset.busy !== "true") dialog.close();
  };
  dialog.oncancel = (event) => {
    if (submit.dataset.busy === "true") event.preventDefault();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!checkbox.checked || submit.dataset.busy === "true") return;
    submit.dataset.busy = "true";
    submit.disabled = checkbox.disabled = cancel.disabled = close.disabled = true;
    errorRegion.hidden = true;
    try {
      await mutate(`/books/${encodeURIComponent(book.id)}`, "DELETE", undefined, "Libro eliminado.");
      dialog.close();
    } catch (error) {
      displayError(error, errorRegion);
    } finally {
      submit.dataset.busy = "false";
      checkbox.disabled = cancel.disabled = close.disabled = false;
      submit.disabled = !checkbox.checked;
    }
  };
  dialog.showModal();
  checkbox.focus();
}

function addOrEditBook(book) {
  openForm(book ? "Editar libro" : "Registrar nuevo libro", bookFields(book), (values) => {
    const path = book ? `/books/${encodeURIComponent(book.id)}` : "/books";
    return mutate(path, book ? "PATCH" : "POST", values, book ? "Libro actualizado." : "Libro registrado.");
  });
}

function addStudent() {
  openForm("Registrar estudiante", [
    { name: "name", label: "Nombre completo", maxlength: 100 },
    { name: "classroom", label: "Curso (opcional)", maxlength: 40, required: false },
  ], async (values) => {
    await mutate("/students", "POST", values, "Estudiante registrado.");
    const search = $("#student-directory-search");
    if (search) search.value = "";
    selectedStudentKey = "";
    studentDirectoryView = "list";
    renderStudentDirectory();
  });
}

function addLoan() {
  const options = data.books.filter((book) => book.available > 0).map((book) => [book.id, `${book.title} (${book.available} disponibles)`]);
  if (!options.length) {
    toast("No hay ejemplares disponibles para prestar.", "error");
    return;
  }
  const today = dateToday();
  const due = new Date(Date.parse(today) + 14 * 86400000).toISOString().slice(0, 10);
  openForm("Registrar préstamo", [
    { name: "user", label: "Nombre del estudiante", maxlength: 100 },
    { name: "bookId", label: "Libro", type: "select", options },
    { name: "loanDate", label: "Fecha de préstamo", type: "date", value: today, max: today },
    { name: "dueDate", label: "Fecha límite de devolución (máximo 14 días)", type: "date", value: due, min: today, max: due },
  ], (values) => mutate("/loans", "POST", {
    ...values,
    ticketRequested: true,
  }, "Préstamo registrado y stock actualizado."));
}

function addReview(review, selectedBookId) {
  const eligibleBookIds = new Set([
    ...data.requests.filter((request) => request.type === "loan").map((request) => request.bookId),
    ...data.loans.map((loan) => loan.bookId),
  ]);
  const options = data.books
    .filter((book) => data.user.role === "admin" || eligibleBookIds.has(book.id))
    .map((book) => [book.id, book.title]);
  if (review && !data.books.some((book) => book.id === review.bookId)) options.unshift([review.bookId, review.bookTitle || "Libro eliminado"]);
  if (!options.length) {
    toast(data.user.role === "student"
      ? "Primero debes solicitar un préstamo para poder reseñar un libro."
      : "No hay libros disponibles para reseñar.", "error");
    return;
  }
  openForm(review ? "Editar reseña" : "Publicar reseña", [
    { name: "bookId", label: "Libro", type: "select", value: review?.bookId || selectedBookId || options[0][0], options },
    { name: "rating", label: "Calificación", type: "rating", value: review?.rating || 5, options: [[1, "1 estrella"], [2, "2 estrellas"], [3, "3 estrellas"], [4, "4 estrellas"], [5, "5 estrellas"]] },
    { name: "comment", label: "Comentario", type: "textarea", value: review?.comment, maxlength: 600 },
  ], (values) => {
    const path = review ? `/reviews/${encodeURIComponent(review.id)}` : "/reviews";
    return mutate(path, review ? "PATCH" : "POST", values, review ? "Reseña actualizada." : "Reseña publicada.");
  });
}
