import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { calculateAll } from '../utils/calculators';

const DEFAULT_CACHE_KEY = 'fitcalc_inputs';

const defaultInputs = {
  weight: 70,
  weightUnit: 'kg',
  height: 170,
  heightUnit: 'cm',
  age: 25,
  gender: 'male',
  activityLevel: 'moderate',
  goal: 'maintain',
};

export function useCalculations(options = {}) {
  const {
    cacheKey = DEFAULT_CACHE_KEY,
    persist = true,
  } = options;

  const readInputs = () => {
    if (!persist || !cacheKey) return defaultInputs;

    try {
      const cached = localStorage.getItem(cacheKey);
      return cached ? JSON.parse(cached) : defaultInputs;
    } catch {
      return defaultInputs;
    }
  };

  const [inputs, setInputs] = useState(readInputs);
  const prevCacheKeyRef = useRef(cacheKey);

  useEffect(() => {
    setInputs(readInputs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const results = useMemo(() => calculateAll(inputs), [inputs]);

  // Recalculate whenever inputs change
  useEffect(() => {
    if (!persist || !cacheKey) return;
    if (prevCacheKeyRef.current !== cacheKey) {
      prevCacheKeyRef.current = cacheKey;
      return;
    }
    localStorage.setItem(cacheKey, JSON.stringify(inputs));
  }, [inputs, cacheKey, persist]);

  const updateInput = useCallback((key, value) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
  }, []);

  const setAllInputs = useCallback((newInputs) => {
    setInputs((prev) => ({ ...prev, ...newInputs }));
  }, []);

  return { inputs, results, updateInput, setAllInputs };
}
