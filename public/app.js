// Application State
let expensesState = [];
let summaryState = { totalSpent: 0, breakdown: {}, month: "" };
let activeFilters = { q: "", category: "", start_date: "", end_date: "" };
let currentTheme = "dark";
let isSubmitting = false;

// Category Config
const CATEGORY_CONFIG = {
  food: { color: "var(--color-food)", icon: "fa-utensils" },
  transport: { color: "var(--color-transport)", icon: "fa-bus-simple" },
  shopping: { color: "var(--color-shopping)", icon: "fa-bag-shopping" },
  bills: { color: "var(--color-bills)", icon: "fa-file-invoice-dollar" },
  entertainment: { color: "var(--color-entertainment)", icon: "fa-film" },
  other: { color: "var(--color-other)", icon: "fa-ellipsis" }
};

// API Endpoint URL Helper (Relative paths since server serves public folder)
const API_URL = ""; 

// Formatter Helpers
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2
});

function formatCurrency(val) {
  return currencyFormatter.format(val);
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  
  const year = parseInt(parts[0]);
  const month = parseInt(parts[1]) - 1; // 0-indexed month
  const day = parseInt(parts[2]);
  
  const dateObj = new Date(year, month, day);
  return dateObj.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function getTodayString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMaxAllowedDateString() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// DOM Elements
const themeToggle = document.getElementById("theme-toggle");
const addExpenseBtn = document.getElementById("add-expense-btn");
const expenseModal = document.getElementById("expense-modal");
const modalClose = document.getElementById("modal-close");
const modalCancelBtn = document.getElementById("modal-cancel-btn");
const expenseForm = document.getElementById("expense-form");
const modalTitle = document.getElementById("modal-title");

const filterSearch = document.getElementById("filter-search");
const filterCategory = document.getElementById("filter-category");
const filterDateFrom = document.getElementById("filter-date-from");
const filterDateTo = document.getElementById("filter-date-to");
const clearFiltersBtn = document.getElementById("clear-filters-btn");
const emptyResetBtn = document.getElementById("empty-reset-btn");

const expensesList = document.getElementById("expenses-list");
const expensesCount = document.getElementById("expenses-count");
const emptyState = document.getElementById("empty-state");

const totalSpentVal = document.getElementById("total-spent-val");
const currentMonthLbl = document.getElementById("current-month-lbl");
const categoryLegendList = document.getElementById("category-legend-list");
const donutChart = document.getElementById("donut-chart");
const chartPercent = document.getElementById("chart-percent");

// Theme management
function initTheme() {
  const savedTheme = localStorage.getItem("theme") || "dark";
  setTheme(savedTheme);
}

function setTheme(theme) {
  currentTheme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
}

themeToggle.addEventListener("click", () => {
  setTheme(currentTheme === "dark" ? "light" : "dark");
});

// Toast notification function
function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", "alert");
  
  const iconClass = type === "success" ? "fa-circle-check" : "fa-circle-xmark";
  toast.innerHTML = `
    <i class="fa-solid ${iconClass}" aria-hidden="true"></i>
    <span>${message}</span>
  `;
  
  container.appendChild(toast);
  
  // Slide out after 3.5 seconds
  setTimeout(() => {
    toast.classList.add("hiding");
    toast.addEventListener("animationend", () => {
      toast.remove();
    });
  }, 3500);
}

// Modal Trapping and Focus Control
let lastActiveElement = null;

function openModal(isEdit = false) {
  lastActiveElement = document.activeElement;
  expenseModal.classList.remove("hidden");
  expenseModal.setAttribute("aria-hidden", "false");
  
  const expenseDateInput = document.getElementById("expense-date");
  expenseDateInput.setAttribute("min", "2000-01-01");
  expenseDateInput.setAttribute("max", getMaxAllowedDateString());

  if (!isEdit) {
    modalTitle.textContent = "Add Expense";
    expenseForm.reset();
    document.getElementById("expense-id").value = "";
    expenseDateInput.value = getTodayString();
    document.getElementById("expense-note").value = "";
  } else {
    modalTitle.textContent = "Edit Expense";
  }
  
  // Set focus to the first form field
  document.getElementById("expense-title").focus();
  
  // Add keydown listener for ESC key
  document.addEventListener("keydown", handleModalKeydown);
}

function closeModal() {
  expenseModal.classList.add("hidden");
  expenseModal.setAttribute("aria-hidden", "true");
  
  // Clear any active error messages
  clearFormErrors();
  
  if (lastActiveElement) {
    lastActiveElement.focus();
  }
  document.removeEventListener("keydown", handleModalKeydown);
}

function handleModalKeydown(e) {
  if (e.key === "Escape") {
    closeModal();
  }
  
  // Focus trapping
  if (e.key === "Tab") {
    const focusableElements = expenseModal.querySelectorAll('input, select, button:not([disabled])');
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    
    if (e.shiftKey) { // Shift + Tab
      if (document.activeElement === firstElement) {
        lastElement.focus();
        e.preventDefault();
      }
    } else { // Tab
      if (document.activeElement === lastElement) {
        firstElement.focus();
        e.preventDefault();
      }
    }
  }
}

addExpenseBtn.addEventListener("click", () => openModal(false));
modalClose.addEventListener("click", closeModal);
modalCancelBtn.addEventListener("click", closeModal);
expenseModal.addEventListener("click", (e) => {
  if (e.target === expenseModal) closeModal();
});

// Clear validation messages
function clearFormErrors() {
  document.querySelectorAll(".error-msg").forEach(span => span.textContent = "");
  document.querySelectorAll(".form-group input, .form-group select").forEach(el => {
    el.removeAttribute("aria-invalid");
    el.classList.remove("invalid");
  });
}

// Client Side Form Validation
function validateForm() {
  clearFormErrors();
  let isValid = true;
  
  const title = document.getElementById("expense-title");
  const amount = document.getElementById("expense-amount");
  const category = document.getElementById("expense-category");
  const date = document.getElementById("expense-date");
  
  if (!title.value.trim()) {
    setError(title, "title-error", "Title is required.");
    isValid = false;
  } else if (title.value.trim().length > 100) {
    setError(title, "title-error", "Title must be under 100 characters.");
    isValid = false;
  }
  
  const amtVal = parseFloat(amount.value);
  if (isNaN(amtVal)) {
    setError(amount, "amount-error", "Amount is required.");
    isValid = false;
  } else if (amtVal <= 0) {
    setError(amount, "amount-error", "Amount must be a positive number.");
    isValid = false;
  }
  
  if (!category.value) {
    setError(category, "category-error", "Category is required.");
    isValid = false;
  }
  
  if (date.value) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(date.value)) {
      setError(date, "date-error", "Please provide a valid date.");
      isValid = false;
    } else {
      const selectedDate = new Date(date.value);
      const minDate = new Date("2000-01-01");
      const maxDate = new Date(getMaxAllowedDateString());
      if (selectedDate < minDate) {
        setError(date, "date-error", "Date must not be before January 1, 2000.");
        isValid = false;
      } else if (selectedDate > maxDate) {
        setError(date, "date-error", "Date must not be more than 1 year in the future.");
        isValid = false;
      }
    }
  }
  
  const note = document.getElementById("expense-note");
  if (note.value && note.value.trim().length > 500) {
    setError(note, "note-error", "Note must be under 500 characters.");
    isValid = false;
  }
  
  return isValid;
}

function setError(element, errorId, message) {
  element.setAttribute("aria-invalid", "true");
  element.classList.add("invalid");
  document.getElementById(errorId).textContent = message;
}

// REST Client Wrapper
async function apiCall(endpoint, options = {}) {
  const url = `${API_URL}${endpoint}`;
  const defaultHeaders = { "Content-Type": "application/json" };
  options.headers = { ...defaultHeaders, ...options.headers };
  
  try {
    const res = await fetch(url, options);
    const contentType = res.headers.get("content-type");
    let data = null;
    
    if (contentType && contentType.includes("application/json")) {
      data = await res.json();
    }
    
    if (!res.ok) {
      const errMsg = (data && data.error) ? data.error : `HTTP error: ${res.status}`;
      throw new Error(errMsg);
    }
    return data;
  } catch (err) {
    console.error(`API Call failed on ${endpoint}:`, err);
    throw err;
  }
}

// Fetch Expenses and Summary
async function fetchExpenses() {
  expensesList.setAttribute("aria-busy", "true");
  try {
    // Build query params based on activeFilters
    const params = new URLSearchParams();
    if (activeFilters.q) params.append("q", activeFilters.q);
    if (activeFilters.category) params.append("category", activeFilters.category);
    if (activeFilters.start_date) params.append("start_date", activeFilters.start_date);
    if (activeFilters.end_date) params.append("end_date", activeFilters.end_date);
    
    const data = await apiCall(`/api/expenses?${params.toString()}`);
    expensesState = data;
    renderExpenses();
  } catch (err) {
    showToast("Failed to fetch expenses.", "error");
  } finally {
    expensesList.setAttribute("aria-busy", "false");
  }
}

async function fetchSummary() {
  try {
    const summary = await apiCall("/api/summary");
    summaryState = summary;
    renderSummary();
  } catch (err) {
    showToast("Failed to load monthly summary.", "error");
  }
}

// Reusable Renderers: Individual Expense Item
function renderExpenseItem(expense) {
  const item = document.createElement("div");
  item.className = "expense-item";
  item.setAttribute("id", `expense-${expense.id}`);
  item.setAttribute("role", "listitem");
  
  const config = CATEGORY_CONFIG[expense.category] || CATEGORY_CONFIG.other;
  
  item.innerHTML = `
    <div class="expense-item-left">
      <div class="category-icon-wrapper cat-${expense.category}" aria-hidden="true">
        <i class="fa-solid ${config.icon}"></i>
      </div>
      <div class="expense-info">
        <span class="expense-title" title="${escapeHtml(expense.title)}">${escapeHtml(expense.title)}</span>
        ${expense.note ? `<span class="expense-note-text" title="${escapeHtml(expense.note)}">${escapeHtml(expense.note)}</span>` : ""}
        <div class="expense-meta">
          <span class="expense-category-text">${expense.category}</span>
          <span class="dot-separator" aria-hidden="true">•</span>
          <time datetime="${expense.date}">${formatDate(expense.date)}</time>
        </div>
      </div>
    </div>
    <div class="expense-item-right">
      <span class="expense-amount-txt" aria-label="Amount: ${expense.amount} Indian Rupees">${formatCurrency(expense.amount)}</span>
      <div class="expense-actions">
        <button class="btn-icon btn-action btn-action-edit" aria-label="Edit expense: ${escapeHtml(expense.title)}" title="Edit Expense">
          <i class="fa-solid fa-pen" aria-hidden="true"></i>
        </button>
        <button class="btn-icon btn-action btn-action-delete" aria-label="Delete expense: ${escapeHtml(expense.title)}" title="Delete Expense">
          <i class="fa-solid fa-trash" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  `;
  
  // Wire Action Listeners
  item.querySelector(".btn-action-edit").addEventListener("click", () => handleEditClick(expense));
  item.querySelector(".btn-action-delete").addEventListener("click", () => handleDeleteClick(expense));
  
  return item;
}

// Helper to escape HTML tags to avoid XSS injections
function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
}

// Render list of expenses
function renderExpenses() {
  expensesList.innerHTML = "";
  expensesCount.textContent = `${expensesState.length} ${expensesState.length === 1 ? 'item' : 'items'}`;
  
  if (expensesState.length === 0) {
    emptyState.classList.remove("hidden");
    expensesList.classList.add("hidden");
    return;
  }
  
  emptyState.classList.add("hidden");
  expensesList.classList.remove("hidden");
  
  expensesState.forEach(expense => {
    expensesList.appendChild(renderExpenseItem(expense));
  });
}

// Render Summary Cards & Donut Chart
function renderSummary() {
  // Update Month and Total Spent Labels
  if (summaryState.month) {
    const parts = summaryState.month.split("-");
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1);
    currentMonthLbl.textContent = d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  }
  totalSpentVal.textContent = formatCurrency(summaryState.totalSpent);

  // Clean elements
  categoryLegendList.innerHTML = "";
  // Reset SVGs
  const existingSegments = donutChart.querySelectorAll(".donut-segment");
  existingSegments.forEach(el => el.remove());

  const total = summaryState.totalSpent;
  let accumulatedPercent = 0;
  
  // Update Accessibility Text Desc
  let descText = `Monthly summary breakdown. Total spent: ${formatCurrency(total)}. `;
  
  const sortedCategories = Object.keys(CATEGORY_CONFIG).map(cat => {
    const amount = summaryState.breakdown[cat] || 0.0;
    const percent = total > 0 ? (amount / total) * 100 : 0.0;
    return { name: cat, amount, percent };
  }).sort((a, b) => b.amount - a.amount); // sort largest expense first

  sortedCategories.forEach(cat => {
    const config = CATEGORY_CONFIG[cat.name];
    descText += `${cat.name}: ${formatCurrency(cat.amount)} (${cat.percent.toFixed(1)}%). `;

    // Build progress-bar list legend item
    const legendItem = document.createElement("div");
    legendItem.className = "legend-item";
    legendItem.innerHTML = `
      <div class="legend-item-info">
        <span class="legend-label">
          <span class="dot" style="background-color: ${config.color}"></span>
          <span class="legend-name" style="text-transform: capitalize;">${cat.name}</span>
        </span>
        <span class="legend-value">${formatCurrency(cat.amount)}</span>
      </div>
      <div class="progress-bar-bg">
        <div class="progress-bar-fill" style="background-color: ${config.color}; width: ${cat.percent}%"></div>
      </div>
    `;
    categoryLegendList.appendChild(legendItem);

    // Build Donut Segments
    if (cat.percent > 0) {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("class", "donut-segment");
      circle.setAttribute("cx", "50");
      circle.setAttribute("cy", "50");
      circle.setAttribute("r", "40");
      circle.setAttribute("fill", "transparent");
      circle.setAttribute("stroke", config.color);
      circle.setAttribute("stroke-width", "10");
      
      // Compute Dash array: radius 40 -> circumference = 251.327
      const segmentCircumference = 251.327;
      const segmentStroke = (cat.percent / 100) * segmentCircumference;
      circle.setAttribute("stroke-dasharray", `${segmentStroke} ${segmentCircumference}`);
      
      // Compute offset starting from top (-90 degrees offset)
      const offset = (accumulatedPercent / 100) * segmentCircumference;
      circle.setAttribute("stroke-dashoffset", -offset);
      
      donutChart.insertBefore(circle, document.getElementById("chart-center"));
      accumulatedPercent += cat.percent;
    }
  });
  
  // Set Description
  document.getElementById("chart-accessibility-desc").setAttribute("aria-label", descText);

  // Central percent display (shows percentage of largest expense relative to total)
  if (total > 0 && sortedCategories[0]) {
    chartPercent.textContent = `${Math.round(sortedCategories[0].percent)}%`;
    chartPercent.nextElementSibling.textContent = sortedCategories[0].name;
    chartPercent.nextElementSibling.style.color = CATEGORY_CONFIG[sortedCategories[0].name].color;
  } else {
    chartPercent.textContent = "0%";
    chartPercent.nextElementSibling.textContent = "Breakdown";
    chartPercent.nextElementSibling.style.color = "var(--text-muted)";
  }
}

// Search and Filter Listeners
function updateFilter(key, val) {
  activeFilters[key] = val;
  fetchExpenses();
}

filterSearch.addEventListener("input", debounce(() => {
  updateFilter("q", filterSearch.value);
}, 250));

filterCategory.addEventListener("change", () => {
  updateFilter("category", filterCategory.value);
});

filterDateFrom.addEventListener("change", () => {
  updateFilter("start_date", filterDateFrom.value);
});

filterDateTo.addEventListener("change", () => {
  updateFilter("end_date", filterDateTo.value);
});

function clearAllFilters() {
  filterSearch.value = "";
  filterCategory.value = "";
  filterDateFrom.value = "";
  filterDateTo.value = "";
  activeFilters = { q: "", category: "", start_date: "", end_date: "" };
  fetchExpenses();
}

clearFiltersBtn.addEventListener("click", clearAllFilters);
emptyResetBtn.addEventListener("click", clearAllFilters);

// Debouncing Helper for description search
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Edit Form Open
function handleEditClick(expense) {
  openModal(true);
  document.getElementById("expense-id").value = expense.id;
  document.getElementById("expense-title").value = expense.title;
  document.getElementById("expense-amount").value = expense.amount;
  document.getElementById("expense-category").value = expense.category;
  document.getElementById("expense-date").value = expense.date;
  document.getElementById("expense-note").value = expense.note || "";
}

// Form Submission (Add & Edit) with Optimistic UI updates
expenseForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  if (isSubmitting) return;
  if (!validateForm()) return;

  // Warning for abnormal date submissions
  const selectedDate = document.getElementById("expense-date").value || getTodayString();
  const selTime = new Date(selectedDate).getTime();
  const nowTime = new Date(getTodayString()).getTime();
  const diffDays = (selTime - nowTime) / (1000 * 60 * 60 * 24);

  if (diffDays > 0) {
    const confirmFuture = confirm(`Warning: The date you entered (${selectedDate}) is in the future. Do you want to proceed?`);
    if (!confirmFuture) {
      return;
    }
  } else if (diffDays < -365) {
    const confirmPast = confirm(`Warning: The date you entered (${selectedDate}) is more than a year in the past. Do you want to proceed?`);
    if (!confirmPast) {
      return;
    }
  }
  
  isSubmitting = true;
  
  const idField = document.getElementById("expense-id").value;
  const isEdit = !!idField;
  
  const payload = {
    title: document.getElementById("expense-title").value.trim(),
    amount: parseFloat(document.getElementById("expense-amount").value),
    category: document.getElementById("expense-category").value,
    date: document.getElementById("expense-date").value || getTodayString(),
    note: document.getElementById("expense-note").value.trim()
  };
  
  closeModal();
  
  // Optimistic UI updates logic
  const originalExpenses = [...expensesState];
  const originalSummary = { ...summaryState, breakdown: { ...summaryState.breakdown } };
  
  const tempId = isEdit ? idField : `temp-${Date.now()}`;
  const mockExpense = { id: tempId, ...payload };
  
  if (isEdit) {
    // Replace optimistically in UI
    expensesState = expensesState.map(exp => exp.id === idField ? mockExpense : exp);
  } else {
    // Add optimistically in UI
    expensesState = [mockExpense, ...expensesState];
  }
  
  // Sort list optimistically
  expensesState.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  renderExpenses();
  
  // Optimistically recalculate summary locally if within current month
  adjustLocalSummary(mockExpense, isEdit ? originalExpenses.find(e => e.id === idField) : null);

  try {
    if (isEdit) {
      const updatedExpense = await apiCall(`/api/expenses/${idField}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
      // Update the state array with actual returned data from the API
      expensesState = expensesState.map(exp => exp.id === tempId ? updatedExpense : exp);
      showToast("Expense updated successfully!");
    } else {
      const createdExpense = await apiCall("/api/expenses", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      // Swap temp ID with actual returned database ID
      expensesState = expensesState.map(exp => exp.id === tempId ? createdExpense : exp);
      showToast("Expense logged successfully!");
    }
    renderExpenses();
    // Fetch fresh official summary from server to sync stats
    fetchSummary();
  } catch (err) {
    // Rollback state on error
    expensesState = originalExpenses;
    summaryState = originalSummary;
    renderExpenses();
    renderSummary();
    showToast(err.message || "Failed to save expense. Reverted changes.", "error");
  } finally {
    isSubmitting = false;
  }
});

// Delete Click Event with Optimistic UI updates
async function handleDeleteClick(expense) {
  if (!confirm(`Are you sure you want to delete "${expense.title}"?`)) {
    return;
  }
  
  const itemElement = document.getElementById(`expense-${expense.id}`);
  if (itemElement) {
    itemElement.classList.add("deleting");
  }
  
  // Optimistic rollback backups
  const originalExpenses = [...expensesState];
  const originalSummary = { ...summaryState, breakdown: { ...summaryState.breakdown } };
  
  // Optimistically update lists state
  expensesState = expensesState.filter(exp => exp.id !== expense.id);
  adjustLocalSummary(null, expense);

  // Trigger DOM deletion transition delay
  setTimeout(async () => {
    try {
      await apiCall(`/api/expenses/${expense.id}`, { method: "DELETE" });
      showToast("Expense deleted successfully.");
      
      // Check if deleted item was actually inside DOM and clean up state
      const el = document.getElementById(`expense-${expense.id}`);
      if (el) el.remove();
      renderExpenses();
      
      // Sync official summary
      fetchSummary();
    } catch (err) {
      // Revert state if api fails
      expensesState = originalExpenses;
      summaryState = originalSummary;
      
      if (itemElement) {
        itemElement.classList.remove("deleting");
      }
      renderExpenses();
      renderSummary();
      showToast(err.message || "Failed to delete expense. Reverted.", "error");
    }
  }, 300);
}

// Local recalculation helper for instant UI feedback (Optimistic Summary Update)
function adjustLocalSummary(newExp, oldExp) {
  const currentMonth = getTodayString().substring(0, 7); // YYYY-MM
  
  // Revert old values
  if (oldExp && oldExp.date.startsWith(currentMonth)) {
    summaryState.totalSpent -= oldExp.amount;
    if (summaryState.breakdown[oldExp.category]) {
      summaryState.breakdown[oldExp.category] -= oldExp.amount;
    }
  }
  
  // Apply new values
  if (newExp && newExp.date.startsWith(currentMonth)) {
    summaryState.totalSpent += newExp.amount;
    if (summaryState.breakdown[newExp.category] !== undefined) {
      summaryState.breakdown[newExp.category] += newExp.amount;
    } else {
      summaryState.breakdown[newExp.category] = newExp.amount;
    }
  }
  
  renderSummary();
}

// Initial Bootstrapping
window.addEventListener("DOMContentLoaded", () => {
  initTheme();
  fetchExpenses();
  fetchSummary();
});
