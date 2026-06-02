import json
import os
import threading
import time
import urllib.request
import urllib.error
from http.server import HTTPServer
import server

PORT = 8001  # Use a different port to avoid conflict with running dev server
url_base = f"http://localhost:{PORT}"

def make_request(path, method="GET", body=None):
    url = f"{url_base}{path}"
    headers = {"Content-Type": "application/json"}
    data = json.dumps(body).encode("utf-8") if body else None
    
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as res:
            res_body = res.read().decode("utf-8")
            status = res.status
            return status, json.loads(res_body) if res_body else None
    except urllib.error.HTTPError as e:
        res_body = e.read().decode("utf-8")
        status = e.code
        return status, json.loads(res_body) if res_body else None
    except Exception as e:
        print(f"Request failed: {e}")
        return 500, None

def run_smoke_test():
    print("--- Starting Personal Expense Tracker Smoke Tests ---")
    
    # 1. Start test server in background thread
    server.init_db()
    
    # Backup original DB file and create temporary test DB to avoid corrupting user data
    original_db = server.DATA_FILE
    test_db = os.path.join(server.DATA_DIR, "test_expenses.json")
    
    server.DATA_FILE = test_db
    if os.path.exists(test_db):
        try:
            os.remove(test_db)
        except OSError:
            pass
            
    # Write empty array to test DB
    with server.db_lock:
        server.write_db_unlocked([])
    
    httpd = HTTPServer(("", PORT), server.ExpenseTrackerHandler)
    server_thread = threading.Thread(target=httpd.serve_forever)
    server_thread.daemon = True
    server_thread.start()
    
    time.sleep(1)  # Allow server to boot
    
    try:
        # Test Case 1: Initial GET should return empty list
        print("Test 1: GET empty expenses list...")
        status, data = make_request("/api/expenses")
        assert status == 200, f"Expected 200, got {status}"
        assert isinstance(data, list), "Expected a list"
        assert len(data) == 0, f"Expected 0 expenses, got {len(data)}"
        print("[OK] Passed")

        # Test Case 2: Validation of invalid payload (POST /api/expenses)
        print("Test 2: POST invalid expense (negative amount)...")
        status, data = make_request("/api/expenses", "POST", {
            "title": "Coffee",
            "amount": -50,
            "category": "food"
        })
        assert status == 400, f"Expected 400, got {status}"
        assert "error" in data, "Expected error message in response"
        assert "Amount must be a positive number" in data["error"], f"Unexpected error: {data['error']}"
        print("[OK] Passed")

        print("Test 2b: POST invalid expense (year 0001)...")
        status, data = make_request("/api/expenses", "POST", {
            "title": "Old Coffee",
            "amount": 100,
            "category": "food",
            "date": "0001-01-02"
        })
        assert status == 400, f"Expected 400, got {status}"
        assert "error" in data, "Expected error message in response"
        assert "Date year must be between 2000 and 2099" in data["error"], f"Unexpected error: {data['error']}"
        print("[OK] Passed")

        # Test Case 3: Create valid expense (POST /api/expenses)
        print("Test 3: POST valid expense...")
        today_date = server.get_today_local()
        status, new_expense = make_request("/api/expenses", "POST", {
            "title": "Starbucks Coffee",
            "amount": 250.00,
            "category": "Food",
            "date": today_date,
            "note": "Morning espresso run."
        })
        assert status == 201, f"Expected 201, got {status}"
        assert "id" in new_expense, "Expected generated ID"
        assert new_expense["title"] == "Starbucks Coffee"
        assert new_expense["amount"] == 250.00
        assert new_expense["category"] == "food"  # normalized to lowercase
        assert new_expense["date"] == today_date
        assert new_expense["note"] == "Morning espresso run."
        expense_id = new_expense["id"]
        print("[OK] Passed")

        # Test Case 4: Verify created expense exists in list (GET /api/expenses)
        print("Test 4: GET expenses list containing item...")
        status, list_data = make_request("/api/expenses")
        assert status == 200
        assert len(list_data) == 1
        assert list_data[0]["id"] == expense_id
        print("[OK] Passed")

        # Test Case 5: Verify monthly summary matches (GET /api/summary)
        print("Test 5: GET monthly summary...")
        status, summary = make_request("/api/summary")
        assert status == 200
        assert summary["totalSpent"] == 250.00
        assert summary["breakdown"]["food"] == 250.00
        print("[OK] Passed")

        # Test Case 6: Edit expense (PUT /api/expenses/<id>)
        print("Test 6: PUT edit expense...")
        status, updated_expense = make_request(f"/api/expenses/{expense_id}", "PUT", {
            "title": "Premium Starbucks Coffee",
            "amount": 300.00,
            "note": "Updated notes text."
        })
        assert status == 200
        assert updated_expense["title"] == "Premium Starbucks Coffee"
        assert updated_expense["amount"] == 300.00
        assert updated_expense["category"] == "food"  # remained unchanged
        assert updated_expense["note"] == "Updated notes text."
        print("[OK] Passed")

        # Test Case 7: Search and filter endpoints
        print("Test 7: Filtering and query params...")
        # Match search
        status, search_res = make_request("/api/expenses?q=Premium")
        assert len(search_res) == 1
        # Mismatch search
        status, search_res2 = make_request("/api/expenses?q=Dominos")
        assert len(search_res2) == 0
        # Mismatch category
        status, cat_res = make_request("/api/expenses?category=transport")
        assert len(cat_res) == 0
        print("[OK] Passed")

        # Test Case 8: Delete expense (DELETE /api/expenses/<id>)
        print("Test 8: DELETE expense...")
        status, delete_res = make_request(f"/api/expenses/{expense_id}", "DELETE")
        assert status == 200
        assert delete_res["success"] is True
        print("[OK] Passed")

        # Test Case 9: Confirm deleted item is gone
        print("Test 9: Verify list is empty after deletion...")
        status, final_list = make_request("/api/expenses")
        assert len(final_list) == 0
        print("[OK] Passed")

        print("\nAll integration smoke tests passed successfully!")

    except AssertionError as e:
        print(f"\n[FAIL] AssertionError: {e}")
        import traceback
        traceback.print_exc()
        raise e
    except Exception as e:
        print(f"\n[FAIL] Unexpected Error: {e}")
        raise e
    finally:
        # Shut down server
        print("Stopping test server...")
        httpd.shutdown()
        server_thread.join()
        
        # Clean up test DB file
        if os.path.exists(test_db):
            try:
                os.remove(test_db)
            except OSError:
                pass
        
        # Restore original DB path
        server.DATA_FILE = original_db

if __name__ == "__main__":
    run_smoke_test()
