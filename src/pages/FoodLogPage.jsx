import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { getFoodLogs, saveFoodLog, deleteFoodLog, getCustomFoods, createCustomFood, updateCustomFood, deleteCustomFood } from '../services/firestoreService';
import { FOOD_DATABASE, FOOD_CATEGORIES } from '../utils/foodDatabase';
import { formatNumber, todayString } from '../utils/formatters';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineSearch, HiOutlineX, HiOutlinePencil } from 'react-icons/hi';

const MEASUREMENT_TYPES = [
  { value: 'grams', label: 'Grams (g)' },
  { value: 'serving', label: 'Serving' },
  { value: 'piece', label: 'Piece' },
];

const FOOD_CATEGORY_OPTIONS = [...FOOD_CATEGORIES.filter((category) => category !== 'All'), 'Other'];

const resolveCategoryLabel = (category) => {
  const rawCategory = (category || '').trim();
  if (!rawCategory || rawCategory.toLowerCase() === 'all') return 'Other';

  const matched = FOOD_CATEGORY_OPTIONS.find(
    (option) => option.toLowerCase() === rawCategory.toLowerCase()
  );

  return matched || 'Other';
};

export default function FoodLogPage() {
  const { user } = useAuth();
  const { activeUserId } = useActiveUser();
  const [logs, setLogs] = useState([]);
  const [customFoods, setCustomFoods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedFood, setSelectedFood] = useState(null);
  const [amount, setAmount] = useState('1');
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

  const currentUserId = activeUserId || user?.uid;

  const fetchLogs = async () => {
    try {
      const [logsData, customFoodsData] = await Promise.all([
        getFoodLogs(currentUserId, todayString()),
        getCustomFoods(user?.uid || currentUserId), // Use main user's ID for custom foods
      ]);
      setLogs(logsData);
      setCustomFoods(customFoodsData);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUserId) fetchLogs();
  }, [currentUserId]);

  // Combine default and custom foods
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
    return matchesSearch && matchesCategory;
  });

  const handleAddClick = (food) => {
    setSelectedFood(food);
    setAmount('1');
    setShowAddModal(true);
  };

  const handleCloseModal = () => {
    setShowAddModal(false);
    setSelectedFood(null);
    setAmount('1');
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
    setShowCreateModal(true);
  };

  const handleEditFood = (food) => {
    setEditingFood(food);
    setCreateForm({
      name: food.name,
      category: resolveCategoryLabel(food.category),
      measurementType: food.measurementType || 'grams',
      servingSize: food.servingSize?.toString() || '100',
      servingUnit: food.servingUnit || 'g',
      calories: food.calories.toString(),
      protein: food.protein.toString(),
      carbs: food.carbs.toString(),
      fats: food.fats.toString(),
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
      // Set default servingSize based on measurementType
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
  };

  const handleCreateFood = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim()) return toast.error('Food name is required');
    if (!createForm.calories || !createForm.protein || !createForm.carbs || !createForm.fats) {
      return toast.error('All macro fields are required');
    }

    setSaving(true);
    try {
      const servingSize = Number(createForm.servingSize) || 1;
      const servingLabel = createForm.measurementType === 'grams'
        ? `${servingSize}g`
        : createForm.measurementType === 'piece'
        ? servingSize === 1 ? '1 piece' : `${servingSize} pieces`
        : `1 serving (${servingSize}${createForm.servingUnit})`;

      const foodData = {
        name: createForm.name,
        category: resolveCategoryLabel(createForm.category),
        measurementType: createForm.measurementType,
        servingSize,
        servingUnit: createForm.servingUnit,
        serving: servingLabel,
        calories: Number(createForm.calories),
        protein: Number(createForm.protein),
        carbs: Number(createForm.carbs),
        fats: Number(createForm.fats),
      };

      if (editingFood) {
        // Update existing food
        await updateCustomFood(editingFood.id, foodData);
        toast.success('Food updated!');
      } else {
        // Create new food
        await createCustomFood(user?.uid || currentUserId, foodData);
        toast.success('Custom food created!');
      }
      
      handleCloseCreateModal();
      await fetchLogs();
    } catch (err) {
      toast.error(editingFood ? 'Failed to update food' : 'Failed to create food');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFood = async () => {
    if (!selectedFood || !amount || Number(amount) <= 0) {
      return toast.error('Enter a valid amount');
    }

    setSaving(true);
    try {
      const inputVal = Number(amount);
      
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
          : `${multiplier} servings`;
      }

      await saveFoodLog({
        userId: currentUserId,
        date: todayString(),
        foodId: selectedFood.id,
        foodName: selectedFood.name,
        portion: portionVal,
        serving: servingLabel,
        calories: selectedFood.calories * multiplier,
        protein: selectedFood.protein * multiplier,
        carbs: selectedFood.carbs * multiplier,
        fats: selectedFood.fats * multiplier,
      });
      toast.success('Food logged!');
      handleCloseModal();
      await fetchLogs();
    } catch (err) {
      toast.error('Failed to log food');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (log) => {
    setDeleteModal({ open: true, logId: log.id, foodName: log.foodName });
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await deleteFoodLog(deleteModal.logId);
      toast.success('Food log deleted!');
      setDeleteModal({ open: false, logId: null, foodName: '' });
      await fetchLogs();
    } catch (err) {
      toast.error('Failed to delete');
      console.error(err);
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
    setDeleting(true);
    try {
      await deleteCustomFood(deleteFoodModal.foodId);
      toast.success('Food deleted!');
      setDeleteFoodModal({ open: false, foodId: null, foodName: '' });
      await fetchLogs();
    } catch (err) {
      toast.error('Failed to delete food');
      console.error(err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteFoodCancel = () => {
    setDeleteFoodModal({ open: false, foodId: null, foodName: '' });
  };

  // Calculate totals
  const totals = logs.reduce(
    (acc, log) => ({
      calories: acc.calories + (log.calories || 0),
      protein: acc.protein + (log.protein || 0),
      carbs: acc.carbs + (log.carbs || 0),
      fats: acc.fats + (log.fats || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Food Logger</h1>
        <p className="text-slate-600 text-sm mt-1">Track your daily food intake and macros</p>
      </div>

      {/* Today's Summary */}
      <div className="bg-gradient-to-br from-red-100 to-rose-100 rounded-2xl p-6 ring-1 ring-red-200">
        <h2 className="text-lg font-semibold mb-4">Today's Totals</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <p className="text-sm text-slate-600">Calories</p>
            <p className="text-2xl font-bold text-red-700">{formatNumber(totals.calories)}</p>
            <p className="text-xs text-slate-500">kcal</p>
          </div>
          <div>
            <p className="text-sm text-slate-600">Protein</p>
            <p className="text-2xl font-bold text-red-600">{totals.protein.toFixed(1)}</p>
            <p className="text-xs text-slate-500">grams</p>
          </div>
          <div>
            <p className="text-sm text-slate-600">Carbs</p>
            <p className="text-2xl font-bold text-rose-600">{totals.carbs.toFixed(1)}</p>
            <p className="text-xs text-slate-500">grams</p>
          </div>
          <div>
            <p className="text-sm text-slate-600">Fats</p>
            <p className="text-2xl font-bold text-red-600">{totals.fats.toFixed(1)}</p>
            <p className="text-xs text-slate-500">grams</p>
          </div>
        </div>
      </div>

      {/* Today's Food Logs */}
      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <h2 className="text-lg font-semibold mb-4">Today's Foods</h2>
        {logs.length === 0 ? (
          <p className="text-center text-slate-500 py-8">No foods logged today. Add some below!</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-600 border-b border-red-100">
                <tr>
                  <th className="pb-3 pr-4">Food</th>
                  <th className="pb-3 pr-4">Portion</th>
                  <th className="pb-3 pr-4">Calories</th>
                  <th className="pb-3 pr-4">Protein</th>
                  <th className="pb-3 pr-4">Carbs</th>
                  <th className="pb-3 pr-4">Fats</th>
                  <th className="pb-3 pr-4">Action</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className="border-b border-red-100/50">
                    <td className="py-3 pr-4 font-medium">{log.foodName}</td>
                    <td className="py-3 pr-4 text-slate-600">
                      {log.portion}× {log.serving}
                    </td>
                    <td className="py-3 pr-4">{formatNumber(log.calories)} kcal</td>
                    <td className="py-3 pr-4">{log.protein.toFixed(1)}g</td>
                    <td className="py-3 pr-4">{log.carbs.toFixed(1)}g</td>
                    <td className="py-3 pr-4">{log.fats.toFixed(1)}g</td>
                    <td className="py-3 pr-4">
                      <button
                        onClick={() => handleDeleteClick(log)}
                        className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                        title="Delete"
                      >
                        <HiOutlineTrash size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Food Database */}
      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100 overflow-hidden">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">Add Food</h2>
          <button
            onClick={handleCreateClick}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-800 sm:w-auto"
          >
            <HiOutlinePlus size={18} />
            Create Custom Food
          </button>
        </div>

        {/* Search and Filter */}
        <div className="space-y-4 mb-6">
          {/* Search */}
          <div className="relative">
            <HiOutlineSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={20} />
            <input
              type="text"
              placeholder="Search foods..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
            />
          </div>

          {/* Category Filter */}
          <div className="flex gap-2 overflow-x-auto pb-2">
            {FOOD_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? 'bg-red-700 text-white'
                    : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Food List */}
        <div className="grid gap-3 md:grid-cols-2">
          {filteredFoods.map((food) => (
            <div
              key={food.id}
              className="group rounded-lg bg-rose-50 p-4 transition-colors hover:bg-rose-100 min-w-0 overflow-hidden"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex-1 min-w-0">
                  <div className="mb-1 flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="min-w-0 flex-1 break-words font-semibold">{food.name}</h3>
                    {food.isCustom && (
                      <span className="px-2 py-0.5 rounded text-xs bg-red-700/20 text-red-600 whitespace-nowrap">
                        {resolveCategoryLabel(food.category)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mb-2">{food.serving}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span className="text-red-700">{food.calories} kcal</span>
                    <span className="text-red-600">P: {food.protein}g</span>
                    <span className="text-rose-600">C: {food.carbs}g</span>
                    <span className="text-red-600">F: {food.fats}g</span>
                  </div>
                </div>
                <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto sm:flex-nowrap sm:flex-shrink-0">
                  <button
                    onClick={() => handleAddClick(food)}
                    className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                    title="Add food"
                  >
                    <HiOutlinePlus size={18} />
                  </button>
                  {food.isCustom && (
                    <>
                      <button
                        onClick={() => handleEditFood(food)}
                        className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                        title="Edit food"
                      >
                        <HiOutlinePencil size={18} />
                      </button>
                      <button
                        onClick={() => handleDeleteFoodClick(food)}
                        className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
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

        {filteredFoods.length === 0 && (
          <p className="text-center text-slate-500 py-8">No foods found</p>
        )}
      </div>

      {/* Add Food Modal */}
      {showAddModal && selectedFood && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-red-900/20 backdrop-blur-sm p-4" onClick={handleCloseModal}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full mx-4 ring-1 ring-red-100 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold">Add {selectedFood.name}</h2>
              <button
                onClick={handleCloseModal}
                className="p-2 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-red-800 transition-colors"
              >
                <HiOutlineX size={24} />
              </button>
            </div>

            <div className="space-y-4">
              {/* Serving Info */}
              <div className="bg-rose-50 rounded-lg p-4">
                <p className="text-sm text-slate-600 mb-2">Per {selectedFood.serving}</p>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-slate-500">Calories</p>
                    <p className="font-semibold">{selectedFood.calories} kcal</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Protein</p>
                    <p className="font-semibold">{selectedFood.protein}g</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Carbs</p>
                    <p className="font-semibold">{selectedFood.carbs}g</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Fats</p>
                    <p className="font-semibold">{selectedFood.fats}g</p>
                  </div>
                </div>
              </div>

              {/* Measurement Type Display */}
              <div className="bg-red-100 rounded-lg p-3 border border-red-200">
                <p className="text-xs text-slate-600 mb-1">Measurement Type</p>
                <p className="text-sm font-semibold text-red-700 capitalize">
                  {selectedFood.measurementType === 'grams' ? '⚖️ Per Gram' : 
                   selectedFood.measurementType === 'piece' ? '🍪 Per Piece' : 
                   '📦 Per Serving'}
                </p>
              </div>

              {/* Portion Input */}
              <div>
                <label className="block text-sm text-slate-600 mb-2">
                  {selectedFood.measurementType === 'grams' ? 'How many grams?' : 
                   selectedFood.measurementType === 'piece' ? 'How many pieces?' : 
                   'How many servings?'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d*$/.test(val)) {
                      setAmount(val);
                    }
                  }}
                  className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                  placeholder="1"
                />
              </div>

              {/* Total Calculation */}
              {amount && Number(amount) > 0 && (
                <div className="bg-red-100 rounded-lg p-4 ring-1 ring-red-200">
                  <p className="text-sm text-slate-600 mb-2">
                    Total for {amount}
                    {selectedFood.measurementType === 'grams' ? 'g' : 
                     selectedFood.measurementType === 'piece' ? (Number(amount) === 1 ? ' piece' : ' pieces') : 
                     (Number(amount) === 1 ? ' serving' : ' servings')}
                  </p>  
                  <div className="grid grid-cols-4 gap-2 text-sm">
                    <div>
                      <p className="text-slate-500">Cal</p>
                      <p className="font-bold text-red-700">{formatNumber(selectedFood.calories * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount)))}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">P</p>
                      <p className="font-bold text-red-600">{(selectedFood.protein * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount))).toFixed(1)}g</p>
                    </div>
                    <div>
                      <p className="text-slate-500">C</p>
                      <p className="font-bold text-rose-600">{(selectedFood.carbs * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount))).toFixed(1)}g</p>
                    </div>
                    <div>
                      <p className="text-slate-500">F</p>
                      <p className="font-bold text-red-600">{(selectedFood.fats * (selectedFood.measurementType === 'grams' ? Number(amount) / 100 : Number(amount))).toFixed(1)}g</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Buttons */}
              <div className="flex gap-3 pt-2">
                <button
                  onClick={handleCloseModal}
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-slate-700 font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveFood}
                  disabled={saving || !amount || Number(amount) <= 0}
                  className="flex-1 py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {saving ? 'Adding…' : 'Add Food'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Custom Food Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-red-900/20 backdrop-blur-sm p-4" onClick={handleCloseCreateModal}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full mx-4 ring-1 ring-red-100 shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold">{editingFood ? 'Edit Food' : 'Create Custom Food'}</h2>
              <button
                onClick={handleCloseCreateModal}
                className="p-2 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-red-800 transition-colors"
              >
                <HiOutlineX size={24} />
              </button>
            </div>

            <form onSubmit={handleCreateFood} className="space-y-4">
              {/* Food Name */}
              <div>
                <label className="block text-sm text-slate-600 mb-2">Food Name *</label>
                <input
                  type="text"
                  value={createForm.name}
                  onChange={(e) => handleCreateFormChange('name', e.target.value)}
                  className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                  placeholder="e.g., Grilled Salmon"
                  required
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-sm text-slate-600 mb-2">Category</label>
                <select
                  value={createForm.category}
                  onChange={(e) => handleCreateFormChange('category', e.target.value)}
                  className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                >
                  {FOOD_CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              {/* Measurement Type */}
              <div>
                <label className="block text-sm text-slate-600 mb-2">Measured By</label>
                <select
                  value={createForm.measurementType}
                  onChange={(e) => handleCreateFormChange('measurementType', e.target.value)}
                  className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                >
                  {MEASUREMENT_TYPES.map(type => (
                    <option key={type.value} value={type.value}>{type.label}</option>
                  ))}
                </select>
              </div>

              {/* Serving Size */}
              {createForm.measurementType === 'serving' && (
                <div>
                  <label className="block text-sm text-slate-600 mb-2">Serving Size</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={createForm.servingSize}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleCreateFormChange('servingSize', val);
                        }
                      }}
                      className="flex-1 px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                      placeholder="100"
                    />
                    <input
                      type="text"
                      value={createForm.servingUnit}
                      onChange={(e) => handleCreateFormChange('servingUnit', e.target.value)}
                      className="w-20 px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                      placeholder="g"
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">e.g., 100g, 1 cup, 30ml</p>
                </div>
              )}

              {/* Macros per serving */}
              <div className="bg-rose-50 rounded-lg p-4">
                <p className="text-sm text-slate-600 mb-3">
                  Nutritional values per{' '}
                  {createForm.measurementType === 'grams' ? `${createForm.servingSize || '100'}g` :
                   createForm.measurementType === 'piece' ? '1 piece' :
                   '1 serving'}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Calories *</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={createForm.calories}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleCreateFormChange('calories', val);
                        }
                      }}
                      className="w-full px-3 py-2 rounded bg-white border border-red-200 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                      placeholder="0"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Protein (g) *</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={createForm.protein}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleCreateFormChange('protein', val);
                        }
                      }}
                      className="w-full px-3 py-2 rounded bg-white border border-red-200 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                      placeholder="0"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Carbs (g) *</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={createForm.carbs}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleCreateFormChange('carbs', val);
                        }
                      }}
                      className="w-full px-3 py-2 rounded bg-white border border-red-200 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                      placeholder="0"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Fats (g) *</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={createForm.fats}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleCreateFormChange('fats', val);
                        }
                      }}
                      className="w-full px-3 py-2 rounded bg-white border border-red-200 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                      placeholder="0"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Buttons */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCloseCreateModal}
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-slate-700 font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {saving ? (editingFood ? 'Updating…' : 'Creating…') : (editingFood ? 'Update Food' : 'Create Food')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Food Log Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Food Log"
        message={`Are you sure you want to delete ${deleteModal.foodName}? This action cannot be undone.`}
        loading={deleting}
      />

      {/* Delete Custom Food Confirmation Modal */}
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



