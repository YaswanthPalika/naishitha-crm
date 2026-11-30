# Naishitha Gold — Branch CRM

React + Vite (JavaScript) front end for running gold-buying branches: walk-ins, estimates, bills, leads, enquiries, renewals, recovery, cash register, attendance and inter-branch mail, with a head-office view across all branches.

It currently runs on **dummy data stored in the browser** (localStorage), so it works with no backend. Everything is built so a real API can be plugged in later.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

## Demo accounts

| Username     | Password   | Role           | Sees            |
|--------------|------------|----------------|-----------------|
| `naishitha`  | `admin123` | Super admin    | All branches, every bill |
| `admin`      | `admin123` | Admin (GST bills) | All branches, GST bills only |
| `pendurthi`  | `demo123`  | Branch manager | Pendurthi       |
| `gajuwaka`   | `demo123`  | Branch manager | Gajuwaka        |
| `srikakulam` | `demo123`  | Branch manager | Srikakulam      |
| `suresh`     | `demo123`  | Branch staff   | Pendurthi       |

Reset the data any time from **Rates & settings → Reset demo data** (admin).

## Roles

- **Super admin** — switches between branches or "All branches" in the header; manages branches, users and daily gold rates; approves renewals; writes off recovery cases; can cancel past bills.
- **Branch manager** — everything in their own branch: converts estimates to bills, manages the cash register, closes renewals, manages recovery, sees team attendance.
- **Branch staff** — walk-ins, customers, estimates, leads, enquiries, attendance, mailbox.

All role checks live in `src/auth/permissions.js`.

## Business rules built in

- A customer is looked up by mobile across **all** branches before registering (no duplicates).
- ID is mandatory when the customer brings gold; PAN is mandatory for bills above ₹2,00,000 (can be entered in the bill dialog).
- Estimates use the day's rate set by head office and are valid only on the day of issue.
- Cash payouts need today's register to be open and enough cash in it. Payouts, renewal funding, repayments, recoveries and cancellations post to the register automatically.
- Bill numbers: `FY/BRANCHCODE/0001` (e.g. `2026-27/NSG01/0031`); estimates `EST/CODE/0001`; renewals `RN/CODE/0001`.
- Walk-ins without gold create an enquiry **and** a warm lead.

## Project layout

```
src/
  config.js            brand name, dropdown options, status labels, thresholds
  theme.js             Mantine theme (colours, fonts, component defaults)
  auth/                login session, branch scope, permissions
  data/
    db.js              localStorage store (replace when the backend is ready)
    seed.js            dummy data generator
    api.js             read/write helpers  ← swap for fetch() calls
    services.js        all business operations and validation
    selectors.js       derived numbers (register balance, rates, scoping)
    hooks.js           useData() / useAction() (TanStack Query)
  components/          layout, tables, pickers, shared UI
  pages/               one file per screen; admin/ for admin-only screens
  lib/                 formatting, validators, estimate maths
```

## Connecting the real backend

1. Compare the backend schema with the shapes created in `src/data/seed.js` (one array per table: branches, users, customers, estimates, transactions, visits, leads, enquiries, renewals, recoveries, registers, cash, attendance, messages, rates) and adjust field names.
2. Replace `list()` in `src/data/api.js` with `fetch` calls to the API.
3. Replace each function in `src/data/services.js` with a call to the matching endpoint. Keep the validation on the server too.
4. Replace the mock login in `services.login` with real authentication (the demo stores passwords in plain text — never do this with a real backend).
5. **Confirm the payout formula** in `src/lib/calc.js` (`net × rate × purity% × (1 − margin%)`) against the existing system.

## Libraries

Mantine 9 (UI, forms, dates, charts, notifications, modals, spotlight search), Tabler icons, React Router 7, TanStack Query 5, dayjs, Recharts.
