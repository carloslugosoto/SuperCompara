import React, { useState } from 'react';

export default function StoreModeView({ items, setCartItems, formatPrice, currency, rate }) {
  const [activeTab, setActiveTab] = useState('PENDIENTES');
  const [flashing, setFlashing] = useState(false);

  const pendingItems = items.filter(i => !i.checked);
  const cartItems = items.filter(i => i.checked);

  // Subtotal Real (lo que está en el carrito al precio modificado o sugerido)
  const realSubtotal = cartItems.reduce((acc, item) => acc + (item.quantity * item.priceUsd), 0);
  // Subtotal Sugerido (el total de todos los items al precio original/sugerido)
  const suggestedTotal = items.reduce((acc, item) => acc + (item.quantity * (item.originalPriceUsd || item.priceUsd)), 0);

  const toggleCheck = (id) => {
    setCartItems(items.map(i => i.id === id ? { ...i, checked: !i.checked } : i));
  };

  const handlePriceChange = (id, newPriceUsd) => {
    setCartItems(items.map(i => {
      if (i.id === id) {
         return {
           ...i, 
           originalPriceUsd: i.originalPriceUsd || i.priceUsd,
           priceUsd: newPriceUsd 
         };
      }
      return i;
    }));
    
    // Trigger flash animation
    setFlashing(true);
    setTimeout(() => setFlashing(false), 1000);
  };

  const currentDisplayItems = activeTab === 'PENDIENTES' ? pendingItems : cartItems;

  return (
    <div className="view-container" style={{display: 'flex', flexDirection: 'column', flex: 1, minHeight: '80vh'}}>
      <div className="header" style={{paddingBottom: '16px'}}>
        <div>
          <h1 style={{fontSize: '20px'}}>Modo Tienda</h1>
          <p style={{color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px'}}>
            🏆 Ganador: <strong style={{color: 'var(--primary)'}}>Supermercado Plaza's</strong>
          </p>
        </div>
      </div>

      <div className="tabs">
        <div 
          className={`tab ${activeTab === 'PENDIENTES' ? 'active' : ''}`}
          onClick={() => setActiveTab('PENDIENTES')}
        >
          Pendientes ({pendingItems.length})
        </div>
        <div 
          className={`tab ${activeTab === 'CARRITO' ? 'active' : ''}`}
          onClick={() => setActiveTab('CARRITO')}
        >
          En Carrito ({cartItems.length})
        </div>
      </div>

      <div style={{flex: 1, paddingBottom: '120px'}}>
        {currentDisplayItems.length === 0 && (
          <div style={{padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)'}}>
            No hay productos en esta selección.
          </div>
        )}

        {currentDisplayItems.map(item => (
          <div key={item.id} className={`product-row ${item.checked ? 'checked-row' : ''}`}>
            <div className={`product-checkbox ${item.checked ? 'checked' : ''}`} onClick={() => toggleCheck(item.id)}>
              {item.checked && '✓'}
            </div>
            
            <div className="product-info">
              <h3 style={{textDecoration: item.checked ? 'line-through' : 'none'}}>{item.name}</h3>
              <div style={{fontSize: '13px', color: 'var(--text-muted)'}}>
                Cantidad: {item.quantity}
              </div>
            </div>

            <div 
              className="product-price" 
              onClick={() => {
                const newVal = prompt("¿Cuál es el precio real en el anaquel? (En USD)", item.priceUsd);
                if (newVal && !isNaN(parseFloat(newVal))) {
                  handlePriceChange(item.id, parseFloat(newVal));
                }
              }}
            >
              <div className="price-value">{formatPrice(item.priceUsd)}</div>
              <div className="price-label">✏️ Editar</div>
            </div>
          </div>
        ))}
      </div>

      <div className={`footer-summary ${flashing ? 'flash-update' : ''}`}>
        <div className="summary-row">
          <span style={{color: 'var(--text-muted)'}}>Sugerido Total (Plaza's)</span>
          <span>{formatPrice(suggestedTotal)}</span>
        </div>
        <div className="summary-row" style={{alignItems: 'center', marginBottom: 0}}>
          <span style={{fontWeight: 700}}>Subtotal Real (Carrito)</span>
          <span className={`summary-total ${realSubtotal > suggestedTotal ? 'warning' : ''}`}>
             {formatPrice(realSubtotal)}
          </span>
        </div>
        {realSubtotal > suggestedTotal && (
           <div style={{fontSize: '12px', color: 'var(--danger)', textAlign: 'right', marginTop: '4px'}}>
              ¡Atención! Has excedido el presupuesto.
           </div>
        )}
      </div>
    </div>
  );
}
