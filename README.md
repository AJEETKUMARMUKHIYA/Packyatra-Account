# PackYatra Accounting System

**Packyatra Relocation Private Limited — Revenue MIS, GST, TDS, Vendor Settlement & Token Management System**

## Architecture Overview

1. **Frontend (VS Code / Vite + React on Port 3000)**:
   - React 19, TypeScript, Material UI (MUI), React Router, Axios (cookie-based session authentication), Recharts, React Hook Form, SheetJS (`xlsx`), and jsPDF.
   - Proxies `/api/*` requests to `http://localhost:5050` when running via `npm run dev:frontend`.
2. **Backend Options**:
   - **ASP.NET Core 9 & SQL Server (`/backend-dotnet/` in Visual Studio)**: Full `.NET 9` Web API on `http://localhost:5050` (`https://localhost:5051`) with Swagger/OpenAPI and Cookie Authentication.
   - **Node.js + Express (`server.ts`)**: Full-stack server on port `3000` (`npm run dev`) or standalone API server on port `5050` (`npm run dev:backend`).

## Running Locally (VS Code Frontend + Visual Studio Backend)

1. **Start Backend in Visual Studio**:
   - Open `/backend-dotnet/PackYatra.Api.csproj` in Visual Studio.
   - Verify `ConnectionStrings:DefaultConnection` in `/backend-dotnet/appsettings.json`.
   - Select the `http` profile (`http://localhost:5050`) and press **F5** (or run `dotnet run` inside `backend-dotnet/`).
2. **Start Frontend in Visual Studio Code**:
   ```bash
   npm install
   npm run dev:frontend
   ```
   Open `http://localhost:3000` in your browser. All `/api/*` requests automatically proxy to `http://localhost:5050`.

## Separate Frontend & Backend Hosting (`.env`)

When deploying the frontend and `.NET 9` backend on different URLs:

1. **Build-time (`.env.production`)** — keeps local `.env` separate from production:
   - Local `.env`: leave `VITE_API_URL=` blank (or `http://localhost:5050/api`).
   - Production `.env.production`:
     ```env
     VITE_API_URL=https://api.yourdomain.com/api
     ```
   - Run `npm run build` and deploy the `dist/` folder to your frontend host (IIS, Nginx, Vercel, Netlify, etc.).
2. **Runtime override without rebuilding (`dist/env-config.js`)**:
   - Edit `dist/env-config.js` directly on the server (`window.__APP_CONFIG__ = { API_URL: "https://api.yourdomain.com/api" };`), or serve `dist/` with Node (`npm start`) which injects `VITE_API_URL` from `.env` automatically.
3. **Backend Environment / `appsettings.json`**:
   Set `CORS_ORIGIN=https://app.yourdomain.com` (or `Cors:AllowedOrigins` in `appsettings.json`) so cross-domain credentialed requests and HTTPS session cookies (`SameSite=None; Secure`) work cleanly.

## Running All-in-One (VS Code Only)

```bash
npm install
npm test
npm run lint
npm run build
npm run dev
```
