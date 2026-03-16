import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { INITIAL_LISTS } from '../mockData'; // Mantenemos la lista inicial por ahora

export function useSupabaseData() {
  const [categories, setCategories] = useState([]);
  const [supermarkets, setSupermarkets] = useState([]);
  const [products, setProducts] = useState([]);
  const [prices, setPrices] = useState({});
  const [exchangeRate, setExchangeRate] = useState(36.50);
  const [loading, setLoading] = useState(true);

  async function fetchData() {
    try {
      setLoading(true);

      // 1. Fetch Categories (ensure 'all' is always first)
      const { data: catData } = await supabase.from('categories').select('*');
      if (catData) {
        const sorted = [...catData].sort((a, b) => {
          if (a.id === 'all') return -1;
          if (b.id === 'all') return 1;
          return (a.name || '').localeCompare(b.name || '', 'es');
        });
        setCategories(sorted);
      }

      // 2. Fetch Supermarkets
      const { data: supData } = await supabase.from('supermarkets').select('*');
      if (supData) setSupermarkets(supData);

      // 3. Fetch Products
      const { data: prodData } = await supabase.from('products').select('*');
      if (prodData) setProducts(prodData);

      // 4. Fetch Prices and build the MOCK_PRICES structure
      const { data: priceData } = await supabase.from('prices').select('*');
      if (priceData) {
        const priceMap = {};
        priceData.forEach(p => {
           if (!priceMap[p.product_id]) priceMap[p.product_id] = {};
           priceMap[p.product_id][p.supermarket_id] = parseFloat(p.price_usd);
        });
        setPrices(priceMap);
      }

      // 5. Fetch Exchange Rate
      const { data: settingsData } = await supabase.from('system_settings').select('*').order('updated_at', { ascending: false }).limit(1);
      if (settingsData && settingsData.length > 0) {
        setExchangeRate(parseFloat(settingsData[0].bcv_usd_rate));
      }

    } catch (error) {
      console.error("Error fetching from Supabase:", error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  return { categories, supermarkets, products, prices, exchangeRate, loading, refreshData: fetchData };
}
