import { useEffect, useMemo, useState } from "react";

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

function loadTasks() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : initialTasks;
  } catch {
    return initialTasks;
  }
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

export default function App() {
  const [tasks, setTasks] = useState(loadTasks);
  const [draggedId, setDraggedId] = useState(null);
  const [dropId, setDropId] = useState(null);
  const [lastMovedId, setLastMovedId] = useState(null);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }, [tasks]);

  const dashboard = useMemo(() => {
    const urgent = tasks.filter((task) => task.status === "Bloqueada" || task.due.startsWith("Hoy")).length;
    const ready = tasks.filter((task) => task.status === "Lista").length;
    return { total: tasks.length, urgent, ready };
  }, [tasks]);

  function addTask() {
    const task = createTask();
    setTasks((current) => [task, ...current]);
    setLastMovedId(task.id);
  }

  function updateTask(id, field, value) {
    setTasks((current) => current.map((task) => (task.id === id ? { ...task, [field]: value } : task)));
  }

  function removeTask(id) {
    setTasks((current) => current.filter((task) => task.id !== id));
  }

  function moveTask(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    setTasks((current) => {
      const fromIndex = current.findIndex((task) => task.id === fromId);
      const toIndex = current.findIndex((task) => task.id === toId);
      if (fromIndex < 0 || toIndex < 0) return current;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setLastMovedId(fromId);
  }

  function handleDragStart(event, id) {
    setDraggedId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  }

  function handleDrop(event, targetId) {
    event.preventDefault();
    moveTask(event.dataTransfer.getData("text/plain") || draggedId, targetId);
    setDraggedId(null);
    setDropId(null);
  }

  function handleDragEnd() {
    setDraggedId(null);
    setDropId(null);
  }

  return (
    <main className="tower-shell">
      <header className="tower-header">
        <div>
          <p className="eyebrow">Control de prioridades</p>
          <h1>Tablillas de tareas</h1>
          <p className="header-copy">Ordena el tráfico de trabajo moviendo cada tablilla según urgencia, bloqueo o próxima acción.</p>
        </div>
        <section className="radar-panel" aria-label="Resumen">
          <span><strong>{dashboard.total}</strong> activas</span>
          <span><strong>{dashboard.urgent}</strong> críticas</span>
          <span><strong>{dashboard.ready}</strong> listas</span>
        </section>
      </header>

      <section className="control-bar" aria-label="Acciones">
        <div>
          <span className="signal-dot" />
          <strong>Prioridad superior</strong>
        </div>
        <button type="button" onClick={addTask}>Nueva tablilla</button>
      </section>

      <section className="strip-rack" aria-label="Tablillas reordenables">
        {tasks.map((task, index) => (
          <article
            className={[
              "flight-strip",
              `tone-${statusTone[task.status] || "waiting"}`,
              draggedId === task.id ? "is-dragging" : "",
              dropId === task.id && draggedId !== task.id ? "is-drop-target" : "",
              lastMovedId === task.id ? "has-landed" : "",
            ].filter(Boolean).join(" ")}
            draggable
            key={task.id}
            onAnimationEnd={() => setLastMovedId(null)}
            onDragEnd={handleDragEnd}
            onDragEnter={() => setDropId(task.id)}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDragStart={(event) => handleDragStart(event, task.id)}
            onDrop={(event) => handleDrop(event, task.id)}
          >
            <div className="priority-column">
              <span>{String(index + 1).padStart(2, "0")}</span>
              <span className="grip" aria-hidden="true">⋮⋮</span>
            </div>

            <div className="strip-main">
              <label className="code-field">
                <span>Código</span>
                <input value={task.code} onChange={(event) => updateTask(task.id, "code", event.target.value)} />
              </label>
              <label className="title-field">
                <span>Tarea</span>
                <input value={task.title} onChange={(event) => updateTask(task.id, "title", event.target.value)} />
              </label>
              <label>
                <span>Responsable</span>
                <input value={task.owner} onChange={(event) => updateTask(task.id, "owner", event.target.value)} />
              </label>
              <label>
                <span>Estado</span>
                <select value={task.status} onChange={(event) => updateTask(task.id, "status", event.target.value)}>
                  <option>En curso</option>
                  <option>Bloqueada</option>
                  <option>Lista</option>
                  <option>En espera</option>
                </select>
              </label>
              <label>
                <span>Hora / fecha</span>
                <input value={task.due} onChange={(event) => updateTask(task.id, "due", event.target.value)} />
              </label>
              <label>
                <span>Tipo</span>
                <input value={task.type} onChange={(event) => updateTask(task.id, "type", event.target.value)} />
              </label>
            </div>

            <label className="strip-note">
              <span>Nota</span>
              <textarea value={task.note} onChange={(event) => updateTask(task.id, "note", event.target.value)} rows="2" />
            </label>

            <button className="remove-button" type="button" aria-label={`Eliminar ${task.title}`} onClick={() => removeTask(task.id)}>×</button>
          </article>
        ))}
      </section>
    </main>
  );
}
