# Tablillas de tareas

Gestor visual de tareas inspirado en las tablillas de control aereo. Permite crear, editar y reordenar tareas por prioridad con una interfaz de arrastrar y soltar.

## Caracteristicas

- Tablillas editables con codigo, tarea, responsable, estado, fecha, tipo y nota.
- Reordenacion por prioridad mediante drag and drop.
- Animacion visual durante el arrastre: tablilla fantasma, destino marcado y aterrizaje suave.
- Datos persistidos en `localStorage`.
- Version standalone: funciona sirviendo archivos estaticos, sin backend.

## Ejecutar en local

Desde la raiz del proyecto:

```bash
python3 -m http.server 4173
```

Despues abre:

```text
http://localhost:4173/
```

## Estructura principal

- `index.html`: entrada de la app.
- `src/standalone.js`: logica de la version standalone.
- `src/styles.css`: estilos e interacciones visuales.
- `src/App.jsx`: version React equivalente para una futura integracion con Vite.

## Notas

La app guarda los cambios en el navegador. Si quieres reiniciar los datos, borra el `localStorage` del sitio desde las herramientas del navegador.
