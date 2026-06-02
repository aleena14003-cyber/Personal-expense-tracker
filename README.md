# SpendWise - Personal Expense Tracker

SpendWise is a personal expense tracker web application built to run completely locally, requiring **zero package installations or external internet access**. It is highly optimized, lightweight, accessible, and fast.

---

## 🛠️ Stack Choice & Architecture Trade-offs

### 1. Backend: Python 3 Standard Library (`server.py`)
Since Node.js was not installed on the system, and to guarantee that the app runs on your laptop out-of-the-box, the backend was built entirely using Python's standard `http.server` library (utilizing Python 3.14).
* **Trade-off (Python `http.server` vs Express/Node.js)**:
  * *Pros*: Avoids dependency hell. Zero internet connection required (`npm install` is bypassed). Extremely light execution memory print. Highly portable across any device running Python 3.
  * *Cons*: Requires custom request parsing (URLs, bodies, routes) which is normally handled automatically by Express middlewares. Scale-wise, the standard library server is single-threaded by default (though handleable via basic socket servers). It is perfect for local developer testing but not suited for high-concurrency production deployments.

### 2. Database: Local JSON Database (`data/expenses.json`)
The application saves its entries locally in a JSON file format.
* **Trade-off (JSON File Database vs SQLite/PostgreSQL)**:
  * *Pros*: Zero configuration. No DB drivers (e.g. SQLite binary compile failures) or database engines to run. Highly human-readable and instantly backup-able by copying a single text file.
  * *Cons*: Flat-file JSON databases do not support indexed query lookups or scale past tens of thousands of items without performance hits (memory limits). There's also a risk of write collisions.
  * *Mitigations*: To protect data integrity, SpendWise wraps write procedures in **atomic operations** (using `os.replace` via a temporary file write first) and uses **thread-safety locks (`threading.Lock()`)** to serialize concurrent write access.

### 3. Frontend: Single-Page Application (SPA) with Vanilla HTML5, CSS3, & JS
* **Trade-off (Vanilla JS vs React/Vue/Svelte)**:
  * *Pros*: No build pipelines (`npm run build`, Webpack, Vite, Babel) required. Can be rendered instantly by double-clicking the static file.
  * *Cons*: Dom manipulations are manual. State syncing must be managed directly in code.
  * *Mitigations*: The JS layer implements modular rendering functions (`renderExpenseItem`, `renderSummary`) and manages local memory state (`expensesState`, `summaryState`) representing a virtual DOM-like approach.

---

## 🚀 How to Run the Application

Follow these exact steps to run the application:

### Step 1: Open Terminal in the Project Directory
Navigate to the directory containing `server.py`.
```powershell
cd C:\Users\HP\.gemini\antigravity\scratch\expense-tracker
```

### Step 2: Start the Web Server
Execute the server using your local Python installation:
```powershell
python server.py
```
*Expected console output:*
`Starting expense tracker backend on port 8000...`

### Step 3: Open the Web Application
Open your web browser and navigate to:
👉 **[http://localhost:8000](http://localhost:8000)**

---

## 🧪 Testing Suite

We provide a complete automated testing suite covering unit and integration testing.

### 1. Unit Tests (Validations & Local Timestamps)
Verify input validators, empty conditions, and bounds:
```powershell
python server_test.py
```

### 2. Integration Smoke Tests
Launches a test server, runs a mock database, executes the complete CRUD pipeline, filters, validates returns, and cleans up:
```powershell
python smoke_test.py
```

---

## 📡 API Documentation & Example Curl Calls

The backend operates on a JSON REST interface listening on port `8000`:

### 1. Log a New Expense (POST)
```bash
curl -X POST http://localhost:8000/api/expenses \
  -H "Content-Type: application/json" \
  -d '{"title": "Biryani Lunch", "amount": 350.00, "category": "food", "date": "2026-06-02"}'
```

### 2. Get All Expenses with Filters (GET)
* **Categories**: `food`, `transport`, `shopping`, `bills`, `entertainment`, `other` (case-insensitive)
* **Date Range**: `start_date` / `end_date` (YYYY-MM-DD)
* **Search Query**: `q` (partial description text match, case-insensitive)
```bash
curl -X GET "http://localhost:8000/api/expenses?category=food&q=Biryani"
```

### 3. Edit an Expense (PUT)
```bash
curl -X PUT http://localhost:8000/api/expenses/<expense-uuid> \
  -H "Content-Type: application/json" \
  -d '{"title": "Biryani Special Combo", "amount": 380.00}'
```

### 4. Delete an Expense (DELETE)
```bash
curl -X DELETE http://localhost:8000/api/expenses/<expense-uuid>
```

### 5. Fetch Current Month Summary (GET)
Returns the total spent and category-wise breakdown computed relative to system local timezone:
```bash
curl -X GET http://localhost:8000/api/summary
```

---

## ✨ Features Implemented vs. Skipped

### Done (Completed Features)
* **CRUD Operations**: Complete backend endpoints and frontend modals to add, view, update, and remove expenses.
* **Monthly Summary**: Auto-calculated card showing current calendar month expenditure and dynamic breakdown by category.
* **SVG Interactive Donut Chart**: Dynamic CSS segments and legend progress bars displaying relative category percentages.
* **Complex Filtering**: Real-time filters parsing categories, date ranges, and partial title search (fully debounced for seamless UI performance).
* **Accessibility (a11y)**: Built-in ARIA roles, labels (`aria-label`, `aria-live`, `aria-busy`), focus management, keyboard navigation (Escape to close modals, tab-index traps).
* **Date Validation**: Enforces backend and frontend rules so expense dates must be between January 1, 2000 and one year from today, with clear error messages for out-of-range values.
* **Optimistic UI Updates**: State transitions (adds/deletes) reflect instantly in the DOM. In case of network errors or server validation failures, the UI rolls back state and triggers error toasts.
* **Dark / Light Themes**: High-contrast, clean color palettes preserving AA contrast ratios.

### Skipped & Trade-offs (With Rationale)
1. **User Authentication & Multi-user Support**:
   * *Why*: Out of scope for a personal local tracker. Adding auth would require session stores, database encryption, cookies, and CORS setup, increasing run complexity.
2. **Multi-Currency Support**:
   * *Why*: Explicitly locked to Indian Rupees (INR, ₹) in user requirements. Introducing exchange rate sync introduces external API network dependencies, breaking the offline nature of the app.
3. **Database Indexes**:
   * *Why*: Since the DB is stored in a JSON file list, we cannot apply B-Tree indexes. If the dataset exceeds 50,000 logs, querying will experience linear slowdowns ($O(N)$). SQLite would be the direct replacement for scaling.

---

## ⚠️ Known Rough Edges

* **Concurrent Database Writes**: Although locked and synchronized within the Python process via threading, if two separate *instances* of the Python script are running concurrently on the same machine, they will write to the same `expenses.json` file.
* **No Cache Re-synchronization on Multi-Tab**: Since state is kept in-memory on the client side, if the user opens two browser tabs, additions in Tab 1 will not instantly appear in Tab 2 until it is reloaded or filters are triggered.
