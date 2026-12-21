import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useTheme } from '../context/useTheme';
import { getFoodLogs, saveFoodLog, deleteFoodLog, getCustomFoods, createCustomFood, updateCustomFood, deleteCustomFood, getUserGoal, getUserClient } from '../services/firestoreService';
import { FOOD_DATABASE, FOOD_CATEGORIES } from '../utils/foodDatabase';
import { formatNumber } from '../utils/formatters';
import { resolveUserTargets } from '../utils/resolveUserTargets';
import { calculateMealSplit } from '../utils/mealSplit';
import ConfirmModal from '../components/Common/ConfirmModal';
import HelpTip from '../components/Common/HelpTip';
import toast from 'react-hot-toast';
import { createPortal } from 'react-dom';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineSearch, HiOutlineX, HiOutlinePencil, HiOutlineCheck } from 'react-icons/hi';
import { UtensilsCrossed } from 'lucide-react';
import { motion as Motion, useReducedMotion } from 'motion/react';

const MEASUREMENT_TYPES = [
  { value: 'grams', label: 'Grams (g)' },
  { value: 'serving', label: 'Serving' },
  { value: 'piece', label: 'Piece' },
];

const MEAL_SLOTS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snacks' },
];

const MEAL_IDS = MEAL_SLOTS.map((slot) => slot.id);

const ITEMS_PER_PAGE = 12;

const NUTRITION_SYNC_SIGNAL_KEY = 'nutrition_sync_signal';

const normalizeMealType = (value) => {
  const raw = String(value || '').trim().toLowerCase();
  return MEAL_IDS.includes(raw) ? raw : null;
};

const getDefaultMealSlot = () => {
  const hour = new Date().getHours();
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
};

const broadcastFoodLogSync = () => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      NUTRITION_SYNC_SIGNAL_KEY,
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );
  } catch {
    // ignore storage errors
  }
};

const FOOD_CATEGORY_OPTIONS = [...FOOD_CATEGORIES.filter((category) => category !== 'All'), 'Other'];

const FILTER_CATEGORIES = [
  'All',
  ...Array.from(new Map(FOOD_CATEGORY_OPTIONS.map((option) => [option.toLowerCase(), option])).values()),
];

const resolveCategoryLabel = (category) => {
  const rawCategory = (category || '').trim();
  if (!rawCategory || rawCategory.toLowerCase() === 'all') return 'Other';

  const matched = FOOD_CATEGORY_OPTIONS.find(
    (option) => option.toLowerCase() === rawCategory.toLowerCase()
  );

  return matched || 'Other';
};

const FOOD_LIMITS = {
  search: 80,
  name: { min: 1, max: 80 },
  servingUnit: { min: 1, max: 20 },
  amount: { min: 0.1, max: 5000 },
  servingSize: { min: 0.1, max: 5000 },
  calories: { min: 0, max: 10000 },
  macro: { min: 0, max: 1000 },
};

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const sanitizeDecimal = (value, maxLen = 8) => {
  const cleaned = value.slice(0, maxLen);
  if (cleaned === '') return cleaned;
  if (/^\d{0,5}(\.\d{0,2})?$/.test(cleaned)) return cleaned;
  return cleaned.replace(/[^\d.]/g, '').slice(0, maxLen);
};

const toSafeNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const getDefaultAmountForFood = (food) =>
  food.measurementType === 'grams'
    ? String(toSafeNum(food.servingSize) > 0 ? toSafeNum(food.servingSize) : 100)
    : '1';

const validateAmountInput = (rawAmount) => {
  const amountNum = Number(rawAmount);
  if (!rawAmount || rawAmount === '.' || !Number.isFinite(amountNum) || amountNum <= 0) {
    return 'Enter a valid amount';
  }
  if (amountNum < FOOD_LIMITS.amount.min || amountNum > FOOD_LIMITS.amount.max) {
    return `Amount must be between ${FOOD_LIMITS.amount.min} and ${FOOD_LIMITS.amount.max}`;
  }
  return '';
};

const computeLogEntry = (food, amountNum) => {
  const inputVal = toSafeNum(amountNum);
  let multiplier;
  let servingLabel;
  let portionVal;

  if (food.measurementType === 'grams') {
    const baseSize = toSafeNum(food.servingSize) > 0 ? toSafeNum(food.servingSize) : 100;
    multiplier = inputVal / baseSize;
    servingLabel = `${inputVal}g`;
    portionVal = 1;
  } else {
    multiplier = inputVal;
    portionVal = multiplier;
    servingLabel = food.measurementType === 'piece'
      ? multiplier === 1 ? '1 piece' : `${multiplier} pieces`
      : multiplier === 1 ? '1 serving' : `${multiplier} servings`;
  }

  return {
    foodId: food.id,
    foodName: food.name,
    portion: portionVal,
    serving: servingLabel,
    calories: toSafeNum(food.calories) * multiplier,
    protein: toSafeNum(food.protein) * multiplier,
    carbs: toSafeNum(food.carbs) * multiplier,
    fats: toSafeNum(food.fats) * multiplier,
  };
};

const getMeasurementLabel = (food) => {
  if (food.measurementType === 'grams') return 'g';
  if (food.measurementType === 'piece') return 'piece(s)';
  return 'serving(s)';
};

const normalizeServingDisplay = (serving) => {
  const s = String(serving || '');
  if (s.endsWith('1 servings')) return `${s.slice(0, -10)}1 serving`;
  if (s.endsWith('1 pieces')) return `${s.slice(0, -8)}1 piece`;
  return s;
};

const localTodayYMD = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const friendlyLocalDateYMD = (ymd) => {
  const parts = String(ymd || '').split('-').map((part) => Number(part));
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return String(ymd || '');
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  if (date.getFullYear() !== parts[0] || date.getMonth() !== parts[1] - 1 || date.getDate() !== parts[2]) {
    return String(ymd || '');
  }
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function FoodLogPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const [logs, setLogs] = useState([]);
  const [customFoods, setCustomFoods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [selectedItems, setSelectedItems] = useState({});
  const [activeMealSlot, setActiveMealSlot] = useState(getDefaultMealSlot);
  const [currentPage, setCurrentPage] = useState(1);
  const [resolvedTargets, setResolvedTargets] = useState(() => resolveUserTargets(null, null));
  const [saving, setSaving] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, foodName: '' });
  const [deleteFoodModal, setDeleteFoodModal] = useState({ open: false, foodId: null, foodName: '' });
  const [deleting, setDeleting] = useState(false);
  const [editingFood, setEditingFood] = useState(null);
  const [createForm, setCreateForm] = useState({
    name: '',
    category: 'Other',
    measurementType: 'grams',
    servingSize: '100',
    servingUnit: 'g',
    calories: '',
    protein: '',
    carbs: '',
    fats: '',
  });
  const [createErrors, setCreateErrors] = useState({
    name: '', category: '', measurementType: '', servingSize: '', servingUnit: '',
    calories: '', protein: '', carbs: '', fats: '',
  });
  const nameRef = useRef(null);
  const servingSizeRef = useRef(null);
  const servingUnitRef = useRef(null);
  const caloriesRef = useRef(null);
  const addFoodRef = useRef(null);
  const mountedRef = useRef(true);

  const currentUserId = activeUserId || user?.uid;
  const isDark = theme === 'dark';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchLogs = useCallback(async () => {
    if (!mountedRef.current) return;
    try {
      const [logsResult, customFoodsResult, goalResult, clientResult] = await Promise.allSettled([
        getFoodLogs(currentUserId, localTodayYMD()),
        getCustomFoods(user?.uid || currentUserId),
        getUserGoal(currentUserId),
        getUserClient(currentUserId),
      ]);
      if (!mountedRef.current) return;

      const logsData = logsResult.status === 'fulfilled' && Array.isArray(logsResult.value) ? logsResult.value : [];
      const customFoodsData =
        customFoodsResult.status === 'fulfilled' && Array.isArray(customFoodsResult.value)
          ? customFoodsResult.value
          : [];
      const goalData = goalResult.status === 'fulfilled' ? goalResult.value : null;
      const clientData = clientResult.status === 'fulfilled' ? clientResult.value : null;

      setLogs(logsData);
      setCustomFoods(customFoodsData);
      setResolvedTargets(resolveUserTargets(goalData, clientData));

      const customById = new Map(
        customFoodsData.map((food) => [
          food.id,
          { ...food, category: resolveCategoryLabel(food.category), isCustom: true },
        ])
      );
      const builtinById = new Map(FOOD_DATABASE.map((food) => [food.id, food]));

      setSelectedItems((prev) => {
        const next = {};
        Object.entries(prev).forEach(([id, item]) => {
          if (item.food?.isCustom) {
            const updatedFood = customById.get(id);
            if (!updatedFood) return;
            next[id] = { ...item, food: updatedFood };
            return;
          }
          next[id] = { ...item, food: builtinById.get(id) || item.food };
        });
        return next;
      });

      if ([logsResult, customFoodsResult].some((result) => result.status === 'rejected')) {
        console.error('Failed to load some food log data');
      }
    } catch {
      console.error('Failed to load food logs');
      if (mountedRef.current) toast.error('Failed to load data');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [currentUserId, user?.uid]);

  useEffect(() => {
    if (currentUserId) {
      setLoading(true);
      fetchLogs();
    }
  }, [currentUserId, fetchLogs]);

  const allFoods = [
    ...FOOD_DATABASE,
    ...customFoods.map((f) => ({
      ...f,
      category: resolveCategoryLabel(f.category),
      isCustom: true,
    })),
  ];

  const filteredFoods = allFoods.filter((food) => {
    const matchesSearch = food.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || food.category === selectedCategory;
    const matchesSource = sourceFilter === 'all' ? true : food.isCustom === true;
    return matchesSearch && matchesCategory && matchesSource;
  });

  const totalPages = Math.max(1, Math.ceil(filteredFoods.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedFoods = filteredFoods.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );
  const pageStart = filteredFoods.length === 0 ? 0 : (safePage - 1) * ITEMS_PER_PAGE + 1;
  const pageEnd = Math.min(safePage * ITEMS_PER_PAGE, filteredFoods.length);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, sourceFilter]);

  const scrollToAddFood = () => {
    addFoodRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectMealSlot = (slotId) => {
    setActiveMealSlot(normalizeMealType(slotId) || getDefaultMealSlot());
    scrollToAddFood();
  };

  const handleToggleSelect = (food) => {
    setSelectedItems((prev) => {
      if (prev[food.id]) {
        const next = { ...prev };
        delete next[food.id];
        return next;
      }
      return {
        ...prev,
        [food.id]: {
          food,
          amount: getDefaultAmountForFood(food),
          mealType: normalizeMealType(activeMealSlot) || getDefaultMealSlot(),
          error: '',
        },
      };
    });
  };

  const handleBatchMealChange = (slotId) => {
    const normalized = normalizeMealType(slotId) || 'snack';
    setActiveMealSlot(normalized);
    setSelectedItems((prev) => {
      const next = {};
      Object.entries(prev).forEach(([id, item]) => {
        next[id] = { ...item, mealType: normalized };
      });
      return next;
    });
  };

  const handleItemMealChange = (id, slotId) => {
    const normalized = normalizeMealType(slotId) || 'snack';
    setSelectedItems((prev) => {
      if (!prev[id]) return prev;
      return { ...prev, [id]: { ...prev[id], mealType: normalized } };
    });
  };

  const selectedEntries = useMemo(() => Object.values(selectedItems), [selectedItems]);
  const selectedCount = selectedEntries.length;

  const batchPreview = useMemo(
    () =>
      selectedEntries.reduce(
        (acc, item) => {
          const amountNum = Number(item.amount);
          if (!item.amount || item.amount === '.' || !Number.isFinite(amountNum) || amountNum <= 0) {
            return acc;
          }
          const computed = computeLogEntry(item.food, amountNum);
          return {
            calories: acc.calories + computed.calories,
            protein: acc.protein + computed.protein,
            carbs: acc.carbs + computed.carbs,
            fats: acc.fats + computed.fats,
          };
        },
        { calories: 0, protein: 0, carbs: 0, fats: 0 }
      ),
    [selectedEntries]
  );

  const handleClearSelection = () => {
    if (saving) return;
    setSelectedItems({});
  };

  const handleUpdateSelectionAmount = (id, rawValue) => {
    const cleaned = sanitizeDecimal(rawValue, 8);
    setSelectedItems((prev) => {
      if (!prev[id]) return prev;
      return {
        ...prev,
        [id]: { ...prev[id], amount: cleaned, error: validateAmountInput(cleaned) },
      };
    });
  };

  const handleRemoveSelection = (id) => {
    if (saving) return;
    setSelectedItems((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleOpenBatchModal = () => {
    if (!selectedCount) return;
    setShowBatchModal(true);
  };

  const handleCloseBatchModal = () => {
    if (saving) return;
    setShowBatchModal(false);
  };

  const batchHasInvalid = selectedEntries.some(
    (item) => !item.amount || Boolean(validateAmountInput(item.amount))
  );

  const handleCreateClick = () => {
    setEditingFood(null);
    setCreateForm({
      name: '',
      category: 'Other',
      measurementType: 'grams',
      servingSize: '100',
      servingUnit: 'g',
      calories: '',
      protein: '',
      carbs: '',
      fats: '',
    });
    setCreateErrors({
      name: '', category: '', measurementType: '', servingSize: '', servingUnit: '',
      calories: '', protein: '', carbs: '', fats: '',
    });
    setShowCreateModal(true);
  };

  const handleEditFood = (food) => {
    setEditingFood(food);
    setCreateForm({
      name: food.name,
      category: resolveCategoryLabel(food.category),
      measurementType: food.measurementType || 'grams',
      servingSize: toSafeNum(food.servingSize).toString() || '100',
      servingUnit: food.servingUnit || 'g',
      calories: toSafeNum(food.calories).toString(),
      protein: toSafeNum(food.protein).toString(),
      carbs: toSafeNum(food.carbs).toString(),
      fats: toSafeNum(food.fats).toString(),
    });
    setCreateErrors({
      name: '', category: '', measurementType: '', servingSize: '', servingUnit: '',
      calories: '', protein: '', carbs: '', fats: '',
    });
    setShowCreateModal(true);
  };

  const handleCloseCreateModal = () => {
    setShowCreateModal(false);
    setEditingFood(null);
  };

  const handleCreateFormChange = (key, value) => {
    setCreateForm(prev => {
      const updated = { ...prev, [key]: value };
      if (key === 'measurementType') {
        if (value === 'piece') {
          updated.servingSize = '1';
        } else if (value === 'grams') {
          updated.servingSize = '100';
        } else if (value === 'serving') {
          updated.servingSize = '100';
        }
      }
      return updated;
    });
    setCreateErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const handleCreateFood = async (e) => {
    e.preventDefault();
    if (saving) return;

    const errors = {
      name: '', category: '', measurementType: '', servingSize: '', servingUnit: '',
      calories: '', protein: '', carbs: '', fats: '',
    };
    const nameCleaned = createForm.name.replace(/\s+/g, ' ').trim();
    if (!nameCleaned || nameCleaned.length < FOOD_LIMITS.name.min || nameCleaned.length > FOOD_LIMITS.name.max) {
      errors.name = 'Food name must be 1-80 characters';
    } else if (!/[\p{L}\p{N}]/u.test(nameCleaned)) {
      errors.name = 'Food name must contain at least one letter or digit';
    }
    const servingUnitCleaned = createForm.servingUnit.replace(/\s+/g, ' ').trim();
    if (createForm.measurementType === 'serving') {
      const ss = Number(createForm.servingSize);
      if (!createForm.servingSize || !Number.isFinite(ss) || ss < FOOD_LIMITS.servingSize.min || ss > FOOD_LIMITS.servingSize.max) {
        errors.servingSize = 'Serving size must be between 0.1 and 5000';
      }
      if (!servingUnitCleaned || servingUnitCleaned.length < FOOD_LIMITS.servingUnit.min || servingUnitCleaned.length > FOOD_LIMITS.servingUnit.max) {
        errors.servingUnit = 'Serving unit must be 1-20 characters';
      }
    }
    const numericFields = [
      { key: 'calories', min: FOOD_LIMITS.calories.min, max: FOOD_LIMITS.calories.max, label: 'Calories' },
      { key: 'protein', min: FOOD_LIMITS.macro.min, max: FOOD_LIMITS.macro.max, label: 'Protein' },
      { key: 'carbs', min: FOOD_LIMITS.macro.min, max: FOOD_LIMITS.macro.max, label: 'Carbs' },
      { key: 'fats', min: FOOD_LIMITS.macro.min, max: FOOD_LIMITS.macro.max, label: 'Fats' },
    ];
    numericFields.forEach((field) => {
      const raw = createForm[field.key];
      if (raw === '' || raw === null || raw === undefined) {
        errors[field.key] = `${field.label} is required`;
        return;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < field.min || num > field.max) {
        errors[field.key] = `${field.label} must be between ${field.min} and ${field.max}`;
      }
    });

    if (Object.values(errors).some((e) => e)) {
      setCreateErrors(errors);
      if (errors.name) nameRef.current?.focus();
      else if (errors.servingSize) servingSizeRef.current?.focus();
      else if (errors.servingUnit) servingUnitRef.current?.focus();
      else if (errors.calories) caloriesRef.current?.focus();
      return;
    }
    setCreateErrors({
      name: '', category: '', measurementType: '', servingSize: '', servingUnit: '',
      calories: '', protein: '', carbs: '', fats: '',
    });

    setSaving(true);
    try {
      const servingSize = Number(createForm.servingSize) || 1;
      const servingLabel = createForm.measurementType === 'grams'
        ? `${servingSize}g`
        : createForm.measurementType === 'piece'
        ? servingSize === 1 ? '1 piece' : `${servingSize} pieces`
        : `1 serving (${servingSize}${servingUnitCleaned})`;

      const foodData = {
        name: nameCleaned,
        category: resolveCategoryLabel(createForm.category),
        measurementType: createForm.measurementType,
        servingSize,
        servingUnit: servingUnitCleaned,
        serving: servingLabel,
        calories: Number(createForm.calories),
        protein: Number(createForm.protein),
        carbs: Number(createForm.carbs),
        fats: Number(createForm.fats),
      };

      if (editingFood) {
        await updateCustomFood(editingFood.id, foodData);
        toast.success('Food updated!');
      } else {
        await createCustomFood(user?.uid || currentUserId, foodData);
        toast.success('Custom food created!');
      }

      handleCloseCreateModal();
      await fetchLogs();
    } catch {
      toast.error(editingFood ? 'Failed to update food' : 'Failed to create food');
      console.error('Failed to save custom food');
    } finally {
      setSaving(false);
    }
  };

  const handleBatchSaveFoods = async () => {
    if (saving) return;
    const entries = Object.values(selectedItems);
    if (!entries.length) return;

    const invalid = entries.find((item) => validateAmountInput(item.amount));
    if (invalid) {
      setSelectedItems((prev) => {
        const next = { ...prev };
        entries.forEach((item) => {
          const error = validateAmountInput(item.amount);
          if (next[item.food.id]) next[item.food.id] = { ...next[item.food.id], error };
        });
        return next;
      });
      return;
    }

    setSaving(true);
    try {
      const results = await Promise.allSettled(
        entries.map((item) =>
          saveFoodLog({
            userId: currentUserId,
            date: localTodayYMD(),
            ...computeLogEntry(item.food, Number(item.amount)),
            mealType: normalizeMealType(item.mealType || activeMealSlot),
          })
        )
      );

      const succeededIds = [];
      const failedIds = [];
      results.forEach((result, index) => {
        const foodId = entries[index].food.id;
        if (result.status === 'fulfilled') succeededIds.push(foodId);
        else failedIds.push(foodId);
      });

      setSelectedItems((prev) => {
        const next = { ...prev };
        succeededIds.forEach((id) => delete next[id]);
        failedIds.forEach((id) => {
          if (next[id]) next[id] = { ...next[id], error: 'Failed to log this item. Please retry.' };
        });
        return next;
      });

      if (failedIds.length === 0) {
        setShowBatchModal(false);
        toast.success(`${succeededIds.length} ${succeededIds.length === 1 ? 'food' : 'foods'} logged!`);
      } else {
        toast.error(
          `Logged ${succeededIds.length} of ${entries.length}. Fix or retry the remaining items.`
        );
      }
      broadcastFoodLogSync();
      await fetchLogs();
    } catch {
      toast.error('Failed to log foods');
      console.error('Failed to log foods');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (log) => {
    setDeleteModal({ open: true, logId: log.id, foodName: log.foodName });
  };

  const handleDeleteConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteFoodLog(deleteModal.logId);
      toast.success('Food log deleted!');
      setDeleteModal({ open: false, logId: null, foodName: '' });
      broadcastFoodLogSync();
      await fetchLogs();
    } catch {
      toast.error('Failed to delete');
      console.error('Failed to delete food log');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModal({ open: false, logId: null, foodName: '' });
  };

  const handleDeleteFoodClick = (food) => {
    setDeleteFoodModal({ open: true, foodId: food.id, foodName: food.name });
  };

  const handleDeleteFoodConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteCustomFood(deleteFoodModal.foodId);
      toast.success('Food deleted!');
      setDeleteFoodModal({ open: false, foodId: null, foodName: '' });
      await fetchLogs();
    } catch {
      toast.error('Failed to delete food');
      console.error('Failed to delete custom food');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteFoodCancel = () => {
    setDeleteFoodModal({ open: false, foodId: null, foodName: '' });
  };

  const totals = logs.reduce(
    (acc, log) => ({
      calories: acc.calories + toSafeNum(log.calories),
      protein: acc.protein + toSafeNum(log.protein),
      carbs: acc.carbs + toSafeNum(log.carbs),
      fats: acc.fats + toSafeNum(log.fats),
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );

  const macroColors = isDark
    ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
    : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };

  const macroCalTotal = totals.protein * 4 + totals.carbs * 4 + totals.fats * 9;
  const hasTarget = resolvedTargets.targetCalories > 0;
  const targetCalories = resolvedTargets.targetCalories;
  const targetMacros = resolvedTargets.targetMacros;
  const caloriesRemaining = targetCalories - totals.calories;
  const isOverTarget = caloriesRemaining < 0;
  const batchNewCalories = totals.calories + batchPreview.calories;
  const batchRemaining = targetCalories - batchNewCalories;

  const mealSplit = useMemo(() => {
    if (!hasTarget) return null;
    const result = calculateMealSplit({
      targetMacros,
      goalType: resolvedTargets.goalType,
    });
    return result?.meals?.length ? result : null;
  }, [hasTarget, targetMacros, resolvedTargets.goalType]);

  const mealTargets = useMemo(() => {
    if (!mealSplit) return {};
    const targets = {};
    mealSplit.meals.forEach((meal) => {
      if (meal.role === 'snack' || meal.role === 'peri' || meal.role === 'evening' || meal.id === 'snack') {
        const existing = targets.snack;
        targets.snack = {
          calories: (existing?.calories || 0) + toSafeNum(meal.calories),
          protein: (existing?.protein || 0) + toSafeNum(meal.protein),
          carbs: (existing?.carbs || 0) + toSafeNum(meal.carbs),
          fats: (existing?.fats || 0) + toSafeNum(meal.fats),
        };
        return;
      }
      if (MEAL_IDS.includes(meal.id)) {
        targets[meal.id] = {
          calories: toSafeNum(meal.calories),
          protein: toSafeNum(meal.protein),
          carbs: toSafeNum(meal.carbs),
          fats: toSafeNum(meal.fats),
        };
      }
    });
    return targets;
  }, [mealSplit]);

  const mealGroups = useMemo(() => {
    const grouped = {};
    MEAL_IDS.forEach((id) => {
      grouped[id] = { calories: 0, protein: 0, carbs: 0, fats: 0, items: [] };
    });
    const uncategorized = { calories: 0, protein: 0, carbs: 0, fats: 0, items: [] };

    logs.forEach((log) => {
      const slot = normalizeMealType(log.mealType);
      const bucket = slot ? grouped[slot] : uncategorized;
      bucket.items.push(log);
      bucket.calories += toSafeNum(log.calories);
      bucket.protein += toSafeNum(log.protein);
      bucket.carbs += toSafeNum(log.carbs);
      bucket.fats += toSafeNum(log.fats);
    });

    const sections = MEAL_SLOTS.map((slot) => ({
      ...slot,
      ...grouped[slot.id],
      target: mealTargets[slot.id] || null,
    }));

    if (uncategorized.items.length > 0) {
      sections.push({
        id: 'other',
        label: 'Other / Uncategorized',
        ...uncategorized,
        target: null,
        uncategorized: true,
      });
    }

    return sections;
  }, [logs, mealTargets]);

  const mealProgressPct = (value, target) => {
    if (!target || target <= 0) return 0;
    return Math.min(100, (value / target) * 100);
  };

  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay },
        };

  useEffect(() => {
    const open = showBatchModal || showCreateModal;
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const handleEscape = (event) => {
      if (event.key !== 'Escape' || saving) return;
      if (showBatchModal) {
        setShowBatchModal(false);
      }
      if (showCreateModal) {
        setShowCreateModal(false);
        setEditingFood(null);
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleEscape);
    };
  }, [showBatchModal, showCreateModal, saving]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className={`space-y-8 ${selectedCount > 0 ? 'pb-24' : ''}`}>
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              Daily Food Log
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">Food Logger</h1>
            <p className="text-text-secondary text-sm mt-1">Track your daily food intake and macros</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium tabular-nums text-text-secondary">
              {friendlyLocalDateYMD(localTodayYMD())}
            </span>
            {logs.length > 0 ? (
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                {logs.length} {logs.length === 1 ? 'item' : 'items'}
              </span>
            ) : null}
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">Today's Totals <HelpTip term="dailyTarget" /></h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                {logs.length} {logs.length === 1 ? 'item' : 'items'} logged
              </span>
              <Link
                to="/nutrition"
                className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary transition-colors hover:text-accent"
              >
                View trends &amp; breakdown →
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="relative overflow-hidden rounded-xl border border-red-500/30 bg-surface-muted p-4">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
              <p className="text-text-muted text-xs">Calories</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${hasTarget && isOverTarget ? 'text-danger' : 'text-text-primary'}`}>{formatNumber(totals.calories)}</p>
              {hasTarget ? (
                <p className={`text-xs tabular-nums ${isOverTarget ? 'font-semibold text-danger' : 'text-text-muted'}`}>
                  of {formatNumber(targetCalories)} kcal ({isOverTarget ? `${formatNumber(Math.abs(caloriesRemaining))} over` : `${formatNumber(caloriesRemaining)} left`})
                </p>
              ) : (
                <p className="text-xs text-text-muted tabular-nums">kcal</p>
              )}
              {hasTarget ? (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${isOverTarget ? 'bg-danger' : 'bg-red-600'}`}
                    style={{ width: `${mealProgressPct(totals.calories, targetCalories)}%` }}
                  />
                </div>
              ) : null}
            </div>
            <div className="bg-surface-muted rounded-xl border border-border-subtle p-4">
              <p className="text-text-muted text-xs flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.protein }} aria-hidden="true" />
                Protein
              </p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${hasTarget && targetMacros.protein > 0 && totals.protein > targetMacros.protein ? 'text-danger' : 'text-text-primary'}`}>{toSafeNum(totals.protein).toFixed(1)}g</p>
              <p className="text-xs text-text-muted tabular-nums">
                {hasTarget ? `/ ${formatNumber(targetMacros.protein)}g` : 'grams'}
              </p>
              {hasTarget && targetMacros.protein > 0 ? (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${mealProgressPct(totals.protein, targetMacros.protein)}%`,
                      backgroundColor: totals.protein > targetMacros.protein ? 'var(--color-danger)' : macroColors.protein,
                    }}
                  />
                </div>
              ) : null}
            </div>
            <div className="bg-surface-muted rounded-xl border border-border-subtle p-4">
              <p className="text-text-muted text-xs flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.carbs }} aria-hidden="true" />
                Carbs
              </p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${hasTarget && targetMacros.carbs > 0 && totals.carbs > targetMacros.carbs ? 'text-danger' : 'text-text-primary'}`}>{toSafeNum(totals.carbs).toFixed(1)}g</p>
              <p className="text-xs text-text-muted tabular-nums">
                {hasTarget ? `/ ${formatNumber(targetMacros.carbs)}g` : 'grams'}
              </p>
              {hasTarget && targetMacros.carbs > 0 ? (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${mealProgressPct(totals.carbs, targetMacros.carbs)}%`,
                      backgroundColor: totals.carbs > targetMacros.carbs ? 'var(--color-danger)' : macroColors.carbs,
                    }}
                  />
                </div>
              ) : null}
            </div>
            <div className="bg-surface-muted rounded-xl border border-border-subtle p-4">
              <p className="text-text-muted text-xs flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.fats }} aria-hidden="true" />
                Fats
              </p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${hasTarget && targetMacros.fats > 0 && totals.fats > targetMacros.fats ? 'text-danger' : 'text-text-primary'}`}>{toSafeNum(totals.fats).toFixed(1)}g</p>
              <p className="text-xs text-text-muted tabular-nums">
                {hasTarget ? `/ ${formatNumber(targetMacros.fats)}g` : 'grams'}
              </p>
              {hasTarget && targetMacros.fats > 0 ? (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${mealProgressPct(totals.fats, targetMacros.fats)}%`,
                      backgroundColor: totals.fats > targetMacros.fats ? 'var(--color-danger)' : macroColors.fats,
                    }}
                  />
                </div>
              ) : null}
            </div>
          </div>
          <div className="mt-4">
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden flex">
              {macroCalTotal > 0 ? (
                <>
                  <div style={{ width: `${Math.min((totals.protein * 4) / macroCalTotal * 100, 100)}%`, backgroundColor: macroColors.protein }} />
                  <div style={{ width: `${Math.min((totals.carbs * 4) / macroCalTotal * 100, 100)}%`, backgroundColor: macroColors.carbs }} />
                  <div style={{ width: `${Math.min((totals.fats * 9) / macroCalTotal * 100, 100)}%`, backgroundColor: macroColors.fats }} />
                </>
              ) : (
                <div className="h-full w-full bg-surface-muted" />
              )}
            </div>
            <p className="mt-1.5 text-xs text-text-muted text-right tabular-nums">
              {macroCalTotal > 0
                ? `P ${Math.round((totals.protein * 4) / macroCalTotal * 100)}% · C ${Math.round((totals.carbs * 4) / macroCalTotal * 100)}% · F ${Math.round((totals.fats * 9) / macroCalTotal * 100)}%`
                : 'Log a food below to see macro split'}
            </p>
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.08)}>
        <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-text-primary">Today's Foods</h2>
            <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
              {logs.length}
            </span>
          </div>
          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 gap-2 text-text-muted">
              <HiOutlineX className="h-6 w-6" aria-hidden="true" />
              <p className="text-sm">No foods logged today. Add some below!</p>
            </div>
          ) : (
            <div className="space-y-4">
              {mealGroups.map((section) => {
                const mealTarget = section.target;
                const targetCaloriesForMeal = mealTarget?.calories || 0;
                const overMealTarget = targetCaloriesForMeal > 0 && section.calories > targetCaloriesForMeal;
                const mealPct = mealProgressPct(section.calories, targetCaloriesForMeal);
                return (
                  <section
                    key={section.id}
                    className="min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface-muted/30"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border-subtle bg-surface-muted/50 px-3 py-2.5 sm:items-center sm:px-4">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-text-primary">{section.label}</h3>
                        <span className="inline-flex rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary border border-border-subtle">
                          {section.items.length}
                        </span>
                        {!section.uncategorized ? (
                          <button
                            type="button"
                            onClick={() => handleSelectMealSlot(section.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                            aria-label={`Add food to ${section.label}`}
                          >
                            <HiOutlinePlus size={12} aria-hidden="true" />
                            Add
                          </button>
                        ) : null}
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums text-text-secondary sm:justify-end">
                        <span>
                          <span className={`font-semibold ${overMealTarget ? 'text-danger' : 'text-text-primary'}`}>
                            {formatNumber(section.calories)} kcal
                          </span>
                          {' · '}P {section.protein.toFixed(1)}g · C {section.carbs.toFixed(1)}g · F {section.fats.toFixed(1)}g
                          {targetCaloriesForMeal > 0 ? (
                            <span className={overMealTarget ? 'font-semibold text-danger' : 'text-text-muted'}>
                              {' '}/ {formatNumber(targetCaloriesForMeal)} kcal
                            </span>
                          ) : null}
                        </span>
                        {targetCaloriesForMeal > 0 ? (
                          <div className="h-1.5 w-full min-w-[88px] max-w-[160px] overflow-hidden rounded-full bg-surface sm:w-24">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${overMealTarget ? 'bg-danger' : 'bg-accent'}`}
                              style={{ width: `${mealPct}%` }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {section.items.length === 0 ? (
                      <p className="px-3 py-2.5 text-xs text-text-muted sm:px-4">No items logged yet</p>
                    ) : (
                      <ul className="divide-y divide-border-subtle/60">
                        {section.items.map((log) => (
                          <li
                            key={log.id}
                            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 hover:bg-surface-muted/50 sm:flex-nowrap sm:px-4"
                          >
                            <div className="min-w-0 flex-1 basis-full sm:basis-0">
                              <p className="break-words text-sm font-medium text-text-primary [overflow-wrap:anywhere]">
                                {log.foodName}
                              </p>
                              <p className="text-[11px] tabular-nums text-text-muted">
                                {toSafeNum(log.portion) === 1
                                  ? normalizeServingDisplay(log.serving)
                                  : `${log.portion}× ${normalizeServingDisplay(log.serving)}`}
                              </p>
                            </div>
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums sm:justify-end">
                              <span className="font-semibold text-accent">
                                {formatNumber(toSafeNum(log.calories))} kcal
                              </span>
                              <span className="text-text-secondary">
                                P {toSafeNum(log.protein).toFixed(1)}g · C {toSafeNum(log.carbs).toFixed(1)}g · F {toSafeNum(log.fats).toFixed(1)}g
                              </span>
                            </div>
                            <button
                              type="button"
                              aria-label={`Delete ${log.foodName}`}
                              onClick={() => handleDeleteClick(log)}
                              className="shrink-0 rounded-lg border border-border-default bg-surface p-2 text-text-secondary transition-colors hover:border-red-500 hover:text-red-600"
                              title="Delete"
                            >
                              <HiOutlineTrash size={15} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.12)}>
        <div ref={addFoodRef} className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm overflow-visible">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Add Food</h2>
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                {filteredFoods.length} shown
              </span>
              {selectedCount > 0 ? (
                <span className="inline-flex rounded-full border border-accent/30 bg-accent-subtle px-2 py-0.5 text-xs font-semibold tabular-nums text-accent">
                  {selectedCount} selected
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={handleCreateClick}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-500 sm:w-auto"
            >
              <HiOutlinePlus size={18} />
              Create Custom Food
            </button>
          </div>

          <div className="space-y-4 mb-6">
            <div className="relative">
              <HiOutlineSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} aria-hidden="true" />
              <input
                type="text"
                aria-label="Search foods"
                placeholder="Search foods..."
                maxLength={FOOD_LIMITS.search}
                value={searchTerm}
                onChange={(e) => setSearchTerm(stripControlChars(e.target.value).slice(0, FOOD_LIMITS.search))}
                className="w-full pl-12 pr-12 py-3 rounded-lg bg-surface-muted border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
              />
              {searchTerm ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-text-muted hover:text-text-primary"
                >
                  <HiOutlineX size={16} />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted">Source</span>
              <div className="inline-flex rounded-lg bg-surface-muted p-1 border border-border-subtle">
                <button
                  type="button"
                  aria-pressed={sourceFilter === 'all'}
                  onClick={() => setSourceFilter('all')}
                  className={`shrink-0 whitespace-nowrap leading-normal rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    sourceFilter === 'all' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  All Foods
                </button>
                <button
                  type="button"
                  aria-pressed={sourceFilter === 'custom'}
                  onClick={() => setSourceFilter('custom')}
                  className={`shrink-0 whitespace-nowrap leading-normal rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    sourceFilter === 'custom' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  Custom ({customFoods.length})
                </button>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-2">
              {FILTER_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 whitespace-nowrap leading-normal rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    selectedCategory === cat
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-surface-muted text-text-secondary border border-border-subtle hover:text-text-primary'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {paginatedFoods.map((food) => {
              const isSelected = Boolean(selectedItems[food.id]);
              return (
                <div
                  key={food.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${isSelected ? 'Remove' : 'Select'} ${food.name}`}
                  onClick={() => handleToggleSelect(food)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleToggleSelect(food);
                    }
                  }}
                  className={`group cursor-pointer rounded-xl p-4 min-w-0 overflow-hidden transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    isSelected
                      ? 'border border-red-500/60 bg-red-600/5'
                      : 'bg-surface-muted/70 border border-border-subtle hover:border-border-default'
                  }`}
                >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="mb-1 flex min-w-0 flex-wrap items-center gap-2">
                      <h3 className="min-w-0 flex-1 break-words font-semibold text-text-primary">{food.name}</h3>
                      <span className="px-2 py-0.5 rounded text-xs bg-surface-muted text-text-secondary border border-border-subtle whitespace-nowrap">
                        {resolveCategoryLabel(food.category)}
                      </span>
                      {food.isCustom ? (
                        <span className="px-2 py-0.5 rounded text-xs border border-red-500/30 text-red-600 dark:text-red-400 whitespace-nowrap">
                          Custom
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-text-muted mb-2">{food.serving || ''}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
                      <span className="font-semibold text-text-primary">{toSafeNum(food.calories)} kcal</span>
                      <span className="text-text-secondary flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.protein }} aria-hidden="true" />
                        P {toSafeNum(food.protein)}g
                      </span>
                      <span className="text-text-secondary flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.carbs }} aria-hidden="true" />
                        C {toSafeNum(food.carbs)}g
                      </span>
                      <span className="text-text-secondary flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.fats }} aria-hidden="true" />
                        F {toSafeNum(food.fats)}g
                      </span>
                    </div>
                  </div>
                  <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto sm:flex-nowrap sm:flex-shrink-0">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${isSelected ? 'Remove' : 'Add'} ${food.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSelect(food);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      className={`p-2 rounded-lg transition-colors ${
                        isSelected
                          ? 'bg-red-600 text-white border border-red-600 hover:bg-red-500'
                          : 'bg-red-600/10 text-red-600 border border-red-500/30 hover:bg-red-600 hover:text-white'
                      }`}
                      title={isSelected ? 'Remove from selection' : 'Add food'}
                    >
                      {isSelected ? <HiOutlineCheck size={18} /> : <HiOutlinePlus size={18} />}
                    </button>
                    {food.isCustom && (
                      <>
                        <button
                          type="button"
                          aria-label={`Edit ${food.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEditFood(food);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                          title="Edit food"
                        >
                          <HiOutlinePencil size={18} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${food.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteFoodClick(food);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-red-500 hover:text-red-600"
                          title="Delete food"
                        >
                          <HiOutlineTrash size={18} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                </div>
              );
            })}
          </div>

          {filteredFoods.length > ITEMS_PER_PAGE ? (
            <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-text-muted tabular-nums">
                Showing {pageStart}–{pageEnd} of {filteredFoods.length}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage((prev) => Math.max(1, Math.min(prev, totalPages) - 1));
                    scrollToAddFood();
                  }}
                  disabled={safePage <= 1}
                  aria-label="Previous page"
                  className="inline-flex items-center rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="px-1 text-xs font-medium tabular-nums text-text-secondary">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage((prev) => Math.min(totalPages, Math.min(prev, totalPages) + 1));
                    scrollToAddFood();
                  }}
                  disabled={safePage >= totalPages}
                  aria-label="Next page"
                  className="inline-flex items-center rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}

          {filteredFoods.length === 0 ? (
            <div className="mt-4 flex flex-col items-center gap-2 text-text-muted">
              <p className="text-sm">No foods found</p>
              {(searchTerm || selectedCategory !== 'All' || sourceFilter !== 'all') ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSelectedCategory('All');
                    setSourceFilter('all');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  Reset filters
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Motion.div>

      {selectedCount > 0 ? (
        <div className="sticky bottom-4 z-[120]">
          <div className="flex w-full flex-col gap-2 rounded-2xl border border-border-subtle bg-surface/95 px-4 py-3 shadow-2xl backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-primary tabular-nums">
                {selectedCount} {selectedCount === 1 ? 'food' : 'foods'} selected
              </p>
              <p className="text-xs text-text-secondary tabular-nums">
                {formatNumber(batchPreview.calories)} kcal · P {batchPreview.protein.toFixed(1)}g / C {batchPreview.carbs.toFixed(1)}g / F {batchPreview.fats.toFixed(1)}g
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <button
                type="button"
                onClick={handleClearSelection}
                disabled={saving}
                className="rounded-lg px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleOpenBatchModal}
                className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 sm:flex-none"
              >
                <UtensilsCrossed size={15} aria-hidden="true" />
                Review &amp; Log
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showBatchModal && typeof document !== 'undefined' ? createPortal((
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-food-title"
          onClick={() => {
            if (!saving) handleCloseBatchModal();
          }}
        >
          <div
            className="bg-surface rounded-2xl border border-border-subtle shadow-2xl my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-muted/50 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 id="batch-food-title" className="text-lg font-bold text-text-primary">Review &amp; Log Foods</h2>
                <p className="text-xs text-text-muted tabular-nums">{selectedCount} {selectedCount === 1 ? 'food' : 'foods'} selected</p>
              </div>
              <button
                type="button"
                aria-label="Close batch log modal"
                onClick={handleCloseBatchModal}
                disabled={saving}
                className="shrink-0 p-2 rounded-lg hover:bg-surface-muted text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50"
              >
                <HiOutlineX size={22} />
              </button>
            </div>

            <form noValidate onSubmit={(e) => { e.preventDefault(); handleBatchSaveFoods(); }} className="flex flex-col min-h-0 flex-1">
              <div className="overflow-y-auto p-5 sm:p-6 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface-muted/50 px-3 py-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">Log all to:</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Meal slot for all selected foods">
                    {MEAL_SLOTS.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        aria-pressed={activeMealSlot === slot.id}
                        onClick={() => handleBatchMealChange(slot.id)}
                        disabled={saving}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          activeMealSlot === slot.id
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'border border-border-subtle bg-surface text-text-secondary hover:border-accent hover:text-accent'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                </div>
                {selectedEntries.map((item) => {
                  const food = item.food;
                  const amountNum = Number(item.amount);
                  const isValidAmount = !validateAmountInput(item.amount);
                  const itemPreview = isValidAmount
                    ? computeLogEntry(food, amountNum)
                    : { calories: 0, protein: 0, carbs: 0, fats: 0 };
                  const displayedError = item.error || validateAmountInput(item.amount);
                  const itemMealType = normalizeMealType(item.mealType) || activeMealSlot;
                  return (
                    <div
                      key={food.id}
                      className="min-w-0 rounded-xl border border-border-subtle bg-surface-muted/50 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-text-primary break-words [overflow-wrap:anywhere]">
                            {food.name}
                          </p>
                          <p className="text-[11px] text-text-muted tabular-nums inline-flex items-center gap-1">
                            Per {food.serving || getMeasurementLabel(food)} <HelpTip term="servingGrams" />
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${food.name} from batch`}
                          onClick={() => handleRemoveSelection(food.id)}
                          disabled={saving}
                          className="shrink-0 rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface hover:text-red-600 disabled:opacity-50"
                          title="Remove from selection"
                        >
                          <HiOutlineX size={16} />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted"
                          htmlFor={`batch-amount-${food.id}`}
                        >
                          Amount
                        </label>
                        <input
                          id={`batch-amount-${food.id}`}
                          type="text"
                          inputMode="decimal"
                          maxLength={8}
                          value={item.amount}
                          onChange={(e) => handleUpdateSelectionAmount(food.id, e.target.value)}
                          disabled={saving}
                          aria-invalid={Boolean(displayedError)}
                          aria-describedby={displayedError ? `batch-amount-error-${food.id}` : undefined}
                          className="w-24 px-3 py-1.5 rounded-lg bg-surface border border-border-default text-sm tabular-nums text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15 disabled:opacity-50"
                        />
                        <span className="text-xs font-medium text-text-muted">{getMeasurementLabel(food)}</span>
                        <label
                          className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted sm:ml-2"
                          htmlFor={`batch-meal-${food.id}`}
                        >
                          Meal
                        </label>
                        <select
                          id={`batch-meal-${food.id}`}
                          value={itemMealType}
                          onChange={(e) => handleItemMealChange(food.id, e.target.value)}
                          disabled={saving}
                          aria-label={`Meal for ${food.name}`}
                          className="rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-medium text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15 disabled:opacity-50"
                        >
                          {MEAL_SLOTS.map((slot) => (
                            <option key={slot.id} value={slot.id} className="bg-surface text-text-primary">
                              {slot.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {displayedError ? (
                        <p id={`batch-amount-error-${food.id}`} role="alert" className="text-xs text-danger">
                          {displayedError}
                        </p>
                      ) : null}

                      <p className="text-xs text-text-secondary tabular-nums">
                        <span className="font-semibold text-text-primary">{formatNumber(itemPreview.calories)} kcal</span>
                        {' · '}P {itemPreview.protein.toFixed(1)}g · C {itemPreview.carbs.toFixed(1)}g · F {itemPreview.fats.toFixed(1)}g
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-border-subtle bg-surface-muted/40 px-5 py-4 sm:px-6 space-y-3">
                <div className="rounded-xl border border-red-500/30 bg-surface-muted p-3.5 relative overflow-hidden">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Batch Total</p>
                    <p className="text-sm font-bold tabular-nums text-text-primary">{formatNumber(batchPreview.calories)} kcal</p>
                  </div>
                  <p className="mt-1 text-xs text-text-secondary tabular-nums">
                    P {batchPreview.protein.toFixed(1)}g · C {batchPreview.carbs.toFixed(1)}g · F {batchPreview.fats.toFixed(1)}g
                  </p>
                  {hasTarget ? (
                    <p className="mt-2 border-t border-border-subtle pt-2 text-xs text-text-secondary tabular-nums">
                      New daily total: <span className="font-semibold text-text-primary">{formatNumber(batchNewCalories)} / {formatNumber(targetCalories)} kcal</span>
                      {' · '}
                      <span className={batchRemaining < 0 ? 'font-semibold text-danger' : 'font-semibold text-text-primary'}>
                        {batchRemaining < 0
                          ? `${formatNumber(Math.abs(batchRemaining))} over`
                          : `${formatNumber(batchRemaining)} remaining`}
                      </span>
                    </p>
                  ) : null}
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={handleCloseBatchModal}
                    disabled={saving}
                    className="flex-1 py-3 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-60 disabled:cursor-not-allowed text-text-secondary font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !selectedCount || batchHasInvalid}
                    className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold transition-colors"
                  >
                    {saving ? 'Logging…' : `Log ${selectedCount} ${selectedCount === 1 ? 'Food' : 'Foods'}`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
        ),
        document.body
      ) : null}

      {showCreateModal && typeof document !== 'undefined' ? createPortal((
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-food-title"
          onClick={() => {
            if (!saving) handleCloseCreateModal();
          }}
        >
          <div
            className="bg-surface rounded-2xl p-6 max-w-md w-full mx-4 border border-border-subtle shadow-2xl my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 id="create-food-title" className="text-xl font-bold text-text-primary">{editingFood ? 'Edit Food' : 'Create Custom Food'}</h2>
              <button
                type="button"
                aria-label="Close create food modal"
                onClick={handleCloseCreateModal}
                disabled={saving}
                className="p-2 rounded-lg hover:bg-surface-muted text-text-secondary hover:text-text-primary transition-colors"
              >
                <HiOutlineX size={24} />
              </button>
            </div>

            <form noValidate onSubmit={handleCreateFood} className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-sm text-text-secondary" htmlFor="food-name">Food Name *</label>
                  {createForm.name.length >= 64 ? (
                    <span className={`tabular-nums text-[11px] ${createForm.name.length === FOOD_LIMITS.name.max ? 'text-red-600 dark:text-red-400' : 'text-text-muted'}`}>
                      {createForm.name.length} / {FOOD_LIMITS.name.max}
                    </span>
                  ) : null}
                </div>
                <input
                  id="food-name"
                  ref={nameRef}
                  type="text"
                  maxLength={FOOD_LIMITS.name.max}
                  value={createForm.name}
                  onChange={(e) => handleCreateFormChange('name', stripControlChars(e.target.value).slice(0, FOOD_LIMITS.name.max))}
                  aria-invalid={Boolean(createErrors.name)}
                  aria-describedby={createErrors.name ? 'food-name-error' : undefined}
                  className="w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                  placeholder="e.g., Grilled Salmon"
                />
                {createErrors.name ? (
                  <p id="food-name-error" role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">{createErrors.name}</p>
                ) : null}
              </div>

              <div>
                <label className="block text-sm text-text-secondary mb-2" htmlFor="food-category">Category</label>
                <select
                  id="food-category"
                  value={createForm.category}
                  onChange={(e) => handleCreateFormChange('category', e.target.value)}
                  className="w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                >
                  {FOOD_CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat} value={cat} className="bg-surface text-text-primary">{cat}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm text-text-secondary mb-2" htmlFor="food-measurement">Measured By</label>
                <select
                  id="food-measurement"
                  value={createForm.measurementType}
                  onChange={(e) => handleCreateFormChange('measurementType', e.target.value)}
                  className="w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                >
                  {MEASUREMENT_TYPES.map(type => (
                    <option key={type.value} value={type.value} className="bg-surface text-text-primary">{type.label}</option>
                  ))}
                </select>
              </div>

              {createForm.measurementType === 'serving' ? (
                <div>
                  <label className="block text-sm text-text-secondary mb-2" htmlFor="food-serving-size">Serving Size</label>
                  <div className="flex gap-2">
                    <input
                      id="food-serving-size"
                      ref={servingSizeRef}
                      type="text"
                      inputMode="decimal"
                      maxLength={8}
                      value={createForm.servingSize}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value, 8);
                        handleCreateFormChange('servingSize', cleaned);
                      }}
                      aria-invalid={Boolean(createErrors.servingSize)}
                      aria-describedby={createErrors.servingSize ? 'food-serving-size-error' : undefined}
                      className="flex-1 px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                      placeholder="100"
                    />
                    <input
                      id="food-serving-unit"
                      ref={servingUnitRef}
                      type="text"
                      maxLength={FOOD_LIMITS.servingUnit.max}
                      value={createForm.servingUnit}
                      onChange={(e) => handleCreateFormChange('servingUnit', stripControlChars(e.target.value).slice(0, FOOD_LIMITS.servingUnit.max))}
                      aria-invalid={Boolean(createErrors.servingUnit)}
                      aria-describedby={createErrors.servingUnit ? 'food-serving-unit-error' : undefined}
                      className="w-20 px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                      placeholder="g"
                    />
                  </div>
                  {createErrors.servingSize ? (
                    <p id="food-serving-size-error" role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">{createErrors.servingSize}</p>
                  ) : null}
                  {createErrors.servingUnit ? (
                    <p id="food-serving-unit-error" role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">{createErrors.servingUnit}</p>
                  ) : null}
                  <p className="text-xs text-text-muted mt-1">e.g., 100g, 1 cup, 30ml</p>
                </div>
              ) : null}

              <div className="bg-surface-muted rounded-lg border border-border-subtle p-4">
                <p className="text-sm text-text-secondary mb-3 tabular-nums">
                  Nutritional values per{' '}
                  {createForm.measurementType === 'grams' ? `${createForm.servingSize || '100'}g` :
                   createForm.measurementType === 'piece' ? '1 piece' :
                   '1 serving'}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-text-muted mb-1" htmlFor="food-calories">Calories *</label>
                    <input
                      id="food-calories"
                      ref={caloriesRef}
                      type="text"
                      inputMode="decimal"
                      maxLength={8}
                      value={createForm.calories}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value, 8);
                        handleCreateFormChange('calories', cleaned);
                      }}
                      aria-invalid={Boolean(createErrors.calories)}
                      aria-describedby={createErrors.calories ? 'food-calories-error' : undefined}
                      className="w-full px-3 py-2 rounded bg-surface border border-border-default text-text-primary text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                      placeholder="0"
                    />
                    {createErrors.calories ? (
                      <p id="food-calories-error" role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{createErrors.calories}</p>
                    ) : null}
                  </div>
                  <div>
                    <label className="block text-xs text-text-muted mb-1" htmlFor="food-protein">Protein (g) *</label>
                    <input
                      id="food-protein"
                      type="text"
                      inputMode="decimal"
                      maxLength={8}
                      value={createForm.protein}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value, 8);
                        handleCreateFormChange('protein', cleaned);
                      }}
                      aria-invalid={Boolean(createErrors.protein)}
                      aria-describedby={createErrors.protein ? 'food-protein-error' : undefined}
                      className="w-full px-3 py-2 rounded bg-surface border border-border-default text-text-primary text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                      placeholder="0"
                    />
                    {createErrors.protein ? (
                      <p id="food-protein-error" role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{createErrors.protein}</p>
                    ) : null}
                  </div>
                  <div>
                    <label className="block text-xs text-text-muted mb-1" htmlFor="food-carbs">Carbs (g) *</label>
                    <input
                      id="food-carbs"
                      type="text"
                      inputMode="decimal"
                      maxLength={8}
                      value={createForm.carbs}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value, 8);
                        handleCreateFormChange('carbs', cleaned);
                      }}
                      aria-invalid={Boolean(createErrors.carbs)}
                      aria-describedby={createErrors.carbs ? 'food-carbs-error' : undefined}
                      className="w-full px-3 py-2 rounded bg-surface border border-border-default text-text-primary text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                      placeholder="0"
                    />
                    {createErrors.carbs ? (
                      <p id="food-carbs-error" role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{createErrors.carbs}</p>
                    ) : null}
                  </div>
                  <div>
                    <label className="block text-xs text-text-muted mb-1" htmlFor="food-fats">Fats (g) *</label>
                    <input
                      id="food-fats"
                      type="text"
                      inputMode="decimal"
                      maxLength={8}
                      value={createForm.fats}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value, 8);
                        handleCreateFormChange('fats', cleaned);
                      }}
                      aria-invalid={Boolean(createErrors.fats)}
                      aria-describedby={createErrors.fats ? 'food-fats-error' : undefined}
                      className="w-full px-3 py-2 rounded bg-surface border border-border-default text-text-primary text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                      placeholder="0"
                    />
                    {createErrors.fats ? (
                      <p id="food-fats-error" role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{createErrors.fats}</p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCloseCreateModal}
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-60 disabled:cursor-not-allowed text-text-secondary font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold transition-colors"
                >
                  {saving ? (editingFood ? 'Updating…' : 'Creating…') : (editingFood ? 'Update Food' : 'Create Food')}
                </button>
              </div>
            </form>
          </div>
        </div>
        ),
        document.body
      ) : null}

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Food Log"
        message={`Are you sure you want to delete ${deleteModal.foodName}? This action cannot be undone.`}
        loading={deleting}
      />

      <ConfirmModal
        isOpen={deleteFoodModal.open}
        onClose={handleDeleteFoodCancel}
        onConfirm={handleDeleteFoodConfirm}
        title="Delete Custom Food"
        message={`Are you sure you want to delete ${deleteFoodModal.foodName}? This will remove it from your food list permanently.`}
        loading={deleting}
      />
    </div>
  );
}
