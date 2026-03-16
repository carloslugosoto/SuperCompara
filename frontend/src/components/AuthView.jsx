import React, { useState } from 'react';
import { supabase } from '../supabaseClient';

// mode: 'login' | 'signup' | 'forgot'
export default function AuthView({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setSuccessMsg('¡Registro exitoso! Ya puedes iniciar sesión.');
        setMode('login');

      } else if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (onLogin) onLogin(data.user);

      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setSuccessMsg('✅ Te enviamos un link para restablecer tu contraseña. Revisa tu correo.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const titles = {
    login: 'Iniciar Sesión',
    signup: 'Crear Cuenta',
    forgot: 'Recuperar Contraseña',
  };

  const btnLabels = {
    login: 'Entrar',
    signup: 'Registrarme',
    forgot: 'Enviar link de recuperación',
  };

  return (
    <div className="auth-view view-fade-in" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '24px', justifyContent: 'center', minHeight: '60vh' }}>
      <div style={{ textAlign: 'center' }}>
        <h1 className="welcome-title">🛒 SuperCompara</h1>
        <p className="section-subtitle">Tus listas, sincronizadas en la nube.</p>
      </div>

      <form onSubmit={handleSubmit} className="neu-card" style={{ padding: '28px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h2 style={{ fontSize: '18px', marginBottom: '4px' }}>{titles[mode]}</h2>

        {error && (
          <div style={{ padding: '10px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger-color)', fontSize: '13px' }}>
            {error}
          </div>
        )}

        {successMsg && (
          <div style={{ padding: '10px', borderRadius: '8px', background: 'rgba(34, 197, 94, 0.1)', color: 'var(--success-color)', fontSize: '13px' }}>
            {successMsg}
          </div>
        )}

        <div className="neu-input-group">
          <input
            type="email"
            placeholder="Email"
            className="neu-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        {mode !== 'forgot' && (
          <div className="neu-input-group">
            <input
              type="password"
              placeholder="Contraseña"
              className="neu-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        )}

        <button type="submit" className="primary-action-btn" disabled={loading}>
          {loading ? 'Procesando...' : btnLabels[mode]}
        </button>

        {/* Links de navegación entre modos */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center' }}>
          {mode === 'login' && (
            <>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                ¿No tienes cuenta?{' '}
                <span style={{ color: 'var(--primary-color)', fontWeight: 700, cursor: 'pointer' }} onClick={() => { setMode('signup'); setError(null); setSuccessMsg(null); }}>
                  Regístrate
                </span>
              </p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                <span style={{ color: 'var(--primary-color)', fontWeight: 700, cursor: 'pointer' }} onClick={() => { setMode('forgot'); setError(null); setSuccessMsg(null); }}>
                  ¿Olvidaste tu contraseña?
                </span>
              </p>
            </>
          )}

          {mode !== 'login' && (
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
              <span style={{ color: 'var(--primary-color)', fontWeight: 700, cursor: 'pointer' }} onClick={() => { setMode('login'); setError(null); setSuccessMsg(null); }}>
                ← Volver al Login
              </span>
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
