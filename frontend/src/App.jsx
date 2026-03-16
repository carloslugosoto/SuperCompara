import React, { useState, useMemo, useEffect, useCallback } from 'react';
import './index.css';
import { INITIAL_LISTS } from './mockData'; 
import { useSupabaseData } from './hooks/useSupabaseData';
import { useAuth } from './hooks/useAuth';
import { supabase } from './supabaseClient';
import AuthView from './components/AuthView';



function App() {
  const { user, loading: authLoading } = useAuth();
  const { categories: CATEGORIES, supermarkets: SUPERMARKETS, products: PRODUCTS, prices: MOCK_PRICES, exchangeRate: EXCHANGE_RATE, loading: dataLoading, refreshData } = useSupabaseData();
  const [currency, setCurrency] = useState('VES');
  const [lists, setLists] = useState([]);

  // Callback ref: se ejecuta exactamente cuando el elemento aparece en el DOM
  const catScrollRef = useCallback((el) => {
    if (!el) return;
    let isDown = false, startX = 0, startScrollLeft = 0;
    el.addEventListener('mousedown', (e) => {
      isDown = true;
      el.classList.add('dragging');
      startX = e.pageX - el.getBoundingClientRect().left;
      startScrollLeft = el.scrollLeft;
    });
    el.addEventListener('mouseleave', () => { isDown = false; el.classList.remove('dragging'); });
    el.addEventListener('mouseup',    () => { isDown = false; el.classList.remove('dragging'); });
    el.addEventListener('mousemove',  (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - el.getBoundingClientRect().left;
      el.scrollLeft = startScrollLeft - (x - startX) * 1.5;
    });
  }, []);
  const [fetchingLists, setFetchingLists] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Fetch Lists from Supabase
  useEffect(() => {
    if (user) {
      fetchUserLists();
    } else {
      setLists(INITIAL_LISTS); // Fallback to mock for demo if no user (though AuthView should prevent this)
    }
  }, [user]);

  const fetchUserLists = async () => {
    try {
      setFetchingLists(true);
      const { data, error } = await supabase
        .from('shopping_lists')
        .select(`
          id,
          name,
          shopping_list_items (
            product_id,
            quantity
          )
        `)
        .eq('user_id', user.id);

      if (error) throw error;

      // Transform to local format
      const transformedLists = data.map(list => ({
        id: list.id,
        name: list.name,
        items: list.shopping_list_items.map(item => ({
          productId: item.product_id,
          quantity: item.quantity
        }))
      }));

      setLists(transformedLists);
    } catch (err) {
      console.error("Error fetching lists:", err);
      setLists(INITIAL_LISTS);
    } finally {
      setFetchingLists(false);
    }
  };
  
  // Vistas: "home" | "list_detail" | "catalogue" | "simulation" | "store_mode"
  const [view, setView] = useState("home"); 
  const [activeListId, setActiveListId] = useState(null);
  
  // Filtros de Catálogo
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Creación de Nuevo Producto (Crowdsourcing Libre)
  const [showNewProductForm, setShowNewProductForm] = useState(false);
  const [newProduct, setNewProduct] = useState({ name: '', brand: '', category_id: 'viveres', size: '' });
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);

  // Productos filtrados (soporta 'category' del mock Y 'category_id' de Supabase)
  const filteredProducts = (PRODUCTS || []).filter(p => {
    const catField = p.category_id || p.category || '';
    const matchCategory = activeCategory === "all" || catField === activeCategory;
    const q = searchQuery.toLowerCase();
    const matchSearch = !q || (p.name || '').toLowerCase().includes(q) || (p.brand || '').toLowerCase().includes(q);
    return matchCategory && matchSearch;
  });
  
  // Notificaciones Toast
  const [toastMessage, setToastMessage] = useState(null);

  // Estado del Simulador
  const [simulationResults, setSimulationResults] = useState([]);
  const [isSimulating, setIsSimulating] = useState(false);

  // Estado del Modo Tienda
  const [storeModeItems, setStoreModeItems] = useState([]);
  const [winningSupermarket, setWinningSupermarket] = useState(null);
  const [activeTab, setActiveTab] = useState('PENDIENTES'); // Para Modo Tienda
  const [flashing, setFlashing] = useState(false); // Para Modo Tienda

  const toggleCurrency = () => setCurrency(currency === 'USD' ? 'VES' : 'USD');

  const formatPrice = (priceUsd) => {
    const val = parseFloat(priceUsd);
    if (isNaN(val)) return currency === 'USD' ? '$0.00' : 'Bs. 0.00';
    
    return currency === 'USD' 
      ? `$${val.toFixed(2)}` 
      : `Bs. ${(val * EXCHANGE_RATE).toFixed(2)}`;
  };

  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(''), 3000);
  };

  // Genera un placeholder con las 2 primeras letras del producto
  const getProductInitials = (name = '') => name.trim().split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();

  // --- LÓGICA DE LISTAS ---

  const createNewList = async () => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    const name = prompt("Nombre de la nueva lista:", "Mi Lista de Compras");
    if (!name) return;

    try {
      const { data, error } = await supabase
        .from('shopping_lists')
        .insert([{ user_id: user.id, name }])
        .select()
        .single();

      if (error) throw error;

      const newList = { 
        id: data.id, 
        name: data.name, 
        createdAt: new Date(data.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }),
        items: [] 
      };
      setLists(prev => [newList, ...prev]);
      setActiveListId(data.id);
      setView('list_detail');
      showToast("Lista creada en la nube ☁️");
    } catch (err) {
      console.error("Error creating list:", err);
      showToast("Error al crear la lista.");
    }
  };

  const openList = (id) => {
    setActiveListId(id);
    setView("list_detail");
  };

  const deleteList = async (id, e) => {
    e.stopPropagation();
    if (!confirm("¿Seguro que deseas eliminar esta lista permanentemente?")) return;
    
    try {
      const { error } = await supabase
        .from('shopping_lists')
        .delete()
        .eq('id', id);
      
      if (error) throw error;

      setLists(prev => prev.filter(l => l.id !== id));
      if (activeListId === id) {
        setActiveListId(null);
        setView("home");
      }
      showToast("Lista eliminada.");
    } catch (err) {
      console.error("Error deleting list:", err);
      showToast("Error al eliminar la lista.");
    }
  };

  // Añade un producto a la lista ACTIVA
  const addProductToList = async (product) => {
    if (!activeListId || !user) return;

    try {
      const activeList = lists.find(l => l.id === activeListId);
      const existingItem = activeList.items.find(i => i.productId === product.id);

      if (existingItem) {
        const newQty = (parseFloat(existingItem.quantity) || 0) + 1;
        const { error } = await supabase
          .from('shopping_list_items')
          .update({ quantity: newQty })
          .eq('list_id', activeListId)
          .eq('product_id', product.id);
        
        if (error) throw error;

        setLists(prevLists => prevLists.map(list => {
          if (list.id === activeListId) {
            return { ...list, items: list.items.map(i => i.productId === product.id ? { ...i, quantity: newQty } : i) };
          }
          return list;
        }));
      } else {
        const { error } = await supabase
          .from('shopping_list_items')
          .insert([{ list_id: activeListId, product_id: product.id, quantity: 1 }]);
        
        if (error) throw error;

        setLists(prevLists => prevLists.map(list => {
          if (list.id === activeListId) {
            return { ...list, items: [...list.items, { productId: product.id, quantity: 1 }] };
          }
          return list;
        }));
      }
      
      showToast(`✓ ${product.name} añadido a la lista`);
    } catch (err) {
      console.error("Error adding product:", err);
      showToast("Error al añadir producto.");
    }
  };

  // Actualiza la cantidad en el estado global
  const handleQuantityCommit = async (listId, productId, newQtyStr) => {
    let parsedQty = parseFloat(newQtyStr);
    if (isNaN(parsedQty) || parsedQty < 0.1) parsedQty = 0.1;

    try {
      const { error } = await supabase
        .from('shopping_list_items')
        .update({ quantity: parsedQty })
        .eq('list_id', listId)
        .eq('product_id', productId);
      
      if (error) throw error;

      setLists(prevLists => prevLists.map(list => {
        if (list.id === listId) {
          return { 
            ...list, 
            items: list.items.map(i => i.productId === productId ? { ...i, quantity: parsedQty } : i)
          };
        }
        return list;
      }));
    } catch (err) {
      console.error("Error committing quantity:", err);
    }
  };

  // Permite escribir decimales intermedios como "0." sin romper la UI
  const handleQuantityInput = (listId, productId, rawString) => {
    setLists(prevLists => prevLists.map(list => {
      if (list.id === listId) {
         return {
           ...list,
           items: list.items.map(i => {
             if (i.productId === productId) {
               return { ...i, quantity: rawString }; // String temporal
             }
             return i;
           })
         }
      }
      return list;
    }))
  }

  const removeProductFromList = async (listId, productId) => {
    try {
      const { error } = await supabase
        .from('shopping_list_items')
        .delete()
        .eq('list_id', listId)
        .eq('product_id', productId);
      
      if (error) throw error;

      setLists(prevLists => prevLists.map(list => {
        if (list.id === listId) {
          return { ...list, items: list.items.filter(i => i.productId !== productId) };
        }
        return list;
      }));
      showToast("Producto eliminado de la lista.");
    } catch (err) {
      console.error("Error removing product:", err);
    }
  };

  // --- SIMULADOR RESULTADOS (RPC Supabase) ---
  const activeList = lists.find(l => l.id === activeListId);

  const runSimulation = async () => {
    if (!activeList || activeList.items.length === 0) return;
    
    setIsSimulating(true);
    setView('simulation'); // Navigate immediately to show loading

    try {
      // Prepared array for RPC: [{ product_id: uuid, qty: numeric }]
      const cartPayload = activeList.items.map(item => ({
        product_id: item.productId,
        qty: item.quantity
      }));

      const { data, error } = await supabase.rpc('simulate_cart', { cart_items: cartPayload });
      
      if (error) throw error;
      
      // Map RPC data back to expected structure (camelCase)
      const mappedResults = data.map(market => ({
        id: market.supermarket_id,
        name: market.supermarket_name,
        color: market.supermarket_color,
        zone: market.supermarket_zone,
        totalUsd: parseFloat(market.total_usd),
        missingItemsCount: parseInt(market.missing_items_count)
      }));

      setSimulationResults(mappedResults);

    } catch(e) {
      console.error("Simulation RPC Error", e);
      showToast("Error ejecutando simulador en la base de datos.");
    } finally {
      setIsSimulating(false);
    }
  };

  // --- MODO TIENDA (CROWDSOURCING) ---
  const startStoreMode = (market) => {
    setWinningSupermarket(market);
    
    // Preparar ítems para el modo tienda basados en la lista activa
    const preparedItems = activeList.items.map(listItem => {
      const productDef = PRODUCTS.find(p => p.id === listItem.productId);
      if (!productDef) return null;
      
      const suggestedPrice = MOCK_PRICES[listItem.productId]?.[market.id] || 0;
      
      return {
        id: `store-item-${productDef.id}`,
        productId: productDef.id,
        name: productDef.name,
        brand: productDef.brand,
        quantity: listItem.quantity,
        suggestedPriceUsd: suggestedPrice,
        priceUsd: suggestedPrice, // Precio actual (editable)
        checked: false,         // Estado del checkbox
        image: productDef.image
      };
    }).filter(Boolean);

    setStoreModeItems(preparedItems);
    setActiveTab('PENDIENTES');
    setView('store_mode');
  };

  const handleToggleStoreItem = (itemId) => {
    setStoreModeItems(prev => prev.map(i => i.id === itemId ? { ...i, checked: !i.checked } : i));
  };

  const handleEditPrice = async (itemId, newPriceUsd) => {
    // 1. Update local state
    setStoreModeItems(prev => prev.map(i => i.id === itemId ? { ...i, priceUsd: newPriceUsd } : i));
    
    setFlashing(true);
    setTimeout(() => setFlashing(false), 800);

    // 2. Submit Crowdsourcing Report to Supabase
    const item = storeModeItems.find(i => i.id === itemId);
    if(item && winningSupermarket) {
        try {
           // A. Report to community audit log
           await supabase.from('community_reports').insert([{
              product_id: item.productId,
              supermarket_id: winningSupermarket.id,
              suggested_price_usd: newPriceUsd
           }]);

           // B. Update the MASTER price table for immediate effect in simulation
           await supabase.from('prices').upsert({
              product_id: item.productId,
              supermarket_id: winningSupermarket.id,
              price_usd: newPriceUsd
           }, { onConflict: 'product_id, supermarket_id' });

           // C. Refresh local data state from server
           await refreshData();

           showToast(`¡Precio verificado y reportado a la comunidad! 📉`);
        } catch(e) {
           console.error("No se pudo enviar reporte", e);
           showToast("Error al guardar el nuevo precio.");
        }
    }
  };

  const handleCreateProduct = async () => {
    if (!newProduct.name || !newProduct.category_id) {
      showToast("Nombre y Categoría son obligatorios.");
      return;
    }
    
    setIsCreatingProduct(true);
    try {
      const { data, error } = await supabase.from('products').insert([{
        name: newProduct.name.trim(),
        brand: newProduct.brand.trim() || 'Genérico',
        category_id: newProduct.category_id,
        size: newProduct.size.trim() || 'Unidad',
        image_url: '' // Empty for now, generic icon will be used
      }]).select().single();

      if (error) throw error;

      showToast(`¡Producto "${data.name}" añadido al catálogo global! 🌍`);
      
      // Limpiar formulario y cerrar
      setNewProduct({ name: '', brand: '', category_id: 'viveres', size: '' });
      setShowNewProductForm(false);
      setSearchQuery(''); // Limpiar la caja de búsqueda para que se vea el catálogo
      
      // Refrescar el catálogo desde Supabase
      await refreshData();
      
    } catch (e) {
      console.error("Error creando producto:", e);
      showToast("Hubo un error añadiendo el producto.");
    } finally {
      setIsCreatingProduct(false);
    }
  };

  // --- RENDERS DE VISTAS ---

  const renderHome = () => (
    <div className="view-fade-in">
      <h1 className="welcome-title">Mis Compras</h1>
      <p className="section-subtitle">Gestiona tus listas y descubre dónde comprar más barato hoy.</p>
      
      <div className="grid-list">
        {lists.map(list => (
          <div key={list.id} className="list-card neu-card" onClick={() => openList(list.id)}>
            <div className="list-icon">🧾</div>
            <div className="list-info" style={{flex: 1}}>
              <h2>{list.name}</h2>
              <p>{list.items.length} productos • {list.createdAt}</p>
            </div>
            <button className="remove-btn" onClick={(e) => deleteList(list.id, e)}>🗑️</button>
            <div style={{fontSize: '24px', opacity: 0.5, marginLeft: '10px'}}>›</div>
          </div>
        ))}
        
        {/* Botón Flotante para Crear Lista */}
        <button className="fab" aria-label="Crear nueva lista" onClick={createNewList}>
          +
        </button>
      </div>
    </div>
  );

  const renderListDetail = () => {
    if(!activeList) return null;

    // Calcular valor total estimado de la lista
    const listTotalUsd = activeList.items.reduce((acc, item) => {
       const basePrices = Object.values(MOCK_PRICES[item.productId] || {});
       const avgPrice = basePrices.length > 0 ? basePrices.reduce((a,b)=>a+b,0) / basePrices.length : 0;
       return acc + (avgPrice * item.quantity);
    }, 0);

    return (
      <div className="view-fade-in list-detail-view">
        <button className="back-btn" onClick={() => setView('home')}>← Volver</button>
        
        <div className="list-header-action" style={{marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <div>
            <h1 className="welcome-title">{activeList.name}</h1>
            <p className="section-subtitle" style={{margin:0}}>{activeList.items.length} productos en total.</p>
          </div>
          <div style={{textAlign: 'right'}}>
            <h2 style={{fontSize: '20px', color: 'var(--primary-color)', margin: 0}}>{formatPrice(listTotalUsd)}</h2>
            <p style={{fontSize: '12px', color: 'var(--text-muted)', margin: 0}}>Total Estimado</p>
          </div>
        </div>
        
        <button className="primary-action-btn" onClick={() => setView('catalogue')} style={{marginBottom: '20px'}}>
          + Añadir Productos
        </button>

        <div className="list-items-container">
          {activeList.items.length === 0 ? (
            <div className="empty-state">
              <div style={{fontSize: '40px', marginBottom: '10px'}}>🛒</div>
              <p>Esta lista está vacía.</p>
              <button 
                className="add-to-cart-btn" 
                style={{marginTop: '15px'}}
                onClick={() => setView('catalogue')}
              >
                Explorar Catálogo
              </button>
            </div>
          ) : (
            activeList.items.map(item => {
              const prod = PRODUCTS.find(p => p.id === item.productId);
              if (!prod) return null; // Safe guard for async data loading

              const basePrices = Object.values(MOCK_PRICES[prod.id] || {});
              const avgPrice = basePrices.length > 0 ? basePrices.reduce((a,b)=>a+b,0) / basePrices.length : 0;
              const itemTotalUsd = avgPrice * item.quantity;

              return (
                <div key={item.productId} className="neu-card" style={{padding: '12px', marginBottom: '12px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
                  {/* Fila superior: iniciales + info + precio */}
                  <div style={{display: 'flex', alignItems: 'center', gap: '10px'}}>
                    <div className="product-initials-placeholder" title={prod.name}>
                      {getProductInitials(prod.name)}
                    </div>
                    <div style={{flex: 1}}>
                      <h4 style={{margin: '0 0 2px 0', fontSize: '14px', fontWeight: '700', lineHeight: '1.2'}}>{prod.name}</h4>
                      <span style={{color: 'var(--text-muted)', fontSize: '11px'}}>{prod.brand} • {formatPrice(avgPrice)} c/u</span>
                    </div>
                    <div style={{fontWeight: '800', fontSize: '15px', color: 'var(--primary-color)', whiteSpace: 'nowrap'}}>
                      {formatPrice(itemTotalUsd)}
                    </div>
                  </div>

                  {/* Fila inferior: controles cantidad + botón quitar */}
                  <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
                    <div className="qty-controls">
                      <button onClick={() => {
                         const currentQty = parseFloat(item.quantity) || 0;
                         handleQuantityCommit(activeList.id, prod.id, Math.max(0.1, currentQty - 1));
                      }}>-</button>
                      <input 
                        type="number" 
                        step="0.1" 
                        min="0.1" 
                        value={item.quantity}
                        onChange={(e) => handleQuantityInput(activeList.id, prod.id, e.target.value)}
                        onBlur={(e) => handleQuantityCommit(activeList.id, prod.id, e.target.value)}
                        style={{width: '55px', textAlign: 'center', border: 'none', background: 'transparent', fontWeight: 700, fontSize: '14px', outline: 'none', color: 'var(--text-main)'}}
                      />
                      <button onClick={() => {
                        const currentQty = parseFloat(item.quantity) || 0;
                        handleQuantityCommit(activeList.id, prod.id, currentQty + 1);
                      }}>+</button>
                    </div>

                    <button
                      onClick={() => removeProductFromList(activeList.id, prod.id)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '5px',
                        fontSize: '12px', fontWeight: '700',
                        color: 'var(--danger-color)',
                        background: 'rgba(239,68,68,0.08)',
                        padding: '7px 14px',
                        borderRadius: '10px',
                        boxShadow: 'var(--neu-shadow-light)'
                      }}
                    >
                      🗑️ Quitar
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer actions for the List */}
        {activeList.items.length > 0 && (
          <div className="fixed-bottom-bar view-fade-in">
             <button 
                className="simulate-btn" 
                onClick={() => runSimulation()}
              >
                🚀 ¿Dónde Compro? (Simular)
              </button>
          </div>
        )}
      </div>
    );
  };

  const renderCatalogue = () => (
    <div className="view-fade-in catalogue-view">
      <button className="back-btn" onClick={() => setView('list_detail')}>
        ← Volver a {activeList?.name}
      </button>
      
      <div className="search-bar neu-input-group" style={{margin: '15px 0'}}>
        <span style={{padding: '0 10px'}}>🔍</span>
        <input 
          type="text" 
          placeholder="Buscar producto, marca..." 
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="neu-input"
        />
      </div>

      <div className="category-scroll-container" ref={catScrollRef}>
        {CATEGORIES.map(cat => (
          <button 
            key={cat.id} 
            className={`chip neu-card ${activeCategory === cat.id ? 'active' : ''}`}
            onClick={() => setActiveCategory(cat.id)}
            style={{padding: '8px 16px', borderRadius: '20px', whiteSpace: 'nowrap'}}
          >
            <span style={{marginRight: '6px'}}>{cat.icon}</span> {cat.name}
          </button>
        ))}
      </div>

      <div className="product-grid" style={{marginTop: '20px', paddingBottom: '80px'}}>
        {filteredProducts.length === 0 ? (
          <div className="empty-state neu-card" style={{padding: '30px 20px', textAlign: 'center', gridColumn: '1 / -1'}}>
            <h3 style={{color: 'var(--text-main)', marginBottom: '10px'}}>No encontramos "{searchQuery}"</h3>
            {!showNewProductForm ? (
              <>
                <p style={{color: 'var(--text-muted)', fontSize: '14px', marginBottom: '20px'}}>
                  ¿Es un producto nuevo? Ayuda a la comunidad agregándolo al catálogo.
                </p>
                <button 
                  className="primary-action-btn"
                  onClick={() => setShowNewProductForm(true)}
                >
                  ➕ Crear Nuevo Producto
                </button>
              </>
            ) : (
                <div style={{textAlign: 'left', marginTop: '15px'}} className="view-fade-in">
                  <h4 style={{marginBottom: '15px', color:'var(--primary-color)'}}>Añadir al Catálogo</h4>
                  
                  <label style={{fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)'}}>Nombre del Producto *</label>
                  <div className="neu-input-group" style={{marginBottom: '10px'}}>
                    <input type="text" className="neu-input" placeholder="Ej. Harina de Maíz" 
                      value={newProduct.name} onChange={e => setNewProduct({...newProduct, name: e.target.value})} autoFocus />
                  </div>
                  
                  <label style={{fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)'}}>Marca</label>
                  <div className="neu-input-group" style={{marginBottom: '10px'}}>
                    <input type="text" className="neu-input" placeholder="Ej. P.A.N. (Opcional)" 
                      value={newProduct.brand} onChange={e => setNewProduct({...newProduct, brand: e.target.value})} />
                  </div>
                  
                  <div style={{display: 'flex', gap: '10px', marginBottom: '15px'}}>
                    <div style={{flex: 1}}>
                      <label style={{fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)'}}>Categoría *</label>
                      <div className="neu-input-group">
                        <select className="neu-input" value={newProduct.category_id} onChange={e => setNewProduct({...newProduct, category_id: e.target.value})} style={{width: '100%', background:'transparent', border:'none', outline:'none', color:'var(--text-main)'}}>
                          {CATEGORIES.filter(c => c.id !== 'all').map(c => (
                             <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div style={{flex: 1}}>
                      <label style={{fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)'}}>Presentación</label>
                      <div className="neu-input-group">
                        <input type="text" className="neu-input" placeholder="Ej. 1 kg" 
                          value={newProduct.size} onChange={e => setNewProduct({...newProduct, size: e.target.value})} />
                      </div>
                    </div>
                  </div>

                  <div style={{display: 'flex', gap: '10px'}}>
                     <button className="primary-action-btn secondary" onClick={() => setShowNewProductForm(false)} disabled={isCreatingProduct}>Cancelar</button>
                     <button className="primary-action-btn" onClick={handleCreateProduct} disabled={isCreatingProduct}>
                        {isCreatingProduct ? 'Guardando...' : 'Guardar Producto'}
                     </button>
                  </div>
                </div>
            )}
          </div>
        ) : (
          filteredProducts.map(product => {
            // Mostrar un precio base referencial (Promedio o del supermercado principal)
            const basePrices = Object.values(MOCK_PRICES[product.id] || {});
            const avgPrice = basePrices.length > 0 
              ? basePrices.reduce((a,b)=>a+b,0) / basePrices.length 
              : 0;

            return (
              <div className="product-card neu-card" key={product.id}>
                <div className="product-initials-placeholder product-initials-lg" title={product.name}>
                  {getProductInitials(product.name)}
                </div>
                <h3 className="product-title">{product.name}</h3>
                <p className="product-brand">{product.brand} - {product.size}</p>
                
                <div className="product-price price-tag">Referencia: {avgPrice > 0 ? formatPrice(avgPrice) : 'N/A'}</div>
                
                <button 
                  className="add-to-cart-btn" 
                  onClick={() => addProductToList(product)}
                  style={{marginTop: '10px'}}
                >
                   Añadir a lista
                </button>
              </div>
            )
          })
        )}
      </div>
    </div>
  );

  const renderSimulation = () => (
    <div className="simulation-view view-fade-in" style={{paddingBottom: '80px'}}>
      <button className="back-btn" onClick={() => setView('list_detail')}>← Volver a Lista</button>
      <h1 className="welcome-title text-success">🏆 Resultados del Comparador</h1>
      <p className="section-subtitle">
        Basado en tu lista <b>"{activeList?.name}"</b> ({activeList?.items.reduce((a,c)=>a+c.quantity, 0)} ítems).
      </p>

      {isSimulating ? (
        <div style={{textAlign: 'center', padding: '50px 0'}}>
          <div style={{fontSize: '40px', marginBottom: '15px'}} className="pulsing-logo">🔍</div>
          <h3 style={{color: 'var(--primary-color)'}}>Analizando Base de Datos...</h3>
          <p style={{color: 'var(--text-muted)'}}>Calculando totales en supermercados de tu zona</p>
        </div>
      ) : (
        <div className="ranking-list" style={{marginTop: '20px'}}>
          {simulationResults.map((market, index) => (
            <div className={`ranking-card neu-card ${index === 0 ? 'winner' : ''}`} key={market.id}>
              {index === 0 && <div className="winner-badge">🎖️ ¡Tu mejor opción!</div>}
              
              <div className="ranking-content" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                <div className="ranking-info">
                  <h2 className="market-name" style={{color: market.color, margin: '0 0 5px 0'}}>
                    {index + 1}. {market.name}
                    <span style={{fontSize:'12px', color:'var(--text-muted)', marginLeft:'8px', fontWeight:'normal'}}>
                      📍 {market.zone}
                    </span>
                  </h2>
                  {market.missingItemsCount > 0 
                    ? <p className="missing-alert" style={{margin: 0, fontSize: '12px'}}>Faltan {market.missingItemsCount} productos de tu lista</p>
                    : <p style={{margin: 0, fontSize: '12px', color: 'var(--success-color)'}}>✨ Tienen todo lo que buscas</p>
                  }
                </div>
                <div className="ranking-price" style={{textAlign: 'right'}}>
                  <h3 style={{fontSize: '20px', margin: 0, color: index === 0 ? 'var(--success-color)' : 'inherit'}}>
                    {formatPrice(market.totalUsd)}
                  </h3>
                </div>
              </div>

              <button 
                className={`primary-action-btn ${index !== 0 ? 'secondary' : ''}`} 
                style={{marginTop: '15px', width: '100%'}}
                onClick={() => startStoreMode(market)}
              >
                Comprar Aquí (Modo Tienda)
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderStoreMode = () => {
    const pendingItems = storeModeItems.filter(i => !i.checked);
    const cartItems = storeModeItems.filter(i => i.checked);
    const currentDisplayItems = activeTab === 'PENDIENTES' ? pendingItems : cartItems;

    // Subtotales
    const realSubtotal = cartItems.reduce((acc, item) => acc + (item.quantity * item.priceUsd), 0);
    const suggestedCartTotal = cartItems.reduce((acc, item) => acc + (item.quantity * item.suggestedPriceUsd), 0);
    const suggestedTotalOverall = storeModeItems.reduce((acc, item) => acc + (item.quantity * item.suggestedPriceUsd), 0);

    return (
      <div className="store-mode-view view-fade-in" style={{display: 'flex', flexDirection: 'column', minHeight: '80vh', paddingBottom: '140px'}}>
        <div className="header" style={{paddingBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start'}}>
          <div>
            <button className="back-btn" onClick={() => {
              if(confirm("¿Salir del modo tienda? Se perderá el progreso del carrito interno.")) {
                setView('simulation');
              }
            }}>← Salir</button>
            <h1 style={{fontSize: '22px', margin: '10px 0 5px 0'}}>🛒 En {winningSupermarket?.name}</h1>
            <p style={{color: 'var(--text-muted)', fontSize: '14px', margin: 0}}>
              Sugerido Total: {formatPrice(suggestedTotalOverall)}
            </p>
          </div>
        </div>

        <div className="tabs neu-card" style={{display: 'flex', borderRadius: '12px', overflow: 'hidden', marginBottom: '20px'}}>
          <div 
            className={`tab ${activeTab === 'PENDIENTES' ? 'active' : ''}`}
            onClick={() => setActiveTab('PENDIENTES')}
            style={{flex: 1, textAlign: 'center', padding: '12px', cursor: 'pointer', background: activeTab === 'PENDIENTES' ? 'var(--primary-color)' : 'transparent', color: activeTab === 'PENDIENTES' ? 'white' : 'inherit'}}
          >
            Pendientes ({pendingItems.length})
          </div>
          <div 
            className={`tab ${activeTab === 'CARRITO' ? 'active' : ''}`}
            onClick={() => setActiveTab('CARRITO')}
            style={{flex: 1, textAlign: 'center', padding: '12px', cursor: 'pointer', background: activeTab === 'CARRITO' ? 'var(--primary-color)' : 'transparent', color: activeTab === 'CARRITO' ? 'white' : 'inherit'}}
          >
            En Carrito ({cartItems.length})
          </div>
        </div>

        <div className="store-items-list">
          {currentDisplayItems.length === 0 && (
            <div className="empty-state">
              <p>Nada por aquí.</p>
            </div>
          )}

          {currentDisplayItems.map(item => (
            <div key={item.id} className={`product-row neu-card ${item.checked ? 'checked-row' : ''}`} style={{display: 'flex', alignItems: 'center', padding: '15px', marginBottom: '12px', opacity: item.checked ? 0.7 : 1}}>
              
              <div 
                className={`checkbox-custom ${item.checked ? 'checked' : ''}`} 
                onClick={() => handleToggleStoreItem(item.id)}
                style={{width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--primary-color)', background: item.checked ? 'var(--primary-color)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', marginRight: '15px', cursor: 'pointer', flexShrink: 0}}
              >
                {item.checked && '✓'}
              </div>

              <div className="product-initials-placeholder" style={{marginRight: '12px', flexShrink: 0}} title={item.name}>
                {getProductInitials(item.name)}
              </div>
              
              <div className="product-info" style={{flex: 1}} onClick={() => handleToggleStoreItem(item.id)}>
                <h3 style={{margin: '0 0 5px 0', textDecoration: item.checked ? 'line-through' : 'none', fontSize: '15px'}}>{item.name}</h3>
                <div style={{fontSize: '13px', color: 'var(--text-muted)'}}>
                  Cant: {item.quantity} • {item.brand}
                </div>
              </div>

              <div 
                className="product-price" 
                style={{textAlign: 'right', cursor: 'pointer', background: 'var(--bg-color)', padding: '8px', borderRadius: '8px'}}
              >
                <div className="price-value" style={{fontWeight: 'bold', fontSize: '16px', color: item.priceUsd !== item.suggestedPriceUsd ? 'var(--danger-color)' : 'inherit'}}>
                  {formatPrice(item.priceUsd * item.quantity)}
                </div>
                {item.priceUsd !== item.suggestedPriceUsd && (
                  <div style={{fontSize: '10px', color: 'var(--text-muted)'}}>Sug: {formatPrice(item.suggestedPriceUsd * item.quantity)}</div>
                )}
                <div className="price-label" style={{fontSize: '11px', color: 'var(--primary-color)', marginTop: '4px'}}>
                  <div style={{fontSize: '11px', color: 'var(--text-muted)', marginBottom: '5px'}}>
                              Precio Unitario ({currency}):
                            </div>
                            <div className="neu-input-group" style={{padding: '5px', display: 'flex', alignItems: 'center'}}>
                              <span style={{fontWeight: 'bold', color: 'var(--primary-color)', marginRight: '5px'}}>{currency === 'USD' ? '$' : 'Bs.'}</span>
                              <input 
                                type="number" 
                                step="0.01" 
                                defaultValue={currency === 'USD' ? item.priceUsd : (item.priceUsd * EXCHANGE_RATE).toFixed(2)}
                                onBlur={(e) => {
                                  const val = parseFloat(e.target.value);
                                  if(!isNaN(val)) {
                                     // If currency is VES, we must convert it back to USD before saving
                                     const newUsdPrice = currency === 'USD' ? val : val / EXCHANGE_RATE;
                                     handleEditPrice(item.id, newUsdPrice);
                                  }
                                }}
                                style={{width: '60px', border: 'none', background: 'transparent', fontWeight: 'bold', outline: 'none', color: 'var(--text-main)'}}
                              />
                            </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Dynamic Calculator Footer */}
        <div className={`fixed-bottom-bar simulator-footer neu-card ${flashing ? 'flash-bg' : ''}`} style={{padding: '15px 20px', borderTopLeftRadius: '20px', borderTopRightRadius: '20px', border: '1px solid rgba(0,0,0,0.05)'}}>
          <div style={{display: 'flex', justifyContent: 'space-between', marginBottom: '8px'}}>
            <span style={{color: 'var(--text-muted)', fontSize: '14px'}}>Sugerido Total (Carrito)</span>
            <span style={{color: 'var(--text-muted)', fontSize: '14px'}}>{formatPrice(suggestedCartTotal)}</span>
          </div>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            <span style={{fontWeight: 'bold', fontSize: '18px'}}>Subtotal Real</span>
            <span style={{fontWeight: 'bold', fontSize: '24px', color: realSubtotal > suggestedCartTotal ? 'var(--danger-color)' : 'var(--success-color)'}}>
               {formatPrice(realSubtotal)}
            </span>
          </div>
          {realSubtotal > suggestedCartTotal && (
             <div style={{fontSize: '12px', color: 'var(--danger-color)', textAlign: 'right', marginTop: '4px'}}>
                ⚠️ Precio en anaquel mayor al esperado.
             </div>
          )}
          {realSubtotal < suggestedCartTotal && realSubtotal > 0 && (
             <div style={{fontSize: '12px', color: 'var(--success-color)', textAlign: 'right', marginTop: '4px'}}>
                ✅ Ahorro local detectado.
             </div>
          )}
        </div>
      </div>
    );
  };

  // Render main loading state
  if (authLoading || dataLoading) {
    return (
      <div className="app-container" style={{display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', flexDirection: 'column'}}>
        <div style={{fontSize: '40px', marginBottom: '20px'}} className="pulsing-logo">⚡</div>
        <h2 style={{color: 'var(--primary-color)'}}>Conectando a SuperCompara...</h2>
        <p style={{color: 'var(--text-muted)'}}>Sincronizando precios en vivo</p>
      </div>
    );
  }


  return (
    <div className="app-container">
      {/* HEADER GLOBAL */}
      {view !== 'store_mode' && (
         <header className="app-header">
         <div className="header-left">
           <div className="logo cursor-pointer" onClick={() => { setActiveListId(null); setView('home'); }}>
             ⚡ <span style={{fontWeight: 800}}>SuperCompara</span>
           </div>
         </div>
         
         <div className="header-right" style={{display: 'flex', gap: '15px', alignItems: 'center'}}>
           <div className="currency-switch">
             <span className={currency === 'VES' ? 'active-currency' : ''} style={{fontWeight: currency === 'VES' ? 800 : 400}}>VES</span>
             <label className="switch" style={{margin: '0 8px'}}>
               <input 
                 type="checkbox" 
                 checked={currency === 'USD'} 
                 onChange={toggleCurrency} 
               />
               <span className="slider round"></span>
             </label>
             <span className={currency === 'USD' ? 'active-currency' : ''} style={{fontWeight: currency === 'USD' ? 800 : 400}}>USD</span>
           </div>
           {user ? (
             <button 
               onClick={() => supabase.auth.signOut()} 
               style={{
                 fontSize: '12px', 
                 color: 'var(--text-muted)', 
                 background: 'var(--card-bg)', 
                 padding: '8px 16px', 
                 borderRadius: '12px', 
                 boxShadow: 'var(--neu-shadow-light)',
                 fontWeight: '700'
               }}
             >
               Salir
             </button>
           ) : (
             <button 
               onClick={() => setShowAuthModal(true)} 
               style={{
                 fontSize: '12px', 
                 color: 'var(--primary-color)', 
                 background: 'var(--card-bg)', 
                 padding: '8px 16px', 
                 borderRadius: '12px', 
                 boxShadow: 'var(--neu-shadow-light)',
                 fontWeight: '700'
               }}
               title="Iniciar Sesión"
             >
               👤 Entrar
             </button>
           )}
         </div>
       </header>
      )}

      {/* RENDERIZADO CONDICIONAL DE VISTAS */}
      <main className={`main-content ${view === 'store_mode' ? 'store-mode-active' : ''}`}>
        {view === 'home' && renderHome()}
        {view === 'list_detail' && renderListDetail()}
        {view === 'catalogue' && renderCatalogue()}
        {view === 'simulation' && renderSimulation()}
        {view === 'store_mode' && renderStoreMode()}
      </main>
      {/* Toast Notificaciones */}
      {toastMessage && (
        <div className="toast-notification">
          {toastMessage}
        </div>
      )}
      
      
      {/* AUTH MODAL */}
      {showAuthModal && !user && (
        <div className="modal-overlay" style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{position: 'relative', width: '90%', maxWidth: '400px'}}>
             <button 
               onClick={() => setShowAuthModal(false)}
               style={{position: 'absolute', top: '10px', right: '10px', background: 'transparent', border: 'none', fontSize: '20px', cursor: 'pointer', zIndex: 10}}
             >
               ✕
             </button>
             <AuthView onLogin={() => setShowAuthModal(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
