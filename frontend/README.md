# Frontend de RutaEC

React 19 + Vite 8; componentes JS/JSX y servicios TypeScript. Node 24.19.0.

Desde esta carpeta:
```powershell
npm ci
npm run dev
npm run lint
npm test
npm run build
```

Servidor local: http://localhost:5173. La API debe estar disponible según VITE_API_URL y el proxy de Vite.
.env.example contiene una URL local, sin secretos.
Lint revisa JS/JSX y TS/TSX. Los tests se ejecutan secuencialmente para evitar colisiones entre servidores Vite.
Consultar el [README principal](../README.md) y los [flujos por rol](../docs/07_redisenio_roles.md).
