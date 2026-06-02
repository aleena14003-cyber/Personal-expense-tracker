import json
import os
import re
import tempfile
import threading
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

# Constants
PORT = 8000
ALLOWED_CATEGORIES = {"food", "transport", "shopping", "bills", "entertainment", "other"}
DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
DATA_FILE = os.path.join(DATA_DIR, "expenses.json")

# Thread lock for thread-safe database operations
db_lock = threading.Lock()

def init_db():
    """Initializes the database directory and file if they do not exist."""
    with db_lock:
        if not os.path.exists(DATA_DIR):
            os.makedirs(DATA_DIR, exist_ok=True)
        if not os.path.exists(DATA_FILE):
            # Atomic write of initial empty list
            write_db_unlocked([])

def read_db_unlocked():
    """Reads the JSON database. Must be called with db_lock acquired."""
    if not os.path.exists(DATA_FILE):
        return []
    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, IOError):
        return []

def write_db_unlocked(data):
    """Writes to the JSON database atomically. Must be called with db_lock acquired."""
    temp_fd, temp_path = tempfile.mkstemp(dir=DATA_DIR, suffix=".tmp")
    try:
        with os.fdopen(temp_fd, "w", encoding="utf-8") as tmp:
            json.dump(data, tmp, indent=2)
        # os.replace is atomic on both Unix and Windows
        os.replace(temp_path, DATA_FILE)
    except Exception as e:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass
        raise e

def generate_id():
    """Generates a pseudo-random identifier for expenses."""
    import uuid
    return str(uuid.uuid4())

def get_today_local():
    """Returns today's date in local timezone YYYY-MM-DD format."""
    return datetime.now().strftime("%Y-%m-%d")

def validate_expense(data, is_update=False):
    """Validates expense payload. Returns a list of error strings or empty list."""
    errors = []

    # Title validation
    if not is_update or "title" in data:
        title = data.get("title")
        if not title or not isinstance(title, str) or not title.strip():
            errors.append("Title is required and must be a non-empty string.")
        elif len(title.strip()) > 100:
            errors.append("Title must be 100 characters or less.")

    # Amount validation
    if not is_update or "amount" in data:
        amount = data.get("amount")
        if amount is None:
            errors.append("Amount is required.")
        else:
            try:
                val = float(amount)
                if val <= 0:
                    errors.append("Amount must be a positive number.")
            except (ValueError, TypeError):
                errors.append("Amount must be a valid positive number.")

    # Category validation
    if not is_update or "category" in data:
        category = data.get("category")
        if not category or not isinstance(category, str):
            errors.append("Category is required.")
        else:
            category_normalized = category.strip().lower()
            if category_normalized not in ALLOWED_CATEGORIES:
                errors.append(f"Category must be one of: {', '.join(sorted(ALLOWED_CATEGORIES))}.")

    # Date validation
    if not is_update or "date" in data:
        date_str = data.get("date")
        if date_str:
            if not isinstance(date_str, str):
                errors.append("Date must be a string in YYYY-MM-DD format.")
            else:
                try:
                    dt = datetime.strptime(date_str.strip(), "%Y-%m-%d")
                    today = datetime.now().date()
                    min_date = datetime(2000, 1, 1).date()
                    try:
                        max_date = today.replace(year=today.year + 1)
                    except ValueError:
                        max_date = today + timedelta(days=365)
                    if dt.date() < min_date:
                        errors.append("Date must not be before January 1, 2000.")
                    elif dt.date() > max_date:
                        errors.append("Date must not be more than 1 year in the future.")
                except ValueError:
                    errors.append("Date must be in YYYY-MM-DD format.")

    # Note validation (optional)
    if "note" in data:
        note = data.get("note")
        if note is not None:
            if not isinstance(note, str):
                errors.append("Note must be a text string.")
            elif len(note.strip()) > 500:
                errors.append("Note must be 500 characters or less.")

    return errors

class ExpenseTrackerHandler(BaseHTTPRequestHandler):
    def send_json(self, data, status=200):
        """Sends a JSON response with appropriate headers."""
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode("utf-8"))

    def send_error_response(self, message, status=400):
        """Sends a consistent JSON error response."""
        self.send_json({"error": message}, status)

    def serve_static(self, file_path, content_type):
        """Serves a static file from the public folder."""
        # Sanitize path to prevent directory traversal
        clean_path = os.path.basename(file_path) if file_path != "" else "index.html"
        full_path = os.path.join(os.path.dirname(__file__), "public", clean_path)

        if not os.path.exists(full_path) or os.path.isdir(full_path):
            self.send_response(404)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"404 Not Found")
            return

        try:
            with open(full_path, "rb") as f:
                content = f.read()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.end_headers()
            self.wfile.write(content)
        except IOError:
            self.send_response(500)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"Internal Server Error")

    def do_OPTIONS(self):
        """Handles CORS preflight checks."""
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        path = url.path

        # Routing static assets
        if path == "/" or path == "/index.html":
            self.serve_static("index.html", "text/html; charset=utf-8")
            return
        elif path == "/app.css":
            self.serve_static("app.css", "text/css; charset=utf-8")
            return
        elif path == "/app.js":
            self.serve_static("app.js", "application/javascript; charset=utf-8")
            return

        # API: GET /api/expenses
        if path == "/api/expenses":
            query_params = parse_qs(url.query)
            
            # Fetch filters
            category_filter = query_params.get("category", [None])[0]
            start_date_filter = query_params.get("start_date", [None])[0]
            end_date_filter = query_params.get("end_date", [None])[0]
            search_query = query_params.get("q", [None])[0]

            with db_lock:
                expenses = read_db_unlocked()

            filtered_expenses = []
            for exp in expenses:
                # Category Filter
                if category_filter and exp.get("category", "").lower() != category_filter.strip().lower():
                    continue

                # Date Filters
                exp_date = exp.get("date", "")
                if start_date_filter and exp_date < start_date_filter.strip():
                    continue
                if end_date_filter and exp_date > end_date_filter.strip():
                    continue

                # Title Search Filter (partial, case-insensitive)
                if search_query:
                    search_str = search_query.strip().lower()
                    if search_str not in exp.get("title", "").lower():
                        continue

                filtered_expenses.append(exp)

            # Sort by date (most recent first), fallback to ID for deterministic order
            filtered_expenses.sort(key=lambda x: (x.get("date", ""), x.get("id", "")), reverse=True)
            self.send_json(filtered_expenses)
            return

        # API: GET /api/summary
        if path == "/api/summary":
            # Current month summary in system local timezone
            current_month = datetime.now().strftime("%Y-%m")
            
            with db_lock:
                expenses = read_db_unlocked()

            total_spent = 0.0
            breakdown = {cat: 0.0 for cat in ALLOWED_CATEGORIES}

            for exp in expenses:
                exp_date = exp.get("date", "")
                # Match current month YYYY-MM
                if exp_date.startswith(current_month):
                    amount = float(exp.get("amount", 0))
                    total_spent += amount
                    cat = exp.get("category", "other").lower()
                    if cat in breakdown:
                        breakdown[cat] += amount
                    else:
                        breakdown["other"] += amount

            self.send_json({
                "month": current_month,
                "totalSpent": total_spent,
                "breakdown": breakdown
            })
            return

        # Path not matched
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        url = urlparse(self.path)
        path = url.path

        if path == "/api/expenses":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            try:
                data = json.loads(body.decode("utf-8"))
            except json.JSONDecodeError:
                self.send_error_response("Invalid JSON payload.")
                return

            errors = validate_expense(data, is_update=False)
            if errors:
                self.send_error_response("; ".join(errors))
                return

            # Construct new expense object
            new_expense = {
                "id": generate_id(),
                "title": data["title"].strip(),
                "amount": float(data["amount"]),
                "category": data["category"].strip().lower(),
                "date": data.get("date", "").strip() or get_today_local(),
                "note": data.get("note", "").strip() if data.get("note") is not None else ""
            }

            with db_lock:
                expenses = read_db_unlocked()
                expenses.append(new_expense)
                write_db_unlocked(expenses)

            self.send_json(new_expense, 201)
            return

        self.send_response(404)
        self.end_headers()

    def do_PUT(self):
        url = urlparse(self.path)
        path = url.path

        match = re.match(r"^/api/expenses/([^/]+)$", path)
        if match:
            expense_id = match.group(1)
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            try:
                data = json.loads(body.decode("utf-8"))
            except json.JSONDecodeError:
                self.send_error_response("Invalid JSON payload.")
                return

            errors = validate_expense(data, is_update=True)
            if errors:
                self.send_error_response("; ".join(errors))
                return

            with db_lock:
                expenses = read_db_unlocked()
                expense_index = next((i for i, exp in enumerate(expenses) if exp["id"] == expense_id), -1)

                if expense_index == -1:
                    self.send_error_response("Expense not found.", 404)
                    return

                # Update fields
                target_expense = expenses[expense_index]
                if "title" in data:
                    target_expense["title"] = data["title"].strip()
                if "amount" in data:
                    target_expense["amount"] = float(data["amount"])
                if "category" in data:
                    target_expense["category"] = data["category"].strip().lower()
                if "date" in data:
                    target_expense["date"] = data["date"].strip() or get_today_local()
                if "note" in data:
                    target_expense["note"] = data["note"].strip() if data["note"] is not None else ""

                write_db_unlocked(expenses)
                updated_expense = target_expense

            self.send_json(updated_expense, 200)
            return

        self.send_response(404)
        self.end_headers()

    def do_DELETE(self):
        url = urlparse(self.path)
        path = url.path

        match = re.match(r"^/api/expenses/([^/]+)$", path)
        if match:
            expense_id = match.group(1)
            with db_lock:
                expenses = read_db_unlocked()
                new_expenses = [exp for exp in expenses if exp["id"] != expense_id]
                
                if len(new_expenses) == len(expenses):
                    self.send_error_response("Expense not found.", 404)
                    return

                write_db_unlocked(new_expenses)

            self.send_json({"success": True}, 200)
            return

        self.send_response(404)
        self.end_headers()


def run(server_class=HTTPServer, handler_class=ExpenseTrackerHandler):
    init_db()
    server_address = ("", PORT)
    httpd = server_class(server_address, handler_class)
    print(f"Starting expense tracker backend on port {PORT}...")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
        print("Server stopped.")

if __name__ == "__main__":
    run()
