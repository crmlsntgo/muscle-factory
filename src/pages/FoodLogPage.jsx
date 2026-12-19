import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useTheme } from '../context/useTheme';
import { getFoodLogs, saveFoodLog, deleteFoodLog, getCustomFoods, createCustomFood, updateCustomFood, deleteCustomFood } from '../services/firestoreService';
import { FOOD_DATABASE, FOOD_CATEGORIES } from '../utils/foodDatabase';
import { formatNumber, todayString } from '../utils/formatters';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { createPortal } from 'react-dom';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineSearch, HiOutlineX, HiOutlinePencil } from 'react-icons/hi';
import { Scale, Cookie, Package } from 'lucide-react';
import { motion as Motion, useReducedMotion } from 'motion/react';

const MEASUREMENT_TYPES = [
  { value: 'grams', label: 'Grams (g)' },
  { value: 'serving', label: 'Serving' },
  { value: 'piece', label: 'Piece' },
];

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
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [selectedFood, setSelectedFood] = useState(null);
  const [amount, setAmount] = useState('1');
  const [amountError, setAmountError] = useState('');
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
  const mountedRef = useRef(true);

  const currentUserId = activeUserId || user?.uid;
  const isDark = theme === 'dark';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchLogs = async () => {
    if (!mountedRef.current) return;
    try {
      const [logsData, customFoodsData] = await Promise.all([
        getFoodLogs(currentUserId, todayString()),
        getCustomFoods(user?.uid || currentUserId),
      ]);
      if (!mountedRef.current) return;
      setLogs(logsData);
      setCustomFoods(customFoodsData);
    } catch {
      console.error('Failed to load food logs');
      if (mountedRef.current) toast.error('Failed to load data');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUserId) {
      setLoading(true);
      fetchLogs();
    }
  }, [currentUserId]);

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

  const handleAddClick = (food) => {
    setSelectedFood(food);
    setAmount(food.measurementType === 'grams' ? '100' : '1');
    setAmountError('');
    setShowAddModal(true);
  };

  const handleCloseModal = () => {
    setShowAddModal(false);
    setSelectedFood(null);
    setAmount('1');
    setAmountError('');
  };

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

  const handleSaveFood = async () => {
    if (saving) return;
    if (!selectedFood) return;

    const amountNum = Number(amount);
    if (!amount || amount === '.' || !Number.isFinite(amountNum) || amountNum <= 0) {
      setAmountError('Enter a valid amount');
      return;
    }
    if (amountNum < FOOD_LIMITS.amount.min || amountNum > FOOD_LIMITS.amount.max) {
      setAmountError(`Amount must be between ${FOOD_LIMITS.amount.min} and ${FOOD_LIMITS.amount.max}`);
      return;
    }
    setAmountError('');

    setSaving(true);
    try {
      const inputVal = amountNum;

      let multiplier;
      let servingLabel;
      let portionVal;

      if (selectedFood.measurementType === 'grams') {
        const ratio = inputVal / 100;
        multiplier = ratio;
        servingLabel = `${inputVal}g`;
        portionVal = 1;
      } else {
        multiplier = inputVal;
        portionVal = multiplier;
        servingLabel = selectedFood.measurementType === 'piece'
          ? multiplier === 1 ? '1 piece' : `${multiplier} pieces`
          : multiplier === 1 ? '1 serving' : `${multiplier} servings`;
      }

      await saveFoodLog({
        userId: currentUserId,
        date: todayString(),
        foodId: selectedFood.id,
        foodName: selectedFood.name,
        portion: portionVal,
        serving: servingLabel,
        calories: toSafeNum(selectedFood.calories) * multiplier,
        protein: toSafeNum(selectedFood.protein) * multiplier,
        carbs: toSafeNum(selectedFood.carbs) * multiplier,
        fats: toSafeNum(selectedFood.fats) * multiplier,
      });
      toast.success('Food logged!');
      handleCloseModal();
      await fetchLogs();
    } catch {
      toast.error('Failed to log food');
      console.error('Failed to log food');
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
    ? { protein: '#ef4444', carbs: '#e2e8f0', fats: '#f59e0b' }
    : { protein: '#dc2626', carbs: '#1e293b', fats: '#d97706' };

  const macroCalTotal = totals.protein * 4 + totals.carbs * 4 + totals.fats * 9;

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
    const open = showAddModal || showCreateModal;
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const handleEscape = (event) => {
      if (event.key !== 'Escape' || saving) return;
      if (showAddModal) {
        setShowAddModal(false);
        setSelectedFood(null);
        setAmount('1');
        setAmountError('');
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
  }, [showAddModal, showCreateModal, saving]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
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
            <h2 className="text-lg font-semibold text-text-primary">Today's Totals</h2>
            <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
              {logs.length} {logs.length === 1 ? 'item' : 'items'} logged
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="relative overflow-hidden rounded-xl border border-red-500/30 bg-surface-muted p-4">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
              <p className="text-text-muted text-xs">Calories</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text-primary">{formatNumber(totals.calories)}</p>
              <p className="text-xs text-text-muted tabular-nums">kcal</p>
            </div>
            <div className="bg-surface-muted rounded-xl border border-border-subtle p-4">
              <p className="text-text-muted text-xs flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.protein }} aria-hidden="true" />
                Protein
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{toSafeNum(totals.protein).toFixed(1)}g</p>
              <p className="text-xs text-text-muted tabular-nums">grams</p>
            </div>
            <div className="bg-surface-muted rounded-xl border border-border-subtle p-4">
              <p className="text-text-muted text-xs flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.carbs }} aria-hidden="true" />
                Carbs
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{toSafeNum(totals.carbs).toFixed(1)}g</p>
              <p className="text-xs text-text-muted tabular-nums">grams</p>
            </div>
            <div className="bg-surface-muted rounded-xl border border-border-subtle p-4">
              <p className="text-text-muted text-xs flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.fats }} aria-hidden="true" />
                Fats
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{toSafeNum(totals.fats).toFixed(1)}g</p>
              <p className="text-xs text-text-muted tabular-nums">grams</p>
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
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                  <tr>
                    <th className="px-4 py-3.5 whitespace-nowrap text-left">Food</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center">Portion</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Calories</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Protein</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Carbs</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Fats</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-border-subtle/50 hover:bg-surface-muted/50">
                      <td className="px-4 py-3.5 whitespace-nowrap text-left font-medium text-text-primary break-words">{log.foodName}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">
                        {toSafeNum(log.portion) === 1 ? normalizeServingDisplay(log.serving) : `${log.portion}× ${normalizeServingDisplay(log.serving)}`}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums font-semibold text-accent">{formatNumber(toSafeNum(log.calories))} kcal</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{toSafeNum(log.protein).toFixed(1)}g</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{toSafeNum(log.carbs).toFixed(1)}g</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{toSafeNum(log.fats).toFixed(1)}g</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center">
                          <button
                            type="button"
                            aria-label={`Delete ${log.foodName}`}
                            onClick={() => handleDeleteClick(log)}
                            className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-red-500 hover:text-red-600"
                            title="Delete"
                          >
                            <HiOutlineTrash size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.12)}>
        <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm overflow-visible">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Add Food</h2>
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                {filteredFoods.length} shown
              </span>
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
            {filteredFoods.map((food) => (
              <div
                key={food.id}
                className="group rounded-xl bg-surface-muted/70 border border-border-subtle p-4 min-w-0 overflow-hidden transition-colors hover:border-border-default"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="mb-1 flex min-w-0 flex-wrap items-center gap-2">
                      <h3 className="min-w-0 flex-1 break-words font-semibold text-text-primary">{food.name}</h3>
                      <span className="px-2 py-0.5 rounded text-xs bg-surface-muted text-text-secondary border border-border-subtle whitespace-nowrap">
                        {resolveCategoryLabel(food.category)}
                      </span>
                      {food.isCustom ? (
                        <span className="px-2 py-0.5 rounded text-xs border border-red-500/30 text-red-600 whitespace-nowrap">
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
                      aria-label={`Add ${food.name}`}
                      onClick={() => handleAddClick(food)}
                      className="p-2 rounded-lg bg-red-600/10 text-red-600 border border-red-500/30 transition-colors hover:bg-red-600 hover:text-white"
                      title="Add food"
                    >
                      <HiOutlinePlus size={18} />
                    </button>
                    {food.isCustom && (
                      <>
                        <button
                          type="button"
                          aria-label={`Edit ${food.name}`}
                          onClick={() => handleEditFood(food)}
                          className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                          title="Edit food"
                        >
                          <HiOutlinePencil size={18} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${food.name}`}
                          onClick={() => handleDeleteFoodClick(food)}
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
            ))}
          </div>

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

      {showAddModal && selectedFood && typeof document !== 'undefined' ? createPortal((
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-food-title"
          onClick={() => {
            if (!saving) handleCloseModal();
          }}
        >
          <div
            className="bg-surface rounded-2xl p-6 max-w-md w-full mx-4 border border-border-subtle shadow-2xl my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 id="add-food-title" className="text-xl font-bold text-text-primary">Add {selectedFood.name}</h2>
              <button
                type="button"
                aria-label="Close add food modal"
                onClick={handleCloseModal}
                disabled={saving}
                className="p-2 rounded-lg hover:bg-surface-muted text-text-secondary hover:text-text-primary transition-colors"
              >
                <HiOutlineX size={24} />
              </button>
            </div>

            <form noValidate onSubmit={(e) => { e.preventDefault(); handleSaveFood(); }} className="space-y-4">
              <div className="bg-surface-muted rounded-lg border border-border-subtle p-4">
                <p className="text-sm text-text-secondary mb-2 tabular-nums">Per {selectedFood.serving || ''}</p>
                <div className="grid grid-cols-2 gap-3 text-sm tabular-nums">
                  <div>
                    <p className="text-text-muted">Calories</p>
                    <p className="font-semibold text-text-primary">{toSafeNum(selectedFood.calories)} kcal</p>
                  </div>
                  <div>
                    <p className="text-text-muted">Protein</p>
                    <p className="font-semibold text-text-primary">{toSafeNum(selectedFood.protein)}g</p>
                  </div>
                  <div>
                    <p className="text-text-muted">Carbs</p>
                    <p className="font-semibold text-text-primary">{toSafeNum(selectedFood.carbs)}g</p>
                  </div>
                  <div>
                    <p className="text-text-muted">Fats</p>
                    <p className="font-semibold text-text-primary">{toSafeNum(selectedFood.fats)}g</p>
                  </div>
                </div>
              </div>

              <div className="bg-surface-muted rounded-lg border border-border-subtle p-3">
                <p className="text-xs text-text-muted mb-1">Measurement Type</p>
                <p className="text-sm font-semibold text-accent capitalize flex items-center gap-1.5">
                  {selectedFood.measurementType === 'grams' ? (
                    <>
                      <Scale size={16} aria-hidden="true" />
                      Per Gram
                    </>
                  ) : selectedFood.measurementType === 'piece' ? (
                    <>
                      <Cookie size={16} aria-hidden="true" />
                      Per Piece
                    </>
                  ) : (
                    <>
                      <Package size={16} aria-hidden="true" />
                      Per Serving
                    </>
                  )}
                </p>
              </div>

              <div>
                <label className="block text-sm text-text-secondary mb-2" htmlFor="add-amount">
                  {selectedFood.measurementType === 'grams' ? 'How many grams?' :
                   selectedFood.measurementType === 'piece' ? 'How many pieces?' :
                   'How many servings?'}
                </label>
                <input
                  id="add-amount"
                  type="text"
                  inputMode="decimal"
                  maxLength={8}
                  autoFocus
                  value={amount}
                  onChange={(e) => {
                    const cleaned = sanitizeDecimal(e.target.value, 8);
                    setAmount(cleaned);
                    setAmountError('');
                  }}
                  aria-invalid={Boolean(amountError)}
                  aria-describedby={amountError ? 'add-amount-error' : undefined}
                  className="w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                  placeholder="1"
                />
                {amountError ? (
                  <p id="add-amount-error" role="alert" className="mt-1.5 text-xs text-red-400">{amountError}</p>
                ) : null}
              </div>

              {amount && Number(amount) > 0 ? (
                <div className="bg-surface-muted rounded-lg border border-red-500/30 p-4 relative overflow-hidden">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
                  <p className="text-sm text-text-secondary mb-2 tabular-nums">
                    Total for {amount}
                    {selectedFood.measurementType === 'grams' ? 'g' :
                     selectedFood.measurementType === 'piece' ? (Number(amount) === 1 ? ' piece' : ' pieces') :
                     (Number(amount) === 1 ? ' serving' : ' servings')}
                  </p>
                  <div className="grid grid-cols-4 gap-2 text-sm tabular-nums">
                    <div>
                      <p className="text-text-muted">Cal</p>
                      <p className="font-bold text-text-primary">{formatNumber(toSafeNum(selectedFood.calories) * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount)))}</p>
                    </div>
                    <div>
                      <p className="text-text-muted">P</p>
                      <p className="font-bold text-text-primary">{(toSafeNum(selectedFood.protein) * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount))).toFixed(1)}g</p>
                    </div>
                    <div>
                      <p className="text-text-muted">C</p>
                      <p className="font-bold text-text-primary">{(toSafeNum(selectedFood.carbs) * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount))).toFixed(1)}g</p>
                    </div>
                    <div>
                      <p className="text-text-muted">F</p>
                      <p className="font-bold text-text-primary">{(toSafeNum(selectedFood.fats) * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount))).toFixed(1)}g</p>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-60 disabled:cursor-not-allowed text-text-secondary font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !amount || Number(amount) <= 0}
                  className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold transition-colors"
                >
                  {saving ? 'Adding…' : 'Add Food'}
                </button>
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
                    <span className={`tabular-nums text-[11px] ${createForm.name.length === FOOD_LIMITS.name.max ? 'text-red-400' : 'text-text-muted'}`}>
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
                  <p id="food-name-error" role="alert" className="mt-1.5 text-xs text-red-400">{createErrors.name}</p>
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
                    <p id="food-serving-size-error" role="alert" className="mt-1.5 text-xs text-red-400">{createErrors.servingSize}</p>
                  ) : null}
                  {createErrors.servingUnit ? (
                    <p id="food-serving-unit-error" role="alert" className="mt-1.5 text-xs text-red-400">{createErrors.servingUnit}</p>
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
                      <p id="food-calories-error" role="alert" className="mt-1 text-xs text-red-400">{createErrors.calories}</p>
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
                      <p id="food-protein-error" role="alert" className="mt-1 text-xs text-red-400">{createErrors.protein}</p>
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
                      <p id="food-carbs-error" role="alert" className="mt-1 text-xs text-red-400">{createErrors.carbs}</p>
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
                      <p id="food-fats-error" role="alert" className="mt-1 text-xs text-red-400">{createErrors.fats}</p>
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
