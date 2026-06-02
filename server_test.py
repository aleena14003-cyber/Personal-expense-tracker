import unittest
from datetime import datetime
import server

class TestExpenseTrackerValidation(unittest.TestCase):
    def test_validate_valid_expense(self):
        data = {
            "title": "Starbucks Coffee",
            "amount": 250.50,
            "category": "food",
            "date": "2026-06-02"
        }
        errors = server.validate_expense(data)
        self.assertEqual(errors, [])

    def test_validate_invalid_title(self):
        # Empty title
        errors = server.validate_expense({"title": "", "amount": 100, "category": "food"})
        self.assertTrue(any("Title is required" in e for e in errors))
        
        # Space title
        errors = server.validate_expense({"title": "   ", "amount": 100, "category": "food"})
        self.assertTrue(any("Title is required" in e for e in errors))
        
        # Title too long
        errors = server.validate_expense({"title": "a" * 101, "amount": 100, "category": "food"})
        self.assertTrue(any("100 characters or less" in e for e in errors))

    def test_validate_invalid_amount(self):
        # Negative amount
        errors = server.validate_expense({"title": "Coffee", "amount": -5.0, "category": "food"})
        self.assertTrue(any("Amount must be a positive number" in e for e in errors))
        
        # Zero amount
        errors = server.validate_expense({"title": "Coffee", "amount": 0, "category": "food"})
        self.assertTrue(any("Amount must be a positive number" in e for e in errors))
        
        # String amount non-numeric
        errors = server.validate_expense({"title": "Coffee", "amount": "abc", "category": "food"})
        self.assertTrue(any("Amount must be a valid positive number" in e for e in errors))

    def test_validate_invalid_category(self):
        # Unknown category
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "luxury"})
        self.assertTrue(any("Category must be one of" in e for e in errors))
        
        # Mixed case category (should fail validation directly unless normalized, but the server handles normalization of valid categories. Let's make sure validation checks allowed list)
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "FOOD"})
        self.assertEqual(errors, []) # normalized to lowercase in validate_expense

    def test_validate_invalid_date(self):
        # Wrong date format
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "date": "02/06/2026"})
        self.assertTrue(any("Date must be in YYYY-MM-DD format" in e for e in errors))
        
        # Non-existent date
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "date": "2026-02-31"})
        self.assertTrue(any("Date must be in YYYY-MM-DD format" in e for e in errors))

        # Year too small (e.g., year 0001)
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "date": "0001-01-02"})
        self.assertTrue(any("Date year must be between 2000 and 2099" in e for e in errors))

        # Year too large (e.g., year 2105)
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "date": "2105-12-31"})
        self.assertTrue(any("Date year must be between 2000 and 2099" in e for e in errors))

    def test_validate_partial_update(self):
        # Valid partial update
        errors = server.validate_expense({"title": "Updated Coffee"}, is_update=True)
        self.assertEqual(errors, [])

        # Invalid partial update field
        errors = server.validate_expense({"amount": -10.0}, is_update=True)
        self.assertTrue(any("Amount must be a positive number" in e for e in errors))

    def test_validate_invalid_note(self):
        # Note not a string
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "note": 123})
        self.assertTrue(any("Note must be a text string" in e for e in errors))

        # Note too long (> 500 chars)
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "note": "a" * 501})
        self.assertTrue(any("Note must be 500 characters or less" in e for e in errors))

    def test_validate_valid_note(self):
        errors = server.validate_expense({"title": "Coffee", "amount": 100.0, "category": "food", "note": "Valid note text"})
        self.assertEqual(errors, [])

class TestExpenseTrackerUtility(unittest.TestCase):
    def test_today_local_format(self):
        today = server.get_today_local()
        # Verify it matches YYYY-MM-DD format
        try:
            datetime.strptime(today, "%Y-%m-%d")
        except ValueError:
            self.fail("get_today_local() did not return a valid YYYY-MM-DD string")

if __name__ == "__main__":
    unittest.main()
