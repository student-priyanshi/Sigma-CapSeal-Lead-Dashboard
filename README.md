# Trade Show Lead Generation Dashboard
**Electronics Devices Worldwide Pvt. Ltd. – Sigma CapSeal**

A full-stack B2B SaaS Trade Show Lead Generation & Pipeline Management application covering **USA**, **Vietnam**, and **Philippines** campaigns.

## Technology Stack
- **Frontend**: React.js + Vite + JavaScript + Tailwind CSS + Recharts
- **Backend**: Node.js + Express.js + JWT Authentication (`bcryptjs`, `jsonwebtoken`, `multer`, `xlsx`, `pdfkit`)
- **Database**: PostgreSQL (`pg`)

## Project Structure
- `backend/` — Express REST API, PostgreSQL schema (`src/db/schema.sql`), initializers/seeders (`src/db/init.js`, `src/db/seedDemo.js`, `src/db/clearDemo.js`), and integration tests (`tests/api.test.js`)
- `frontend/` — React JavaScript + Vite + Tailwind CSS + Recharts dashboard

## Windows VS Code Terminal Commands

### 1. Install Dependencies
```powershell
npm.cmd run install:all
```
*(If PowerShell ExecutionPolicy blocks `npm`, use `npm.cmd` instead of `npm`, or run in VS Code Command Prompt / Git Bash.)*

### 2. Configure PostgreSQL
Edit `backend/.env` with your local PostgreSQL credentials:
```env
PORT=5000
PGHOST=localhost
PGPORT=5432
PGDATABASE=sigma_capseal_leads
PGUSER=postgres
PGPASSWORD=your_postgres_password
JWT_SECRET=your_strong_jwt_secret
CORS_ORIGIN=http://localhost:5173
```

### 3. Initialize Database Tables & Countries
```powershell
npm.cmd run db:init
```
Optional: load clearly labelled `[DEMO]` sample records and demo user (`demo@sigmacapseal.com` / `Demo@1234`):
```powershell
npm.cmd run db:seed
```

### 4. Run Backend & Frontend
Start both servers concurrently:
```powershell
npm.cmd run dev
```
Or run them in two separate VS Code terminals:
- Terminal 1 (Backend API on `http://localhost:5000`):
  ```powershell
  npm.cmd run dev:backend
  ```
- Terminal 2 (Frontend UI on `http://localhost:5173`):
  ```powershell
  npm.cmd run dev:frontend
  ```

### 5. Run Tests & Production Build
```powershell
npm.cmd test
npm.cmd run build
```
