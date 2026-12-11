import { useState } from "react";
import { Input } from "./Fields";
import { api } from "./api";
function Auth({ done }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        register ? "register" : "login",
        "POST",
        Object.fromEntries(new FormData(e.target)),
      );
      await done();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <div className="brand">
        <i />
        FinTrack
      </div>
      <h1>{register ? "Create your account" : "Welcome back"}</h1>
      <div className="card">
        <form onSubmit={submit} aria-busy={busy}>
          <Input
            title="Email"
            name="email"
            type="email"
            maxLength={254}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
          />
          <Input
            title="Password"
            name="password"
            type={visible ? "text" : "password"}
            minLength={register ? 10 : 1}
            maxLength={128}
            autoComplete={register ? "new-password" : "current-password"}
          />
          <button
            type="button"
            className="quiet"
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? "Hide password" : "Show password"}
          </button>
          {register && <p className="sub">Use at least 10 characters.</p>}
          <button disabled={busy}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </button>
        </form>
        <button
          className="quiet"
          disabled={busy}
          onClick={() => {
            setRegister(!register);
            setVisible(false);
            setError("");
          }}
        >
          {register ? "Sign in instead" : "Create an account"}
        </button>
        {error && (
          <p role="alert" className="msg">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}

export { Auth };
