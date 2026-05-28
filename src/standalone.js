const STORAGE_KEY = "airstrip-task-manager:v1";

const initialTasks = [
  {
    id: "strip-1",
    code: "UX-214",
    title: "Cerrar flujo de alta",
    owner: "Laura",
    status: "En curso",
    due: "Hoy 16:30",
    type: "Operación",
    note: "Validar copia final y estados vacíos antes de pasar a revisión.",
  },
  {
    id: "strip-2",
    code: "API-089",
    title: "Revisar webhooks de pago",
    owner: "Mario",
    status: "Bloqueada",
    due: "Hoy 18:00",
    type: "Incidencia",
    note: "Pendiente de credenciales del proveedor.",
  },
  {
    id: "strip-3",
    code: "OPS-441",
    title: "Preparar checklist de despliegue",
    owner: "Nora",
    status: "Lista",
    due: "Mañana 09:00",
    type: "Control",
    note: "Añadir rollback y verificación post-release.",
  },
  {
    id: "strip-4",
    code: "CRM-128",
    title: "Segmentar clientes prioritarios",
    owner: "Irene",
    status: "En espera",
    due: "Viernes",
    type: "Análisis",
    note: "Cruzar actividad reciente con valor de cuenta.",
  },
];

const statusTone = {
  "En curso": "active",
  Bloqueada: "blocked",
  Lista: "ready",
  "En espera": "waiting",
};

let tasks = loadTasks();
let draggedId = null;
let dropId = null;
let lastMovedId = null;
let pointerDrag = null;
let dragGhost = null;

const root = document.getElementById("root");

function loadTasks() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : initialTasks;
  } catch {
    return initialTasks;
  }
}

function saveTasks() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function createTask() {
  return {
    id: crypto.randomUUID(),
    code: `TSK-${Math.floor(100 + Math.random() * 900)}`,
    title: "Nueva tarea",
    owner: "Sin asignar",
    status: "En espera",
    due: "Sin fecha",
    type: "General",
    note: "Describe el siguiente paso.",
  };
}

function render() {
  const urgent = tasks.filter((task) => task.status === "Bloqueada" || task.due.startsWith("Hoy")).length;
  const ready = tasks.filter((task) => task.status === "Lista").length;

  root.innerHTML = `
    <main class="tower-shell">
      <header class="tower-header">
        <div>
          <p class="eyebrow">Control de prioridades</p>
          <h1>Tablillas de tareas</h1>
          <p class="header-copy">Ordena el tráfico de trabajo moviendo cada tablilla según urgencia, bloqueo o próxima acción.</p>
        </div>
        <section class="radar-panel" aria-label="Resumen">
          <span><strong>${tasks.length}</strong> activas</span>
          <span><strong>${urgent}</strong> críticas</span>
          <span><strong>${ready}</strong> listas</span>
        </section>
      </header>

      <section class="control-bar" aria-label="Acciones">
        <div>
          <span class="signal-dot"></span>
          <strong>Prioridad superior</strong>
        </div>
        <button id="addTask" type="button">Nueva tablilla</button>
      </section>

      <section class="strip-rack" aria-label="Tablillas reordenables">
        ${tasks.map(taskHtml).join("")}
      </section>
    </main>
  `;

  document.getElementById("addTask").addEventListener("click", addTask);
  document.querySelectorAll(".flight-strip").forEach(bindStripEvents);
}

function taskHtml(task, index) {
  const classes = [
    "flight-strip",
    `tone-${statusTone[task.status] || "waiting"}`,
    draggedId === task.id ? "is-dragging" : "",
    dropId === task.id && draggedId !== task.id ? "is-drop-target" : "",
    lastMovedId === task.id ? "has-landed" : "",
  ].filter(Boolean).join(" ");

  return `
    <article class="${classes}" data-id="${task.id}">
      <div class="priority-column">
        <span>${String(index + 1).padStart(2, "0")}</span>
        <span class="grip" aria-hidden="true">⋮⋮</span>
      </div>

      <div class="strip-main">
        ${field("code", "Código", task.code, "input", "code-field")}
        ${field("title", "Tarea", task.title, "input", "title-field")}
        ${field("owner", "Responsable", task.owner)}
        <label>
          <span>Estado</span>
          <select data-field="status">
            ${["En curso", "Bloqueada", "Lista", "En espera"].map((status) => `<option ${status === task.status ? "selected" : ""}>${status}</option>`).join("")}
          </select>
        </label>
        ${field("due", "Hora / fecha", task.due)}
        ${field("type", "Tipo", task.type)}
      </div>

      <label class="strip-note">
        <span>Nota</span>
        <textarea data-field="note" rows="2">${escapeHtml(task.note)}</textarea>
      </label>

      <button class="remove-button" type="button" aria-label="Eliminar ${escapeAttr(task.title)}">×</button>
    </article>
  `;
}

function field(name, label, value, element = "input", className = "") {
  return `
    <label class="${className}">
      <span>${label}</span>
      <${element} data-field="${name}" value="${escapeAttr(value)}"></${element}>
    </label>
  `;
}

function bindStripEvents(strip) {
  const id = strip.dataset.id;

  strip.addEventListener("animationend", () => {
    lastMovedId = null;
    strip.classList.remove("has-landed");
  });

  strip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("input, textarea, select, button")) return;
    pointerDrag = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false };
    strip.setPointerCapture(event.pointerId);
  });

  strip.addEventListener("pointermove", (event) => {
    if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY);
    if (!pointerDrag.active && distance < 8) return;

    if (!pointerDrag.active) {
      pointerDrag.active = true;
      pointerDrag.offsetX = event.clientX - strip.getBoundingClientRect().left;
      pointerDrag.offsetY = event.clientY - strip.getBoundingClientRect().top;
      createDragGhost(strip, event.clientX, event.clientY);
    }
    draggedId = pointerDrag.id;
    moveDragGhost(event.clientX, event.clientY);
    strip.classList.add("is-dragging");
    document.body.classList.add("is-sorting");

    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".flight-strip");
    document.querySelectorAll(".flight-strip").forEach((item) => item.classList.remove("is-drop-target"));
    if (target && target.dataset.id !== draggedId) {
      dropId = target.dataset.id;
      target.classList.add("is-drop-target");
    }
  });

  strip.addEventListener("pointerup", (event) => {
    if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) return;
    const wasActive = pointerDrag.active;
    const fromId = pointerDrag.id;
    const toId = dropId;
    pointerDrag = null;
    draggedId = null;
    dropId = null;
    document.body.classList.remove("is-sorting");
    removeDragGhost();
    if (wasActive) {
      if (!toId || toId === fromId) {
        render();
        return;
      }
      moveTask(fromId, toId, true);
      return;
    }
    render();
  });

  strip.addEventListener("dragstart", (event) => {
    draggedId = id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
    strip.classList.add("is-dragging");
  });

  strip.addEventListener("dragenter", () => {
    dropId = id;
    document.querySelectorAll(".flight-strip").forEach((item) => item.classList.remove("is-drop-target"));
    if (draggedId !== id) strip.classList.add("is-drop-target");
  });

  strip.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  });

  strip.addEventListener("drop", (event) => {
    event.preventDefault();
    moveTask(event.dataTransfer.getData("text/plain") || draggedId, id);
    draggedId = null;
    dropId = null;
    render();
  });

  strip.addEventListener("dragend", () => {
    draggedId = null;
    dropId = null;
    document.querySelectorAll(".flight-strip").forEach((item) => item.classList.remove("is-dragging", "is-drop-target"));
    render();
  });

  strip.querySelectorAll("[data-field]").forEach((control) => {
    control.addEventListener("input", (event) => {
      updateTask(id, event.target.dataset.field, event.target.value);
    });
  });

  strip.querySelector(".remove-button").addEventListener("click", () => {
    tasks = tasks.filter((task) => task.id !== id);
    saveTasks();
    render();
  });
}

function addTask() {
  const task = createTask();
  tasks = [task, ...tasks];
  lastMovedId = task.id;
  saveTasks();
  render();
}

function updateTask(id, fieldName, value) {
  tasks = tasks.map((task) => (task.id === id ? { ...task, [fieldName]: value } : task));
  saveTasks();
}

function moveTask(fromId, toId, animate = false) {
  return moveTaskInternal(fromId, toId, animate);
}

function moveTaskInternal(fromId, toId, animate) {
  if (!fromId || !toId || fromId === toId) return;
  const beforeRects = animate ? captureStripRects() : null;
  const fromIndex = tasks.findIndex((task) => task.id === fromId);
  const toIndex = tasks.findIndex((task) => task.id === toId);
  if (fromIndex < 0 || toIndex < 0) return;

  const next = [...tasks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  tasks = next;
  lastMovedId = fromId;
  saveTasks();
  if (animate) {
    render();
    animateStripChanges(beforeRects);
  }
}

function captureStripRects() {
  const rects = new Map();
  document.querySelectorAll(".flight-strip").forEach((strip) => {
    rects.set(strip.dataset.id, strip.getBoundingClientRect());
  });
  return rects;
}

function animateStripChanges(beforeRects) {
  document.querySelectorAll(".flight-strip").forEach((strip) => {
    const before = beforeRects.get(strip.dataset.id);
    if (!before) return;
    const after = strip.getBoundingClientRect();
    const deltaX = before.left - after.left;
    const deltaY = before.top - after.top;
    if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) return;

    strip.animate(
      [
        { transform: `translate(${deltaX}px, ${deltaY}px)`, boxShadow: "0 22px 42px rgba(23, 32, 39, 0.18)" },
        { transform: "translate(0, 0)", boxShadow: "0 10px 22px rgba(23, 32, 39, 0.1)" },
      ],
      { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  });
}

function createDragGhost(strip, clientX, clientY) {
  removeDragGhost();
  const rect = strip.getBoundingClientRect();
  dragGhost = strip.cloneNode(true);
  dragGhost.classList.add("drag-ghost");
  dragGhost.style.width = `${rect.width}px`;
  dragGhost.style.height = `${rect.height}px`;
  document.body.appendChild(dragGhost);
  moveDragGhost(clientX, clientY);
}

function moveDragGhost(clientX, clientY) {
  if (!dragGhost || !pointerDrag) return;
  dragGhost.style.transform = `translate3d(${clientX - pointerDrag.offsetX}px, ${clientY - pointerDrag.offsetY}px, 0) rotate(-0.7deg)`;
}

function removeDragGhost() {
  if (!dragGhost) return;
  dragGhost.remove();
  dragGhost = null;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

render();
