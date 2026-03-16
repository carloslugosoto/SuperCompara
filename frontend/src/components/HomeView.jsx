import React from 'react';

export default function HomeView({ goToList }) {
  return (
    <div className="view-container">
      <div className="header">
        <h1>Mis Compras</h1>
        <button className="icon-btn" style={{fontSize:'20px'}}>👤</button>
      </div>
      
      <div style={{padding: '0 20px'}}>
        <p style={{color: 'var(--text-muted)', marginBottom: '20px'}}>Selecciona una lista para comenzar.</p>
        
        <div className="neu-card list-card" onClick={goToList}>
          <div>
            <h2 className="list-card-title">Mercado Quincenal</h2>
            <p className="list-card-meta">Creada: 10 de Marzo • 12 ítems</p>
          </div>
          <div style={{fontSize: '24px', opacity: 0.5}}>›</div>
        </div>

        <div className="neu-card list-card" onClick={goToList}>
          <div>
            <h2 className="list-card-title">Bodega Express</h2>
            <p className="list-card-meta">Creada: 05 de Marzo • 4 ítems</p>
          </div>
          <div style={{fontSize: '24px', opacity: 0.5}}>›</div>
        </div>
      </div>

      <button className="fab" aria-label="Crear nueva lista" onClick={goToList}>
        +
      </button>
    </div>
  );
}
