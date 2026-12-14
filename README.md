# PackYatra Accounting System

**Packyatra Relocation Private Limited — Revenue MIS, GST, TDS, Vendor Settlement & Token Management System**

## Architecture Overview

1. **Live Full-Stack Web Application (Port 3000)**:
   - **Frontend**: React 19, TypeScript, Material UI (MUI), React Router, Axios, Recharts, React Hook Form, SheetJS (`xlsx`), and jsPDF.
   - **Backend**: Node.js + Express (`server.ts`) with server-side financial calculation engine (`src/services/calculationService.ts`), Drizzle ORM (`src/db/schema.ts`), and Firebase Authentication + Role-Based Authorization (`Admin`, `Accountant`, `Operations`, `Viewer`).
   - **Database**: Cloud SQL for PostgreSQL (with normalized tables, `numeric(18,2)` monetary columns, `numeric(5,2)` percentage columns, indexes, and transactional booking creation).
2. **ASP.NET Core 8 & Microsoft SQL Server Reference Codebase (`/backend-dotnet/`)**:
   - Complete `.NET 8` Web API (`Program.cs`, `PackYatra.Api.csproj`, `appsettings.json`, `Models/Entities.cs`, `DTOs/ApiDtos.cs`, `Data/PackYatraDbContext.cs`, `Data/SqlServerSchema.sql`, `Services/CalculationService.cs`, `Repositories/BookingRepository.cs`, `Controllers/ApiControllers.cs`) with Swagger/OpenAPI and JWT Role-Based Authorization.

## Business Calculation Rules (Backend-Enforced)

- **GST**: `GST Amount = Total Amount × GST% / 100`, `Total + GST = Total Amount + GST Amount` (`0%`, `10%`, `18%`).
- **Expected Token**: `10%` of base `Total Amount` (tracked separately from actual receipts).
- **Local Shifting**: Vendor Share `85%` of base, TDS `1%` of Vendor Share, PackYatra Revenue `15%` of base, Net Payable = `Gross Share − TDS`.
- **Line Shifting**: Vendor Share `80%` of base, TDS `1%` of Vendor Share, PackYatra Revenue `20%` of base, Net Payable = `Gross Share − TDS`.

## Running & Testing

```bash
# Install dependencies
npm install

# Run automated calculation unit tests
npm test

# Type check & production build
npm run lint
npm run build

# Start full-stack server on port 3000
npm run dev
```

### ASP.NET Core 8 & SQL Server Setup (`/backend-dotnet`)

1. Execute `/backend-dotnet/Data/SqlServerSchema.sql` on your SQL Server instance (or run `dotnet ef database update`).
2. Configure `ConnectionStrings:DefaultConnection` and `Jwt:SigningKey` via environment variables or user secrets.
3. Run `dotnet run` inside `backend-dotnet/` and open `/swagger` for interactive OpenAPI documentation.
