
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import {
  adminLogin,
  adminLogout,
  checkAdmin,
} from "./adminApi";

import "./admin.css";

type Props = {
  children: ReactNode;
};

export default function AdminLogin({ children }: Props) {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    checkAdmin()
      .then((valid) => {
        if (active) setAuthorized(valid);
      })
      .catch(() => {
        if (active) setAuthorized(false);
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setLoading(true);
    setError("");

    try {
      await adminLogin(email, password);

      setAuthorized(true);
      setPassword("");
    } catch {
      setError(
        "Credenciales incorrectas o acceso no autorizado."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setError("");

    try {
      await adminLogout();
      setAuthorized(false);
      setPassword("");
    } catch {
      setError("No se pudo cerrar la sesión.");
    }
  }

  if (checking) {
    return (
      <div className="admin-login-page">
        <div className="admin-login-card">
          <p className="admin-eyebrow">PCHS 2026</p>
          <h2>Verificando acceso...</h2>
        </div>
      </div>
    );
  }

  if (authorized) {
    return (
      <div className="admin-root">
        <div className="admin-session-bar">
          <span>● Sesión administrativa</span>

          <button onClick={handleLogout}>
            Cerrar sesión
          </button>
        </div>

        {error && (
          <p className="admin-error">{error}</p>
        )}

        {children}
      </div>
    );
  }

  return (
    <div className="admin-login-page">
      <div className="admin-login-card">

        <div className="admin-lock">
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <rect
              x="4"
              y="10"
              width="16"
              height="11"
              rx="2"
            />
            <path d="M8 10V6a4 4 0 0 1 8 0v4" />
            <path d="M12 14v3" />
          </svg>
        </div>

        <p className="admin-eyebrow">
          PCHS AWARDS · 2026
        </p>

        <h1>
          CONTROL
          <br />
          <em>CENTER.</em>
        </h1>

        <p className="admin-login-description">
          Acceso exclusivo para administradores del censo.
        </p>

        <form onSubmit={handleLogin}>

          <label htmlFor="admin-email">
            Correo electrónico
          </label>

          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo de administrador"
            autoComplete="username"
            required
            disabled={loading}
          />

          <label htmlFor="admin-password">
            Contraseña
          </label>

          <div className="admin-password-field">
            <input
              id="admin-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tu contraseña"
              autoComplete="current-password"
              required
              disabled={loading}
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? "Ocultar" : "Ver"}
            </button>
          </div>

          {error && (
            <p className="admin-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="admin-primary"
            disabled={loading}
          >
            {loading
              ? "Verificando acceso..."
              : "Acceder al dashboard →"}
          </button>

        </form>

        <a href="/" className="admin-back">
          ← Volver al censo
        </a>

        <p className="admin-security-note">
          PRIVATE ACCESS · PCHS 2026
        </p>

      </div>
    </div>
  );
}
