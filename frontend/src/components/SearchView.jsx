import React from 'react';

export default function SearchView({ goToStore, items, setCartItems, formatPrice }) {
  
  const increment = (id) => {
    setCartItems(items.map(i => i.id === id ? { ...i, quantity: (i.quantity || 0) + 1 } : i));
  };

  const decrement = (id) => {
    setCartItems(items.map(i => {
      if (i.id === id) {
         return { ...i, quantity: Math.max(1, (i.quantity || 1) - 1) };
      }
      return i;
    }));
  };

  const toggleCheck = (id) => {
    setCartItems(items.map(i => i.id === id ? { ...i, checked: !i.checked } : i));
  };

  return (
    <div className="view-container" style={{display: 'flex', flexDirection: 'column', flex: 1}}>
      <div className="header">
        <h1>Construir Lista</h1>
      </div>

      <div className="search-container">
        <div className="search-input-wrapper">
          <input type="text" placeholder="Busca un producto... (Ej. Harina / 759...)" />
          <span style={{fontSize: '20px'}}>📷</span>
        </div>
      </div>

      <div style={{flex: 1}}>
        <h2 style={{padding:'0 20px', fontSize:'18px', marginBottom:'16px'}}>Tu Lista Actual</h2>
        
        {items.map(item => (
          <div key={item.id} className="product-row">
            <div className={`product-checkbox ${item.checked ? 'checked' : ''}`} onClick={() => toggleCheck(item.id)}>
              {item.checked && '✓'}
            </div>
            <div className="product-info">
              <h3>{item.name}</h3>
              <div className="qty-control">
                <button className="qty-btn" onClick={() => decrement(item.id)}>-</button>
                <span className="qty-value">{item.quantity}</span>
                <button className="qty-btn" onClick={() => increment(item.id)}>+</button>
              </div>
            </div>
            <div className="product-price">
              <div className="price-value">{formatPrice(item.priceUsd)}</div>
              <div className="price-label">Ref</div>
            </div>
          </div>
        ))}
        
        <div style={{padding:'20px', textAlign:'center', color:'var(--text-muted)'}}>
           El catálogo de autocompletado cargará automáticamente los precios base de nuestra Red SuperCompara.
        </div>
      </div>

      <div className="bottom-action-bar">
        <button className="btn-primary" onClick={goToStore}>
          ¿Dónde Compro? (Simulador)
        </button>
      </div>
    </div>
  );
}
