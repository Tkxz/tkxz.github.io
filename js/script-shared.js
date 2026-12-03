const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const normalizeBookISBN = (value) => String(value || "").replace(/^ISBN:?/i, "").replace(/[^0-9x]/gi, "").toUpperCase();
const EAN13_LEFT = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN13_LEFT_G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const EAN13_RIGHT = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const EAN13_PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

function isbnAsEan13(value) {
  const isbn = normalizeBookISBN(value);
  if (/^97[89]\d{10}$/.test(isbn)) {
    const sum = [...isbn.slice(0, 12)].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === Number(isbn[12]) ? isbn : "";
  }
  if (!/^\d{9}[\dX]$/.test(isbn)) return "";
  const isbn10Sum = [...isbn].reduce((sum, char, index) => sum + (char === "X" ? 10 : Number(char)) * (10 - index), 0);
  if (isbn10Sum % 11 !== 0) return "";
  const body = `978${isbn.slice(0, 9)}`;
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

function ean13Svg(value) {
  const isbn = isbnAsEan13(value);
  if (!isbn) return "";
  const digits = [...isbn].map(Number);
  const parity = EAN13_PARITY[digits[0]];
  const bits = `101${digits.slice(1, 7).map((digit, index) => (parity[index] === "L" ? EAN13_LEFT : EAN13_LEFT_G)[digit]).join("")}01010${digits.slice(7).map((digit) => EAN13_RIGHT[digit]).join("")}101`;
  let bars = "";
  [...bits].forEach((bit, index) => {
    if (bit !== "1") return;
    const guard = index < 3 || (index >= 45 && index < 50) || index >= 92;
    bars += `<rect x="${9 + index}" y="0" width="1" height="${guard ? 66 : 58}"/>`;
  });
  return `<svg class="isbn-barcode-svg" viewBox="0 0 113 70" role="img" aria-label="Código de barras ISBN ${isbn}" shape-rendering="crispEdges"><g fill="#111">${bars}</g><text x="56.5" y="69" text-anchor="middle">${isbn}</text></svg>`;
}
let zxingBrowserPromise;
function loadZXingBrowser() {
  if (globalThis.ZXingBrowser?.BrowserMultiFormatOneDReader) return Promise.resolve(globalThis.ZXingBrowser);
  if (!zxingBrowserPromise) {
    zxingBrowserPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://unpkg.com/@zxing/browser@0.2.1/umd/zxing-browser.min.js";
      script.async = true;
      script.onload = () => globalThis.ZXingBrowser?.BrowserMultiFormatOneDReader
        ? resolve(globalThis.ZXingBrowser)
        : reject(new Error("El lector de códigos no se cargó correctamente."));
      script.onerror = () => reject(new Error("No se pudo descargar el lector compatible; revisa la conexión a internet."));
      document.head.append(script);
    });
  }
  return zxingBrowserPromise;
}
async function startZXingScan(video, onValue) {
  const ZXingBrowser = await loadZXingBrowser();
  const reader = new ZXingBrowser.BrowserMultiFormatOneDReader();
  return reader.decodeFromVideoDevice(undefined, video, (result) => {
    if (result) onValue(result.getText());
  });
}
const localCoverArtworkForBook = (book) => typeof book?.coverImage === "string"
  ? book.coverImage
  : globalThis.BIBLIOTECA_BOOK_COVERS?.[book?.id] || "";
const coverArtworkForBook = (book) => localCoverArtworkForBook(book);

async function encodeUploadedCover(file) {
  if (!file || !["image/jpeg", "image/png"].includes(file.type)) throw new Error("Solo se permiten imágenes JPG o PNG.");
  if (file.size > 5 * 1024 * 1024) throw new Error("La imagen debe pesar 5 MB o menos.");
  const objectURL = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("No se pudo abrir esta imagen."));
      element.src = objectURL;
    });
    if (image.naturalWidth > 7000 || image.naturalHeight > 7000 || image.naturalWidth * image.naturalHeight > 30_000_000) {
      throw new Error("La resolución de la portada es demasiado grande.");
    }
    const scale = Math.min(1, 900 / image.naturalWidth, 1300 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo procesar la imagen.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [.84, .72, .60, .48]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      if (jpeg.length <= 800_000) return jpeg;
    }
    throw new Error("La imagen optimizada supera el límite permitido. Prueba con una imagen más pequeña.");
  } finally {
    URL.revokeObjectURL(objectURL);
  }
}

function bookCoverImageMarkup(book, className) {
  const source = localCoverArtworkForBook(book);
  if (!source) return "";
  const url = escapeHTML(source);
  // En tarjetas y detalle, un fondo difuminado de la propia portada rellena el espacio sobrante
  // (portadas cuadradas o de proporción distinta) sin recortar ni deformar la imagen.
  const backdrop = /^(book-cover-image|dialog-cover-image|inventory-detail-cover-image|mobile-shelf-cover)$/.test(className)
    ? `<span class="cover-backdrop" style="background-image:url('${url}')" aria-hidden="true"></span>` : "";
  return `${backdrop}<img class="${className}" src="${url}" alt="" loading="lazy" decoding="async" data-book-cover-image="true">`;
}
document.addEventListener("error", (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.dataset.bookCoverImage) return;
  image.parentElement?.querySelector(".cover-backdrop")?.remove();
  image.remove();
}, true);
const roleNames = { admin: "Administrador", student: "Estudiante" };
const pageRole = document.body.dataset.role;
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" });
const dateTime = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Santiago" });
const dateToday = () => localDate.format(new Date());
const dateAfterDays = (date, days) => {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
};
const formatDateLabel = (value) => value
  ? new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${value}T12:00:00Z`))
  : "Seleccionar fecha";
const dateAsISO = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const formatDate = (value) => {
  if (!value) return "—";
  if (value.length === 10) return new Date(`${value}T12:00:00`).toLocaleDateString("es-CL");
  return localDate.format(new Date(value)).split("-").reverse().join("-");
};
const dueDateTone = (value) => {
  if (!value) return "";
  const dueDay = Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${dateToday()}T00:00:00Z`);
  const days = Math.ceil((dueDay - today) / 86400000);
  return days < 0 ? "is-overdue" : days <= 3 ? "is-due-soon" : days <= 7 ? "is-due-warning" : "is-due-safe";
};
const isLateReturn = (loan) => {
  if (!loan.returnedAt || !loan.dueDate) return false;
  const returnDate = loan.returnedAt.length === 10
    ? loan.returnedAt
    : localDate.format(new Date(loan.returnedAt));
  return returnDate > loan.dueDate;
};

let activeDatePicker = null;
let activeSelectPicker = null;
let datePickerDismissalInstalled = false;
let datePickerInstance = 0;
const datePickerInstances = new WeakMap();
const selectPickerInstances = new WeakMap();

function closeDatePicker(returnFocus = false) {
  if (!activeDatePicker) return;
  const { control, popup, trigger } = activeDatePicker;
  if (activeDatePicker.topLayerOpen) popup.hidePopover();
  popup.hidden = true;
  control.classList.remove("is-open");
  trigger.setAttribute("aria-expanded", "false");
  activeDatePicker = null;
  if (returnFocus) trigger.focus();
}

function closeSelectPicker(returnFocus = false) {
  if (!activeSelectPicker) return;
  const { control, popup, trigger, topLayerOpen } = activeSelectPicker;
  if (topLayerOpen) popup.hidePopover();
  popup.hidden = true;
  control.classList.remove("is-open");
  trigger.setAttribute("aria-expanded", "false");
  activeSelectPicker = null;
  if (returnFocus) trigger.focus();
}

function installPickerDismissal() {
  if (datePickerDismissalInstalled) return;
  document.addEventListener("pointerdown", (event) => {
    if (activeDatePicker && !activeDatePicker.control.contains(event.target)) closeDatePicker();
    if (activeSelectPicker && !activeSelectPicker.control.contains(event.target)) closeSelectPicker();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (activeSelectPicker) {
      event.preventDefault();
      event.stopPropagation();
      closeSelectPicker(true);
    } else if (activeDatePicker) {
      event.preventDefault();
      event.stopPropagation();
      closeDatePicker(true);
    }
  });
  datePickerDismissalInstalled = true;
}

function renderDatePicker(state) {
  const { input, popup, month } = state;
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1);
  const lastDay = new Date(year, monthIndex + 1, 0);
  const min = input.dataset.minDate || "";
  const max = input.dataset.maxDate || "";
  const monthLabel = new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(firstDay);
  const heading = popup.querySelector(".calendar-month");
  heading.textContent = monthLabel.charAt(0).toLocaleUpperCase("es-CL") + monthLabel.slice(1);
  popup.setAttribute("aria-labelledby", heading.id);
  popup.querySelector(".calendar-grid").replaceChildren();

  const previousMonth = new Date(year, monthIndex, 0);
  const nextMonth = new Date(year, monthIndex + 1, 1);
  popup.querySelector("[data-calendar-prev]").disabled = Boolean(min && dateAsISO(previousMonth) < min);
  popup.querySelector("[data-calendar-next]").disabled = Boolean(max && dateAsISO(nextMonth) > max);

  const grid = popup.querySelector(".calendar-grid");
  const leadingDays = (firstDay.getDay() + 6) % 7;
  for (let blank = 0; blank < leadingDays; blank += 1) {
    const emptyCell = document.createElement("span");
    emptyCell.className = "calendar-empty";
    emptyCell.setAttribute("aria-hidden", "true");
    grid.append(emptyCell);
  }

  const today = dateToday();
  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    const date = new Date(year, monthIndex, day);
    const value = dateAsISO(date);
    const button = document.createElement("button");
    button.className = "calendar-day";
    button.type = "button";
    button.textContent = String(day);
    button.dataset.calendarDate = value;
    button.setAttribute("aria-label", formatDateLabel(value));
    button.setAttribute("aria-pressed", String(value === input.value));
    button.disabled = Boolean((min && value < min) || (max && value > max));
    if (value === today) button.classList.add("is-today");
    if (value === input.value) button.classList.add("is-selected");
    grid.append(button);
  }

  const trailingDays = (7 - (leadingDays + lastDay.getDate()) % 7) % 7;
  for (let blank = 0; blank < trailingDays; blank += 1) {
    const emptyCell = document.createElement("span");
    emptyCell.className = "calendar-empty";
    emptyCell.setAttribute("aria-hidden", "true");
    grid.append(emptyCell);
  }
  const todayButton = popup.querySelector("[data-calendar-today]");
  todayButton.disabled = Boolean((min && today < min) || (max && today > max));
  todayButton.setAttribute("aria-label", `Elegir hoy, ${formatDateLabel(today)}`);
  popup.querySelector(".calendar-caption").textContent = min || max
    ? `Fechas disponibles${min ? ` desde ${formatDateLabel(min)}` : ""}${max ? ` hasta ${formatDateLabel(max)}` : ""}`
    : "Selecciona una fecha";
}

function updateDatePickerBounds(input, min, max) {
  input.dataset.minDate = min || "";
  input.dataset.maxDate = max || "";
  if (min && input.value < min) input.value = min;
  if (max && input.value > max) input.value = max;
  const picker = datePickerInstances.get(input);
  if (!picker) return;
  picker.updateTrigger();
  if (activeDatePicker === picker.state && input.value) {
    const [year, month] = input.value.split("-").map(Number);
    picker.state.month = new Date(year, month - 1, 1);
    renderDatePicker(picker.state);
    positionDatePicker(picker.state);
  }
}

function positionDatePicker(state) {
  positionPickerPopover(state.control, state.trigger, state.popup);
}

function positionPickerPopover(control, trigger, popup) {
  const controlRect = control.getBoundingClientRect();
  const triggerRect = trigger.getBoundingClientRect();
  const popupRect = popup.getBoundingClientRect();
  const left = Math.max(12, Math.min(triggerRect.left, innerWidth - popupRect.width - 12));
  const roomBelow = innerHeight - triggerRect.bottom;
  const roomAbove = triggerRect.top;
  const above = roomBelow < popupRect.height + 12 && roomAbove > popupRect.height + 12;
  const preferredTop = above
    ? triggerRect.top - popupRect.height - 8
    : triggerRect.bottom + 8;
  const top = Math.max(12, Math.min(preferredTop, innerHeight - popupRect.height - 12));
  const topLayer = typeof popup.showPopover === "function";
  popup.style.left = `${topLayer ? left : left - controlRect.left}px`;
  popup.style.top = `${topLayer ? top : top - controlRect.top}px`;
}

function attachDatePicker(input) {
  if (input.dataset.customCalendar === "true") return;
  input.dataset.customCalendar = "true";
  input.dataset.minDate = input.min;
  input.dataset.maxDate = input.max;
  input.required = false;
  input.type = "hidden";

  const control = document.createElement("span");
  control.className = "date-picker-control";
  input.parentNode.insertBefore(control, input);
  control.append(input);

  const trigger = document.createElement("button");
  trigger.className = "date-picker-trigger";
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-expanded", "false");
  trigger.innerHTML = `<span class="date-picker-label"></span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5"></rect><path d="M7.5 3.5v3M16.5 3.5v3M4 9.5h16"></path></svg>`;
  control.append(trigger);

  const popup = document.createElement("div");
  popup.className = "calendar-popover";
  popup.setAttribute("popover", "manual");
  if (typeof popup.showPopover === "function") popup.classList.add("is-top-layer");
  popup.hidden = true;
  popup.setAttribute("role", "dialog");
  popup.innerHTML = `<div class="calendar-header">
      <button type="button" class="calendar-nav" data-calendar-prev aria-label="Mes anterior">‹</button>
      <h3 class="calendar-month"></h3>
      <button type="button" class="calendar-nav" data-calendar-next aria-label="Mes siguiente">›</button>
    </div>
    <div class="calendar-weekdays" aria-hidden="true"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
    <div class="calendar-grid"></div>
    <div class="calendar-footer"><span class="calendar-caption"></span><button type="button" data-calendar-today>Hoy</button></div>`;
  popup.querySelector(".calendar-month").id = `calendar-month-${++datePickerInstance}`;
  control.append(popup);

  const updateTrigger = () => {
    const label = formatDateLabel(input.value);
    trigger.querySelector(".date-picker-label").textContent = label;
    trigger.setAttribute("aria-label", `${input.closest("label")?.childNodes[0]?.textContent.trim() || "Fecha"}: ${label}`);
  };
  const getInitialMonth = () => {
    const value = input.value || input.dataset.minDate || dateToday();
    const [year, month] = value.split("-").map(Number);
    return new Date(year, month - 1, 1);
  };
  const state = { input, control, trigger, popup, month: getInitialMonth(), topLayerOpen: false };
  updateTrigger();
  datePickerInstances.set(input, { state, updateTrigger });

  trigger.addEventListener("click", () => {
    if (activeDatePicker?.trigger === trigger) {
      closeDatePicker();
      return;
    }
    closeSelectPicker();
    closeDatePicker();
    activeDatePicker = state;
    state.month = getInitialMonth();
    renderDatePicker(state);
    popup.hidden = false;
    if (typeof popup.showPopover === "function") {
      popup.showPopover();
      state.topLayerOpen = true;
    }
    control.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    positionDatePicker(state);
    (popup.querySelector(`[data-calendar-date="${input.value}"]:not(:disabled)`)
      || popup.querySelector(".calendar-day:not(:disabled)"))?.focus();
  });

  popup.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.hasAttribute("data-calendar-prev")) {
      state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1);
      renderDatePicker(state);
      positionDatePicker(state);
      popup.querySelector("[data-calendar-prev]").focus();
    } else if (button.hasAttribute("data-calendar-next")) {
      state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1);
      renderDatePicker(state);
      positionDatePicker(state);
      popup.querySelector("[data-calendar-next]").focus();
    } else {
      input.value = button.dataset.calendarDate || dateToday();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      updateTrigger();
      closeDatePicker(true);
    }
  });

  installPickerDismissal();
}

function refreshCustomSelect(select) {
  const instance = selectPickerInstances.get(select);
  if (!instance) return;
  if (instance.rating) {
    instance.update();
    return;
  }
  const selected = select.selectedOptions[0];
  const label = selected?.textContent.trim() || "Seleccionar una opción";
  instance.label.textContent = label;
  instance.trigger.setAttribute("aria-label", `${instance.name}: ${label}`);
  instance.trigger.disabled = select.disabled;
}

function attachRatingPicker(select) {
  if (selectPickerInstances.has(select)) return;
  select.required = false;
  select.hidden = true;
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  const control = document.createElement("span");
  control.className = "rating-picker-control";
  select.parentNode.insertBefore(control, select);
  control.append(select);
  const group = document.createElement("div");
  group.className = "rating-picker";
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", select.closest("label")?.childNodes[0]?.textContent.trim() || "Calificación");
  const stars = document.createElement("div");
  stars.className = "rating-stars";
  const feedback = document.createElement("span");
  feedback.className = "rating-feedback";
  feedback.setAttribute("aria-live", "polite");
  group.append(stars, feedback);
  control.append(group);

  let activePointerId = null;
  let startingRating = null;
  let dragChangedRating = false;
  let suppressDragClick = false;
  let ratingCommitted = false;
  const setRating = (value) => {
    ratingCommitted = true;
    select.value = String(value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const buttons = [...select.options].map((option) => {
    const value = Number(option.value);
    const button = document.createElement("button");
    button.className = "rating-star";
    button.type = "button";
    button.setAttribute("role", "radio");
    button.dataset.ratingValue = String(value);
    button.setAttribute("aria-label", option.textContent.trim());
    button.addEventListener("click", (event) => {
      if (suppressDragClick && event.detail > 0) {
        suppressDragClick = false;
        return;
      }
      setRating(value);
    });
    stars.append(button);
    return button;
  });
  const instance = { select, group, buttons, feedback };
  const updateRatingPicker = (preview = null) => {
    const selected = Number(select.value);
    const shown = Number(preview ?? selected);
    buttons.forEach((button) => {
      const value = Number(button.dataset.ratingValue);
      button.textContent = value <= shown ? "★" : "☆";
      button.classList.toggle("is-lit", value <= shown);
      button.setAttribute("aria-checked", String(value === selected));
      button.tabIndex = value === selected ? 0 : -1;
      button.disabled = select.disabled;
    });
    feedback.textContent = `${shown} ${shown === 1 ? "estrella" : "estrellas"}`;
  };
  const updateFromPointer = (event) => {
    if (event.pointerId !== activePointerId) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-rating-value]");
    if (!target || !group.contains(target)) return;
    const value = Number(target.dataset.ratingValue);
    if (value !== startingRating) dragChangedRating = true;
    setRating(value);
  };
  const finishPointer = (event) => {
    if (event.pointerId !== activePointerId) return;
    if (event.type === "pointerup") updateFromPointer(event);
    suppressDragClick = event.type === "pointerup" && dragChangedRating;
    activePointerId = null;
    document.removeEventListener("pointermove", updateFromPointer);
    document.removeEventListener("pointerup", finishPointer);
    document.removeEventListener("pointercancel", finishPointer);
    if (suppressDragClick) window.setTimeout(() => { suppressDragClick = false; }, 80);
  };
  group.addEventListener("pointerdown", (event) => {
    const button = event.target.closest("[data-rating-value]");
    if (!button || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    activePointerId = event.pointerId;
    startingRating = Number(button.dataset.ratingValue);
    dragChangedRating = false;
    setRating(startingRating);
    document.addEventListener("pointermove", updateFromPointer);
    document.addEventListener("pointerup", finishPointer);
    document.addEventListener("pointercancel", finishPointer);
  });
  group.addEventListener("pointerover", (event) => {
    const button = event.target.closest("[data-rating-value]");
    if (button && !ratingCommitted) updateRatingPicker(Number(button.dataset.ratingValue));
  });
  group.addEventListener("pointerleave", () => updateRatingPicker());
  group.addEventListener("focusin", (event) => {
    const button = event.target.closest("[data-rating-value]");
    if (button && !ratingCommitted) updateRatingPicker(Number(button.dataset.ratingValue));
  });
  group.addEventListener("focusout", (event) => {
    if (!group.contains(event.relatedTarget)) updateRatingPicker();
  });
  group.addEventListener("keydown", (event) => {
    const current = Number(event.target.closest("[data-rating-value]")?.dataset.ratingValue);
    if (!current) return;
    const values = buttons.map((button) => Number(button.dataset.ratingValue));
    const next = event.key === "ArrowRight" || event.key === "ArrowUp" ? Math.min(Math.max(...values), current + 1)
      : event.key === "ArrowLeft" || event.key === "ArrowDown" ? Math.max(Math.min(...values), current - 1)
      : event.key === "Home" ? Math.min(...values)
      : event.key === "End" ? Math.max(...values)
      : null;
    if (next === null) return;
    event.preventDefault();
    const button = buttons.find((item) => Number(item.dataset.ratingValue) === next);
    button?.click();
    button?.focus();
  });
  selectPickerInstances.set(select, { rating: true, update: updateRatingPicker });
  select.addEventListener("change", () => updateRatingPicker());
  updateRatingPicker();
}

function attachCustomSelect(select) {
  if (select.hasAttribute("data-rating-picker")) {
    attachRatingPicker(select);
    return;
  }
  if (selectPickerInstances.has(select)) return;
  const name = select.getAttribute("aria-label")
    || select.closest("label")?.childNodes[0]?.textContent.trim()
    || "Seleccionar una opción";
  select.required = false;
  select.hidden = true;
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  const control = document.createElement("span");
  control.className = "custom-select-control";
  select.parentNode.insertBefore(control, select);
  control.append(select);

  const trigger = document.createElement("button");
  trigger.className = "custom-select-trigger";
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.innerHTML = `<span class="custom-select-label"></span><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 7.5 5 5 5-5"></path></svg>`;
  control.append(trigger);

  const popup = document.createElement("div");
  popup.className = "custom-select-popover";
  popup.setAttribute("role", "listbox");
  popup.setAttribute("aria-label", `${name}: opciones`);
  popup.setAttribute("popover", "manual");
  if (typeof popup.showPopover === "function") popup.classList.add("is-top-layer");
  popup.hidden = true;
  control.append(popup);

  const instance = { select, control, trigger, popup, name, label: trigger.querySelector(".custom-select-label"), topLayerOpen: false };
  selectPickerInstances.set(select, { ...instance, rating: false });
  const refresh = () => refreshCustomSelect(select);
  const renderOptions = () => {
    popup.replaceChildren();
    [...select.options].forEach((option) => {
      const button = document.createElement("button");
      button.className = "select-option";
      button.type = "button";
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(option.selected));
      button.disabled = option.disabled;
      button.dataset.selectValue = option.value;
      button.textContent = option.textContent.trim();
      popup.append(button);
    });
  };
  trigger.addEventListener("click", () => {
    if (activeSelectPicker?.trigger === trigger) {
      closeSelectPicker();
      return;
    }
    closeDatePicker();
    closeSelectPicker();
    renderOptions();
    popup.hidden = false;
    if (typeof popup.showPopover === "function") {
      popup.showPopover();
      instance.topLayerOpen = true;
    }
    control.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    activeSelectPicker = instance;
    positionPickerPopover(control, trigger, popup);
    const selected = popup.querySelector('[aria-selected="true"]:not(:disabled)')
      || popup.querySelector(".select-option:not(:disabled)");
    selected?.focus();
    selected?.scrollIntoView({ block: "nearest" });
  });
  popup.addEventListener("click", (event) => {
    const option = event.target.closest(".select-option");
    if (!option || option.disabled) return;
    select.value = option.dataset.selectValue;
    closeSelectPicker(true);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  popup.addEventListener("keydown", (event) => {
    const options = [...popup.querySelectorAll(".select-option:not(:disabled)")];
    const current = options.indexOf(document.activeElement);
    let next = null;
    if (event.key === "ArrowDown") next = Math.min(options.length - 1, current + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = options.length - 1;
    if (next !== null) {
      event.preventDefault();
      options[next]?.focus();
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      instance.searchTerm = `${instance.searchTerm || ""}${event.key}`.toLocaleLowerCase("es");
      window.clearTimeout(instance.searchTimer);
      instance.searchTimer = window.setTimeout(() => { instance.searchTerm = ""; }, 700);
      const start = Math.max(0, current + 1);
      const orderedOptions = [...options.slice(start), ...options.slice(0, start)];
      const match = orderedOptions.find((option) => option.textContent.trim().toLocaleLowerCase("es").includes(instance.searchTerm));
      if (match) {
        event.preventDefault();
        match.focus();
      }
    }
  });
  control.addEventListener("focusout", (event) => {
    if (activeSelectPicker === instance && !control.contains(event.relatedTarget)) closeSelectPicker();
  });
  select.addEventListener("change", refresh);
  selectPickerInstances.set(select, { ...instance, rating: false, refresh });
  refresh();
  installPickerDismissal();
}
