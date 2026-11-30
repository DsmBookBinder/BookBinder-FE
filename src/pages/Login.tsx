import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { studentApi } from "../student-api/api";

interface LoginLocationState {
  from?: string;
  notice?: string;
}

export function Login({ adminOnly = false }: { adminOnly?: boolean }) {
  const state = (useLocation().state ?? {}) as LoginLocationState;
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!loginId.trim() || !password) {
      setError("아이디와 비밀번호를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const signIn = adminOnly ? studentApi.adminLogin : studentApi.login;
      const account = await signIn(loginId.trim(), password);
      const studentRoute = state.from && /^\/(?:books(?:\/|[?]|$)|mypage(?:[?]|$)|notifications(?:[?]|$))/.test(state.from);
      const adminRoute = state.from && /^\/admin\/(?:requests|budget)(?:[?]|$)/.test(state.from);
      const next = account.role === "LIBRARIAN"
        ? adminRoute ? state.from! : "/admin/requests"
        : studentRoute ? state.from! : "/books";
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="main main--center">
      <form className="card auth-card" onSubmit={handleSubmit} noValidate>
        <div>
          <h1 className="page-title">{adminOnly ? "관리자 로그인" : "로그인"}</h1>
          <p className="page-desc">{adminOnly ? "발급받은 관리자 계정으로 로그인하세요." : "BookBinder 계정으로 로그인하세요."}</p>
        </div>
        {state.notice && <p className="form-notice">{state.notice}</p>}
        <div className="field">
          <label htmlFor="login-id" className="field__label">
            아이디
          </label>
          <input
            id="login-id"
            className="input"
            type="text"
            autoComplete="username"
            placeholder="아이디를 입력하세요"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="login-pw" className="field__label">
            비밀번호
          </label>
          <input
            id="login-pw"
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder="비밀번호를 입력하세요"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn--primary btn--block btn--tall" disabled={busy}>
          로그인
        </button>
        <div className="auth-card__switch">{adminOnly ? <Link to="/login">일반 로그인</Link> : <>계정이 없나요? <Link to="/signup">회원가입</Link> · <Link to="/admin/login">관리자 로그인</Link></>}</div>
        <div className="auth-card__foot">
          {!adminOnly && "로그인하면 역할에 맞는 화면으로 이동해요."}
        </div>
      </form>
    </main>
  );
}
