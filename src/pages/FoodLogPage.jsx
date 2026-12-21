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
import DatePicker from '../components/ui/DatePicker';
import toast from 'react-hot-toast';
import { createPortal } from 'react-dom';
import {
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineSearch,
  HiOutlineX,
  HiOutlinePencil,
  HiOutlineCheck,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineDuplicate,
  HiOutlineStar,
  HiStar,
  HiOutlineBookmark,
} from 'react-icons/hi';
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
const MAX_MEAL_TEMPLATES = 30;
const MAX_TEMPLATE_ITEMS = 20;
const MEAL_TEMPLATE_NAME_MAX = 60;
const RECENT_LOOKBACK_DAYS = 7;

const MEAL_LABEL_BY_ID = MEAL_SLOTS.reduce((acc, slot) => {
  acc[slot.id] = slot.label;
  return acc;
}, {});

const getFavoritesKey = (userId) => `mf_favorite_foods_${userId || 'guest'}`;
const getMealTemplatesKey = (userId) => `mf_meal_templates_${userId || 'guest'}`;

const readFavoriteIds = (userId) => {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = localStorage.getItem(getFavoritesKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.filter((id) => typeof id === 'string' && id)));
  } catch {
    return [];
  }
};

const writeFavoriteIds = (userId, ids) => {
  if (typeof window === 'undefined' || !userId) return;
  try {
    localStorage.setItem(getFavoritesKey(userId), JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage errors
  }
};

const sanitizeTemplateItem = (item) => {
  if (!item || typeof item !== 'object') return null;
  const foodId = typeof item.foodId === 'string' && item.foodId.trim() ? item.foodId : null;
  const foodName = String(item.foodName || '').trim();
  if (!foodId || !foodName) return null;
  const measurementType = ['grams', 'serving', 'piece'].includes(item.measurementType)
    ? item.measurementType
    : 'serving';
  const amountNum = Number(item.amount);
  const servingSizeNum = Number(item.servingSize);
  return {
    foodId,
    foodName,
    measurementType,
    servingSize: Number.isFinite(servingSizeNum) && servingSizeNum > 0 ? servingSizeNum : 1,
    servingUnit: String(item.servingUnit || 'g').slice(0, 20),
    serving: String(item.serving || '').slice(0, 80),
    amount: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 1,
    calories: toSafeNum(item.calories),
    protein: toSafeNum(item.protein),
    carbs: toSafeNum(item.carbs),
    fats: toSafeNum(item.fats),
  };
};

const readMealTemplates = (userId) => {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = localStorage.getItem(getMealTemplatesKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((tpl) => tpl && typeof tpl === 'object' && typeof tpl.id === 'string')
      .map((tpl) => {
        const items = Array.isArray(tpl.items)
          ? tpl.items.map(sanitizeTemplateItem).filter(Boolean).slice(0, MAX_TEMPLATE_ITEMS)
          : [];
        const name = String(tpl.name || '').trim().slice(0, MEAL_TEMPLATE_NAME_MAX);
        if (!name || items.length === 0) return null;
        return {
          id: tpl.id,
          name,
          defaultMealType: normalizeMealType(tpl.defaultMealType) || 'snack',
          items,
          createdAt: Number.isFinite(Number(tpl.createdAt)) ? Number(tpl.createdAt) : Date.now(),
        };
      })
      .filter(Boolean)
      .slice(0, MAX_MEAL_TEMPLATES);
  } catch {
    return [];
  }
};

const writeMealTemplates = (userId, templates) => {
  if (typeof window === 'undefined' || !userId) return;
  try {
    localStorage.setItem(getMealTemplatesKey(userId), JSON.stringify(templates));
  } catch {
    // ignore storage errors
  }
};

const shiftLocalYMD = (ymd, deltaDays) => {
  const parts = String(ymd || '').split('-').map((part) => Number(part));
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return localTodayYMD();
  const date = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  if (Number.isNaN(date.getTime())) return localTodayYMD();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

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

const getTemplateItemMultiplier = (item) => {
  const amountVal = toSafeNum(item?.amount) > 0 ? toSafeNum(item.amount) : 1;
  if (item?.measurementType === 'grams') {
    const baseSize = toSafeNum(item.servingSize) > 0 ? toSafeNum(item.servingSize) : 100;
    return amountVal / baseSize;
  }
  return amountVal;
};

const getTemplateItemMacros = (item) => {
  const multiplier = getTemplateItemMultiplier(item);
  return {
    calories: toSafeNum(item?.calories) * multiplier,
    protein: toSafeNum(item?.protein) * multiplier,
    carbs: toSafeNum(item?.carbs) * multiplier,
    fats: toSafeNum(item?.fats) * multiplier,
  };
};

const getTemplateTotals = (items = []) =>
  items.reduce(
    (acc, item) => {
      const macros = getTemplateItemMacros(item);
      return {
        calories: acc.calories + macros.calories,
        protein: acc.protein + macros.protein,
        carbs: acc.carbs + macros.carbs,
        fats: acc.fats + macros.fats,
      };
    },
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );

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
  const [selectedDate, setSelectedDate] = useState(() => localTodayYMD());
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [recentFoodIds, setRecentFoodIds] = useState([]);
  const [mealTemplates, setMealTemplates] = useState([]);
  const [copying, setCopying] = useState(false);
  const [copyModal, setCopyModal] = useState({ open: false, mode: null, logs: [], payload: null });
  const [clearDayModal, setClearDayModal] = useState({ open: false });
  const [saveMealModal, setSaveMealModal] = useState({
    open: false,
    source: null,
    items: [],
    defaultMealType: 'breakfast',
  });
  const [saveMealName, setSaveMealName] = useState('');
  const [saveMealMealType, setSaveMealMealType] = useState('breakfast');
  const [saveMealError, setSaveMealError] = useState('');
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [deleteTemplateModal, setDeleteTemplateModal] = useState({ open: false, templateId: null, name: '' });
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
  const favoriteWriteRef = useRef(false);
  const templateWriteRef = useRef(false);
  const mountedRef = useRef(true);

  const currentUserId = activeUserId || user?.uid;
  const isDark = theme === 'dark';
  const todayYMD = localTodayYMD();
  const isToday = selectedDate === todayYMD;
  const yesterdayYMD = shiftLocalYMD(todayYMD, -1);
  const selectedDateLabel = friendlyLocalDateYMD(selectedDate);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    favoriteWriteRef.current = false;
    templateWriteRef.current = false;
    setFavoriteIds(readFavoriteIds(currentUserId));
    setMealTemplates(readMealTemplates(currentUserId));
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId || !favoriteWriteRef.current) return;
    writeFavoriteIds(currentUserId, favoriteIds);
  }, [currentUserId, favoriteIds]);

  useEffect(() => {
    if (!currentUserId || !templateWriteRef.current) return;
    writeMealTemplates(currentUserId, mealTemplates);
  }, [currentUserId, mealTemplates]);

  useEffect(() => {
    if (!selectedDate || selectedDate > todayYMD) {
      setSelectedDate(todayYMD);
    }
  }, [selectedDate, todayYMD]);

  const fetchLogs = useCallback(async () => {
    if (!mountedRef.current) return;
    try {
      const [logsResult, customFoodsResult, goalResult, clientResult] = await Promise.allSettled([
        getFoodLogs(currentUserId, selectedDate),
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
          if (item.food?.isTemplateSnapshot) {
            next[id] = item;
            return;
          }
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
  }, [currentUserId, user?.uid, selectedDate]);

  useEffect(() => {
    if (currentUserId) {
      setLoading(true);
      fetchLogs();
    }
  }, [currentUserId, fetchLogs, selectedDate]);

  const fetchRecentFoods = useCallback(async () => {
    if (!currentUserId) return;
    const dates = Array.from({ length: RECENT_LOOKBACK_DAYS }, (_, index) =>
      shiftLocalYMD(todayYMD, -(index + 1))
    );
    try {
      const results = await Promise.allSettled(
        dates.map((date) => getFoodLogs(currentUserId, date))
      );
      if (!mountedRef.current) return;
      const seen = new Set();
      const orderedIds = [];
      results.forEach((result) => {
        if (result.status !== 'fulfilled' || !Array.isArray(result.value)) return;
        result.value.forEach((log) => {
          const id = log?.foodId;
          if (typeof id === 'string' && id && !seen.has(id)) {
            seen.add(id);
            orderedIds.push(id);
          }
        });
      });
      setRecentFoodIds(orderedIds);
    } catch {
      console.error('Failed to load recent foods');
    }
  }, [currentUserId, todayYMD]);

  useEffect(() => {
    if (!currentUserId) {
      setRecentFoodIds([]);
      return;
    }
    fetchRecentFoods();
  }, [currentUserId, fetchRecentFoods]);

  const refreshAfterLogChange = useCallback(async () => {
    broadcastFoodLogSync();
    await fetchLogs();
    fetchRecentFoods();
  }, [fetchLogs, fetchRecentFoods]);

  const allFoods = useMemo(
    () => [
      ...FOOD_DATABASE,
      ...customFoods.map((f) => ({
        ...f,
        category: resolveCategoryLabel(f.category),
        isCustom: true,
      })),
    ],
    [customFoods]
  );

  const allFoodsById = useMemo(() => new Map(allFoods.map((food) => [food.id, food])), [allFoods]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const matchesSearchAndCategory = (food) => {
    const matchesSearch = food.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || food.category === selectedCategory;
    return matchesSearch && matchesCategory;
  };

  const foodsForSource = (() => {
    if (sourceFilter === 'recent') {
      return recentFoodIds
        .map((id) => allFoodsById.get(id))
        .filter((food) => Boolean(food))
        .filter(matchesSearchAndCategory);
    }
    if (sourceFilter === 'favorites') {
      const favoriteFoods = favoriteIds
        .map((id) => allFoodsById.get(id))
        .filter((food) => Boolean(food));
      const known = new Set(favoriteFoods.map((food) => food.id));
      const others = allFoods.filter((food) => favoriteIdSet.has(food.id) && !known.has(food.id));
      return [...favoriteFoods, ...others].filter(matchesSearchAndCategory);
    }
    if (sourceFilter === 'custom') {
      return allFoods.filter((food) => food.isCustom === true && matchesSearchAndCategory(food));
    }
    return allFoods.filter(matchesSearchAndCategory);
  })();

  const searchedTemplates = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    if (!needle) return mealTemplates;
    return mealTemplates.filter(
      (tpl) =>
        tpl.name.toLowerCase().includes(needle) ||
        tpl.items.some((item) => item.foodName.toLowerCase().includes(needle))
    );
  }, [mealTemplates, searchTerm]);

  const isMealsView = sourceFilter === 'meals';
  const paginatedCount = isMealsView ? searchedTemplates.length : foodsForSource.length;
  const totalPages = Math.max(1, Math.ceil(paginatedCount / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedFoods = isMealsView
    ? []
    : foodsForSource.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);
  const paginatedTemplates = isMealsView
    ? searchedTemplates.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)
    : [];
  const pageStart = paginatedCount === 0 ? 0 : (safePage - 1) * ITEMS_PER_PAGE + 1;
  const pageEnd = Math.min(safePage * ITEMS_PER_PAGE, paginatedCount);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, sourceFilter]);

  const handleToggleFavorite = (foodId) => {
    favoriteWriteRef.current = true;
    setFavoriteIds((prev) =>
      prev.includes(foodId) ? prev.filter((id) => id !== foodId) : [...prev, foodId]
    );
  };

  const emptySourceMessage =
    sourceFilter === 'recent'
      ? 'Log a few foods to see them here'
      : sourceFilter === 'favorites'
        ? 'Star any food card to pin it here'
        : sourceFilter === 'meals'
          ? 'Save a meal from Today\u2019s Foods or Review & Log to reuse it in one tap'
          : null;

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
            date: selectedDate,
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
        toast.success(
          `${succeededIds.length} ${succeededIds.length === 1 ? 'food' : 'foods'} logged${isToday ? '!' : ` to ${selectedDateLabel}`}`
        );
      } else {
        toast.error(
          `Logged ${succeededIds.length} of ${entries.length}. Fix or retry the remaining items.`
        );
      }
      await refreshAfterLogChange();
    } catch {
      toast.error('Failed to log foods');
      console.error('Failed to log foods');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMealFromSection = (section) => {
    if (!section?.items?.length) return;
    const items = section.items.slice(0, MAX_TEMPLATE_ITEMS).map((log) => {
      const matchedFood = allFoodsById.get(log.foodId);
      const logCalories = toSafeNum(log.calories);
      const logProtein = toSafeNum(log.protein);
      const logCarbs = toSafeNum(log.carbs);
      const logFats = toSafeNum(log.fats);
      const matchedCalories = matchedFood ? toSafeNum(matchedFood.calories) : 0;
      const matchedProtein = matchedFood ? toSafeNum(matchedFood.protein) : 0;
      const matchedCarbs = matchedFood ? toSafeNum(matchedFood.carbs) : 0;
      const matchedFats = matchedFood ? toSafeNum(matchedFood.fats) : 0;
      const portionVal = toSafeNum(log.portion);
      const matchesFoodPerPortion =
        matchedFood &&
        portionVal > 0 &&
        matchedFood.measurementType !== 'grams' &&
        Math.abs(matchedCalories * portionVal - logCalories) < 0.5 &&
        Math.abs(matchedProtein * portionVal - logProtein) < 0.5 &&
        Math.abs(matchedCarbs * portionVal - logCarbs) < 0.5 &&
        Math.abs(matchedFats * portionVal - logFats) < 0.5;

      if (matchesFoodPerPortion) {
        return {
          foodId: matchedFood.id,
          foodName: log.foodName || matchedFood.name,
          measurementType: matchedFood.measurementType,
          servingSize: toSafeNum(matchedFood.servingSize) > 0 ? toSafeNum(matchedFood.servingSize) : 1,
          servingUnit: matchedFood.servingUnit || 'g',
          serving: log.serving || matchedFood.serving || '',
          amount: portionVal,
          calories: logCalories / portionVal,
          protein: logProtein / portionVal,
          carbs: logCarbs / portionVal,
          fats: logFats / portionVal,
        };
      }

      if (matchedFood && matchedFood.measurementType === 'grams') {
        const baseSize = toSafeNum(matchedFood.servingSize) > 0 ? toSafeNum(matchedFood.servingSize) : 100;
        const parsedGrams = parseFloat(String(log.serving || ''));
        if (Number.isFinite(parsedGrams) && parsedGrams > 0) {
          const multiplier = parsedGrams / baseSize;
          if (
            multiplier > 0 &&
            Math.abs(matchedCalories * multiplier - logCalories) < 0.5 &&
            Math.abs(matchedProtein * multiplier - logProtein) < 0.5 &&
            Math.abs(matchedCarbs * multiplier - logCarbs) < 0.5 &&
            Math.abs(matchedFats * multiplier - logFats) < 0.5
          ) {
            return {
              foodId: matchedFood.id,
              foodName: log.foodName || matchedFood.name,
              measurementType: 'grams',
              servingSize: baseSize,
              servingUnit: matchedFood.servingUnit || 'g',
              serving: log.serving || matchedFood.serving || '',
              amount: parsedGrams,
              calories: logCalories / multiplier,
              protein: logProtein / multiplier,
              carbs: logCarbs / multiplier,
              fats: logFats / multiplier,
            };
          }
        }
      }

      return {
        foodId: log.foodId || `log_${log.id}`,
        foodName: log.foodName,
        measurementType: 'serving',
        servingSize: 1,
        servingUnit: 'serving',
        serving: log.serving || '1 serving',
        amount: 1,
        calories: logCalories,
        protein: logProtein,
        carbs: logCarbs,
        fats: logFats,
      };
    });
    const defaultMealType = section.id === 'other' ? 'snack' : section.id;
    setEditingTemplate(null);
    setSaveMealModal({ open: true, source: 'section', items, defaultMealType });
    setSaveMealName(`${MEAL_LABEL_BY_ID[defaultMealType] || 'Meal'} Meal`);
    setSaveMealMealType(defaultMealType);
    setSaveMealError('');
  };

  const handleSaveMealFromBatch = () => {
    if (!selectedEntries.length) return;
    const items = selectedEntries.slice(0, MAX_TEMPLATE_ITEMS).map((item) => {
      const food = item.food;
      return {
        foodId: food.id,
        foodName: food.name,
        measurementType: food.measurementType || 'serving',
        servingSize: toSafeNum(food.servingSize) > 0 ? toSafeNum(food.servingSize) : 1,
        servingUnit: food.servingUnit || 'g',
        serving: food.serving || getMeasurementLabel(food),
        amount: Number(item.amount) > 0 ? Number(item.amount) : 1,
        calories: toSafeNum(food.calories),
        protein: toSafeNum(food.protein),
        carbs: toSafeNum(food.carbs),
        fats: toSafeNum(food.fats),
      };
    });
    const defaultMealType = normalizeMealType(activeMealSlot) || 'snack';
    setEditingTemplate(null);
    setSaveMealModal({ open: true, source: 'batch', items, defaultMealType });
    setSaveMealName(`${MEAL_LABEL_BY_ID[defaultMealType] || 'Meal'} Meal`);
    setSaveMealMealType(defaultMealType);
    setSaveMealError('');
  };

  const handleSaveMealSubmit = (e) => {
    e.preventDefault();
    const cleaned = saveMealName.replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length > MEAL_TEMPLATE_NAME_MAX) {
      setSaveMealError(`Meal name must be 1-${MEAL_TEMPLATE_NAME_MAX} characters`);
      return;
    }
    if (!/[\p{L}\p{N}]/u.test(cleaned)) {
      setSaveMealError('Meal name must contain at least one letter or digit');
      return;
    }
    const items = saveMealModal.items.slice(0, MAX_TEMPLATE_ITEMS);
    if (!items.length) {
      setSaveMealError('Add at least one food to save a meal');
      return;
    }
    const defaultMealType = normalizeMealType(saveMealMealType) || 'snack';
    templateWriteRef.current = true;
    if (editingTemplate) {
      setMealTemplates((prev) =>
        prev.map((tpl) =>
          tpl.id === editingTemplate.id
            ? { ...tpl, name: cleaned, defaultMealType }
            : tpl
        )
      );
      toast.success('Meal template updated');
    } else {
      const nextTemplate = {
        id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name: cleaned,
        defaultMealType,
        items,
        createdAt: Date.now(),
      };
      setMealTemplates((prev) => [nextTemplate, ...prev].slice(0, MAX_MEAL_TEMPLATES));
      toast.success('Meal saved to Meals');
    }
    setSaveMealModal({ open: false, source: null, items: [], defaultMealType: 'breakfast' });
    setEditingTemplate(null);
    setSaveMealError('');
  };

  const handleCloseSaveMealModal = () => {
    setSaveMealModal({ open: false, source: null, items: [], defaultMealType: 'breakfast' });
    setEditingTemplate(null);
    setSaveMealError('');
  };

  const handleEditTemplate = (template) => {
    setEditingTemplate(template);
    setSaveMealModal({
      open: true,
      source: 'template',
      items: template.items,
      defaultMealType: template.defaultMealType,
    });
    setSaveMealName(template.name);
    setSaveMealMealType(template.defaultMealType || 'snack');
    setSaveMealError('');
  };

  const handleLogTemplate = (template) => {
    const defaultMealType = normalizeMealType(template.defaultMealType) || getDefaultMealSlot();
    setActiveMealSlot(defaultMealType);
    setSelectedItems(() => {
      const next = {};
      template.items.slice(0, MAX_TEMPLATE_ITEMS).forEach((entry) => {
        const existingFood = allFoodsById.get(entry.foodId);
        const expected = getTemplateItemMacros(entry);
        const existingMatches =
          existingFood &&
          (() => {
            const computed = computeLogEntry(existingFood, entry.amount);
            return (
              Math.abs(computed.calories - expected.calories) < 0.5 &&
              Math.abs(computed.protein - expected.protein) < 0.5 &&
              Math.abs(computed.carbs - expected.carbs) < 0.5 &&
              Math.abs(computed.fats - expected.fats) < 0.5
            );
          })();
        const baseFood = existingMatches
          ? { ...existingFood }
          : {
              id: entry.foodId,
              name: entry.foodName,
              measurementType: entry.measurementType || 'serving',
              servingSize: toSafeNum(entry.servingSize) > 0 ? toSafeNum(entry.servingSize) : 1,
              servingUnit: entry.servingUnit || 'g',
              serving: entry.serving || '1 serving',
              calories: toSafeNum(entry.calories),
              protein: toSafeNum(entry.protein),
              carbs: toSafeNum(entry.carbs),
              fats: toSafeNum(entry.fats),
              category: 'Other',
              isCustom: false,
              isTemplateSnapshot: true,
            };
        next[entry.foodId] = {
          food: baseFood,
          amount: String(toSafeNum(entry.amount) > 0 ? toSafeNum(entry.amount) : 1),
          mealType: defaultMealType,
          error: '',
        };
      });
      return next;
    });
    setShowBatchModal(true);
  };

  const handleDeleteTemplateClick = (template) => {
    setDeleteTemplateModal({ open: true, templateId: template.id, name: template.name });
  };

  const handleDeleteTemplateConfirm = () => {
    if (!deleteTemplateModal.templateId) return;
    templateWriteRef.current = true;
    setMealTemplates((prev) => prev.filter((tpl) => tpl.id !== deleteTemplateModal.templateId));
    setDeleteTemplateModal({ open: false, templateId: null, name: '' });
    toast.success('Meal template deleted');
  };

  const handleDeleteTemplateCancel = () => {
    setDeleteTemplateModal({ open: false, templateId: null, name: '' });
  };

  const buildCopyPayload = (log, targetDate, fallbackMealType = null) => ({
    userId: currentUserId,
    date: targetDate,
    foodId: log.foodId,
    foodName: log.foodName,
    portion: log.portion,
    serving: log.serving,
    calories: log.calories,
    protein: log.protein,
    carbs: log.carbs,
    fats: log.fats,
    mealType: normalizeMealType(log.mealType) || fallbackMealType,
  });

  const executeCopyLogs = async (entries, targetDate, labelSuffix = '', lookupLockHeld = false) => {
    if ((!lookupLockHeld && copying) || !entries.length) return;
    setCopying(true);
    try {
      const results = await Promise.allSettled(
        entries.map((log) => saveFoodLog(buildCopyPayload(log, targetDate)))
      );
      const succeeded = results.filter((result) => result.status === 'fulfilled').length;
      const failed = results.length - succeeded;
      if (failed === 0) {
        toast.success(
          `Copied ${succeeded} ${succeeded === 1 ? 'item' : 'items'} to ${labelSuffix || 'Today'}`
        );
      } else if (succeeded > 0) {
        toast.error(`Copied ${succeeded} of ${results.length} items. ${failed} failed.`);
      } else {
        toast.error('Failed to copy items');
      }
      await refreshAfterLogChange();
    } catch {
      toast.error('Failed to copy items');
      console.error('Failed to copy food logs');
    } finally {
      setCopying(false);
    }
  };

  const handleCopyYesterdayClick = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const yesterdayLogs = await getFoodLogs(currentUserId, yesterdayYMD);
      if (!Array.isArray(yesterdayLogs) || yesterdayLogs.length === 0) {
        toast('No foods logged yesterday.');
        return;
      }
      setCopyModal({ open: true, mode: 'yesterday', logs: yesterdayLogs, payload: null });
    } catch {
      toast.error('Failed to load yesterday\u2019s foods');
    } finally {
      setCopying(false);
    }
  };

  const handleCopyDayToTodayClick = () => {
    if (!logs.length || copying) return;
    setCopyModal({ open: true, mode: 'day', logs, payload: null });
  };

  const handleCopyMealToTodayClick = async (section) => {
    if (!section?.items?.length || copying) return;
    const payload = section.items;
    try {
      setCopying(true);
      const todayLogs = await getFoodLogs(currentUserId, todayYMD);
      const targetMealType = section.id === 'other' ? null : normalizeMealType(section.id);
      const hasExisting = Array.isArray(todayLogs) && todayLogs.some((log) => {
        const logMeal = normalizeMealType(log.mealType);
        if (targetMealType === null) return logMeal === null;
        return logMeal === targetMealType;
      });
      if (hasExisting) {
        setCopyModal({
          open: true,
          mode: 'meal',
          logs: payload,
          payload: { sectionId: section.id, label: section.label },
        });
        return;
      }
      // The lookup already holds the guard; pass that state through so the
      // immediate copy is not mistaken for a second submission.
      await executeCopyLogs(payload, todayYMD, `Today's ${section.label}`, true);
    } catch {
      toast.error('Failed to check today\u2019s logs');
    } finally {
      setCopying(false);
    }
  };

  const handleCopyConfirm = async () => {
    const { mode, logs: sourceLogs, payload } = copyModal;
    setCopyModal({ open: false, mode: null, logs: [], payload: null });
    if (mode === 'yesterday') {
      await executeCopyLogs(sourceLogs, todayYMD, 'Today');
    } else if (mode === 'day') {
      await executeCopyLogs(sourceLogs, todayYMD, 'Today');
    } else if (mode === 'meal' && payload) {
      await executeCopyLogs(sourceLogs, todayYMD, `Today's ${payload.label}`);
    }
  };

  const handleCopyCancel = () => {
    if (copying) return;
    setCopyModal({ open: false, mode: null, logs: [], payload: null });
  };

  const handleClearDayClick = () => {
    if (!logs.length || deleting || copying) return;
    setClearDayModal({ open: true });
  };

  const handleClearDayConfirm = async () => {
    if (deleting || !logs.length) return;
    setDeleting(true);
    try {
      const results = await Promise.allSettled(logs.map((log) => deleteFoodLog(log.id)));
      const failed = results.filter((result) => result.status === 'rejected').length;
      const succeeded = results.length - failed;
      if (failed === 0) {
        toast.success(`Cleared ${succeeded} ${succeeded === 1 ? 'item' : 'items'} from ${selectedDateLabel}`);
      } else {
        toast.error(`Deleted ${succeeded} of ${results.length}. ${failed} failed.`);
      }
      setClearDayModal({ open: false });
      await refreshAfterLogChange();
    } catch {
      toast.error('Failed to clear day');
      console.error('Failed to clear food logs');
    } finally {
      setDeleting(false);
    }
  };

  const handleClearDayCancel = () => {
    if (deleting) return;
    setClearDayModal({ open: false });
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
      await refreshAfterLogChange();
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
    const open = showBatchModal || showCreateModal || saveMealModal.open || copyModal.open || clearDayModal.open || deleteTemplateModal.open;
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const handleEscape = (event) => {
      if (event.key !== 'Escape' || saving) return;
      if (saveMealModal.open) {
        handleCloseSaveMealModal();
        return;
      }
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
  }, [
    showBatchModal,
    showCreateModal,
    saveMealModal.open,
    copyModal.open,
    clearDayModal.open,
    deleteTemplateModal.open,
    saving,
  ]);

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
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="inline-flex items-stretch rounded-xl border border-border-subtle bg-surface shadow-sm">
              <button
                type="button"
                onClick={() => setSelectedDate((prev) => shiftLocalYMD(prev, -1))}
                aria-label="Previous day"
                title="Previous day"
                className="inline-flex items-center justify-center rounded-l-xl px-2 py-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <HiOutlineChevronLeft size={16} aria-hidden="true" />
              </button>
              <DatePicker
                value={selectedDate}
                maxDate={todayYMD}
                ariaLabel="Select food log date"
                onChange={(next) => setSelectedDate(next > todayYMD ? todayYMD : next)}
                className="min-w-[10.5rem]"
                triggerClassName="w-full border-x border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium tabular-nums text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                triggerContentClassName="justify-center"
                triggerDateFormat="numeric"
              />
              <button
                type="button"
                onClick={() => setSelectedDate((prev) => {
                  const next = shiftLocalYMD(prev, 1);
                  return next > todayYMD ? todayYMD : next;
                })}
                disabled={isToday}
                aria-label="Next day"
                title="Next day"
                className="inline-flex items-center justify-center rounded-r-xl px-2 py-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <HiOutlineChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            {!isToday ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayYMD)}
                  className="inline-flex items-center rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  Back to Today
                </button>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-border bg-warning-subtle px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                  <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                  Backfill: {selectedDateLabel}
                </span>
              </>
            ) : null}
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
            <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              {isToday ? "Today's Totals" : `${selectedDateLabel} Totals`} <HelpTip term="dailyTarget" />
            </h2>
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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-text-primary">
                {isToday ? "Today's Foods" : 'Foods Logged'}
              </h2>
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                {logs.length}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isToday ? (
                <button
                  type="button"
                  onClick={handleCopyYesterdayClick}
                  disabled={copying || deleting}
                  aria-label="Copy yesterday's foods to today"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <HiOutlineDuplicate size={14} aria-hidden="true" />
                  Copy Yesterday
                </button>
              ) : logs.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={handleCopyDayToTodayClick}
                    disabled={copying || deleting}
                    aria-label={`Copy all ${logs.length} logs from ${selectedDateLabel} to today`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <HiOutlineDuplicate size={14} aria-hidden="true" />
                    Copy Day to Today
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDayClick}
                    disabled={copying || deleting}
                    aria-label={`Clear all logs for ${selectedDateLabel}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-surface px-2.5 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger-subtle disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <HiOutlineTrash size={14} aria-hidden="true" />
                    Clear Day
                  </button>
                </>
              ) : null}
            </div>
          </div>
          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 gap-2 text-text-muted">
              <HiOutlineX className="h-6 w-6" aria-hidden="true" />
              <p className="text-sm">
                {isToday ? 'No foods logged today. Add some below!' : 'No foods logged on this day'}
              </p>
              {!isToday ? (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayYMD)}
                  className="inline-flex items-center rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  Back to Today
                </button>
              ) : null}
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
                        {section.items.length > 0 ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveMealFromSection(section)}
                              className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                              aria-label={`Save ${section.label} as a meal template`}
                            >
                              <HiOutlineBookmark size={12} aria-hidden="true" />
                              <span className="hidden sm:inline">Save as Meal</span>
                              <span className="sm:hidden">Save</span>
                            </button>
                            {!isToday ? (
                              <button
                                type="button"
                                onClick={() => handleCopyMealToTodayClick(section)}
                                disabled={copying || deleting}
                                className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label={`Copy ${section.label} to today`}
                              >
                                <HiOutlineDuplicate size={12} aria-hidden="true" />
                                <span className="hidden sm:inline">Copy to Today</span>
                                <span className="sm:hidden">Copy</span>
                              </button>
                            ) : null}
                          </>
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
              <h2 className="text-lg font-semibold text-text-primary">{isMealsView ? 'Saved Meals' : 'Add Food'}</h2>
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                {paginatedCount} shown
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
              <div className="flex max-w-full flex-wrap gap-1 rounded-lg border border-border-subtle bg-surface-muted p-1">
                {[
                  { id: 'all', label: 'All Foods' },
                  { id: 'recent', label: 'Recent' },
                  { id: 'favorites', label: `Favorites (${favoriteIds.length})` },
                  { id: 'custom', label: `Custom (${customFoods.length})` },
                  { id: 'meals', label: `Meals (${mealTemplates.length})` },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={sourceFilter === option.id}
                    onClick={() => setSourceFilter(option.id)}
                    className={`shrink-0 whitespace-nowrap leading-normal rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 ${
                      sourceFilter === option.id
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {!isMealsView ? (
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
            ) : null}
          </div>

          {isMealsView ? (
            <div className="grid gap-3 md:grid-cols-2">
              {paginatedTemplates.map((template) => {
                const templateTotals = getTemplateTotals(template.items);
                const summary = template.items.map((item) => item.foodName).join(', ');
                return (
                  <div
                    key={template.id}
                    className="min-w-0 rounded-xl border border-border-subtle bg-surface-muted/70 p-4 transition-colors hover:border-border-default"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold text-text-primary [overflow-wrap:anywhere]">
                          {template.name}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="inline-flex rounded-full border border-accent/30 bg-accent-subtle px-2 py-0.5 text-[11px] font-semibold text-accent">
                            {MEAL_LABEL_BY_ID[template.defaultMealType] || 'Snacks'}
                          </span>
                          <span className="text-xs tabular-nums text-text-muted">
                            {template.items.length} {template.items.length === 1 ? 'item' : 'items'}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${template.name}`}
                          onClick={() => handleEditTemplate(template)}
                          className="rounded-lg border border-border-default bg-surface p-1.5 text-text-secondary transition-colors hover:border-accent hover:text-accent"
                          title="Edit meal template"
                        >
                          <HiOutlinePencil size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${template.name}`}
                          onClick={() => handleDeleteTemplateClick(template)}
                          className="rounded-lg border border-border-default bg-surface p-1.5 text-text-secondary transition-colors hover:border-red-500 hover:text-red-600"
                          title="Delete meal template"
                        >
                          <HiOutlineTrash size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 line-clamp-1 break-words text-xs text-text-muted [overflow-wrap:anywhere]">
                      {summary}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                      <span className="font-semibold text-text-primary">{formatNumber(templateTotals.calories)} kcal</span>
                      <span className="text-text-secondary">P {templateTotals.protein.toFixed(1)}g</span>
                      <span className="text-text-secondary">C {templateTotals.carbs.toFixed(1)}g</span>
                      <span className="text-text-secondary">F {templateTotals.fats.toFixed(1)}g</span>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLogTemplate(template)}
                        aria-label={`Log meal ${template.name}`}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
                      >
                        <UtensilsCrossed size={13} aria-hidden="true" />
                        Log Meal
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {paginatedFoods.map((food) => {
              const isSelected = Boolean(selectedItems[food.id]);
              const isFavorite = favoriteIdSet.has(food.id);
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
                      aria-pressed={isFavorite}
                      aria-label={`${isFavorite ? 'Remove' : 'Add'} ${food.name} ${isFavorite ? 'from' : 'to'} favorites`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFavorite(food.id);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      className={`p-2 rounded-lg border transition-colors ${
                        isFavorite
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20'
                          : 'border-border-default bg-surface text-text-muted hover:border-amber-500/40 hover:text-amber-500'
                      }`}
                      title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    >
                      {isFavorite ? <HiStar size={18} aria-hidden="true" /> : <HiOutlineStar size={18} aria-hidden="true" />}
                    </button>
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
          )}

          {paginatedCount > ITEMS_PER_PAGE ? (
            <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-text-muted tabular-nums">
                Showing {pageStart}–{pageEnd} of {paginatedCount}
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

          {paginatedCount === 0 ? (
            <div className="mt-4 flex flex-col items-center gap-2 text-text-muted">
              <p className="text-sm text-center">
                {emptySourceMessage && !searchTerm ? emptySourceMessage : 'No foods found'}
              </p>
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
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-text-primary tabular-nums">
                  {selectedCount} {selectedCount === 1 ? 'food' : 'foods'} selected
                </p>
                {!isToday ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-subtle px-2 py-0.5 text-[11px] font-semibold tabular-nums text-warning">
                    <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                    Logging to {selectedDateLabel}
                  </span>
                ) : null}
              </div>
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
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <p className="text-xs text-text-muted tabular-nums">{selectedCount} {selectedCount === 1 ? 'food' : 'foods'} selected</p>
                  {!isToday ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-subtle px-2 py-0.5 text-[11px] font-semibold tabular-nums text-warning">
                      <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                      Logging to {selectedDateLabel}
                    </span>
                  ) : null}
                </div>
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

                <button
                  type="button"
                  onClick={handleSaveMealFromBatch}
                  disabled={saving || !selectedCount}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border-default bg-surface px-4 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <HiOutlineBookmark size={15} aria-hidden="true" />
                  Save as Meal
                </button>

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

      {saveMealModal.open && typeof document !== 'undefined' ? createPortal((
        <div
          className="fixed inset-0 z-[350] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-meal-title"
          onClick={handleCloseSaveMealModal}
        >
          <div
            className="bg-surface rounded-2xl border border-border-subtle shadow-2xl my-auto w-full max-w-md max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-muted/50 px-5 py-4">
              <div className="min-w-0">
                <h2 id="save-meal-title" className="text-lg font-bold text-text-primary">
                  {editingTemplate ? 'Edit Meal Template' : 'Save as Meal'}
                </h2>
                <p className="text-xs text-text-muted tabular-nums">
                  {saveMealModal.items.length} {saveMealModal.items.length === 1 ? 'item' : 'items'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close save meal modal"
                onClick={handleCloseSaveMealModal}
                className="shrink-0 rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
              >
                <HiOutlineX size={20} />
              </button>
            </div>

            <form noValidate onSubmit={handleSaveMealSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                <div>
                  <label htmlFor="meal-template-name" className="mb-1 block text-sm text-text-secondary">
                    Meal name *
                  </label>
                  <input
                    id="meal-template-name"
                    type="text"
                    maxLength={MEAL_TEMPLATE_NAME_MAX}
                    value={saveMealName}
                    onChange={(e) => {
                      const cleaned = stripControlChars(e.target.value).slice(0, MEAL_TEMPLATE_NAME_MAX);
                      setSaveMealName(cleaned);
                      setSaveMealError('');
                    }}
                    placeholder="e.g., High Protein Breakfast"
                    aria-invalid={Boolean(saveMealError)}
                    aria-describedby={saveMealError ? 'meal-template-name-error' : undefined}
                    className="w-full rounded-lg border border-border-default bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/15"
                  />
                  {saveMealError ? (
                    <p id="meal-template-name-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {saveMealError}
                    </p>
                  ) : null}
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-text-muted">
                    Default meal slot
                  </p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Default meal slot">
                    {MEAL_SLOTS.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        aria-pressed={saveMealMealType === slot.id}
                        onClick={() => setSaveMealMealType(slot.id)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          saveMealMealType === slot.id
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'border border-border-subtle bg-surface text-text-secondary hover:border-accent hover:text-accent'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-border-subtle bg-surface-muted/50 p-3">
                  <ul className="space-y-1.5">
                    {saveMealModal.items.map((item, index) => (
                      <li key={`${item.foodId}-${index}`} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 flex-1 break-words text-text-primary [overflow-wrap:anywhere]">{item.foodName}</span>
                        <span className="shrink-0 tabular-nums text-text-muted">
                          {formatNumber(getTemplateItemMacros(item).calories)} kcal
                        </span>
                      </li>
                    ))}
                  </ul>
                  {(() => {
                    const previewTotals = getTemplateTotals(saveMealModal.items);
                    return (
                      <div className="mt-2.5 border-t border-border-subtle pt-2 text-xs tabular-nums">
                        <p className="font-semibold text-text-primary">
                          Total: {formatNumber(previewTotals.calories)} kcal
                        </p>
                        <p className="mt-0.5 text-text-secondary">
                          P {previewTotals.protein.toFixed(1)}g · C {previewTotals.carbs.toFixed(1)}g · F {previewTotals.fats.toFixed(1)}g
                        </p>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="flex gap-3 border-t border-border-subtle bg-surface-muted/40 px-5 py-4">
                <button
                  type="button"
                  onClick={handleCloseSaveMealModal}
                  className="flex-1 rounded-xl border border-border-default bg-surface py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:bg-surface-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
                >
                  {editingTemplate ? 'Update Meal' : 'Save Meal'}
                </button>
              </div>
            </form>
          </div>
        </div>
        ),
        document.body
      ) : null}

      <ConfirmModal
        isOpen={copyModal.open}
        onClose={handleCopyCancel}
        onConfirm={handleCopyConfirm}
        title={
          copyModal.mode === 'yesterday'
            ? 'Copy Yesterday\u2019s Foods'
            : copyModal.mode === 'meal'
              ? `Copy ${copyModal.payload?.label || 'Meal'} to Today`
              : 'Copy Day to Today'
        }
        message={(() => {
          const sourceLogs = copyModal.logs || [];
          const total = sourceLogs.reduce((sum, log) => sum + toSafeNum(log.calories), 0);
          const countLabel = `${sourceLogs.length} ${sourceLogs.length === 1 ? 'item' : 'items'}`;
          if (copyModal.mode === 'yesterday') {
            return `Copy ${countLabel} (${formatNumber(total)} kcal) from yesterday into Today?${
              logs.length > 0 ? ' This will append to today\u2019s existing logs.' : ''
            }`;
          }
          if (copyModal.mode === 'meal') {
            return `Copy ${countLabel} (${formatNumber(total)} kcal) from ${selectedDateLabel} into Today\u2019s ${copyModal.payload?.label || 'meal'}? This will append to today\u2019s existing logs.`;
          }
          return `Copy ${countLabel} (${formatNumber(total)} kcal) from ${selectedDateLabel} to Today?`;
        })()}
        loading={copying}
        confirmLabel="Copy"
        loadingLabel="Copying..."
      />

      <ConfirmModal
        isOpen={clearDayModal.open}
        onClose={handleClearDayCancel}
        onConfirm={handleClearDayConfirm}
        title="Clear Day"
        message={`Delete all ${logs.length} food ${logs.length === 1 ? 'log' : 'logs'} from ${selectedDateLabel}? This cannot be undone.`}
        loading={deleting}
        confirmLabel="Clear Day"
        loadingLabel="Clearing..."
      />

      <ConfirmModal
        isOpen={deleteTemplateModal.open}
        onClose={handleDeleteTemplateCancel}
        onConfirm={handleDeleteTemplateConfirm}
        title="Delete Meal Template"
        message={`Delete "${deleteTemplateModal.name}" from your saved meals? This cannot be undone.`}
        loading={false}
        confirmLabel="Delete"
      />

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
