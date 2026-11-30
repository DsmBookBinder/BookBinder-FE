import { useEffect, useRef, useState } from "react";
import { Navigate, Outlet, Route, Routes, useOutletContext } from "react-router";
import { Header } from "./components/Header";
import { Login } from "./pages/Login";
import { Signup } from "./pages/Signup";
import { Budget } from "./pages/librarian/Budget";
import { LibrarianMyPage } from "./pages/librarian/MyPage";
import { Requests } from "./pages/librarian/Requests";
import { BookDetail } from "./pages/student/BookDetail";
import { StudentMyPage } from "./pages/student/MyPage";
import { Notifications } from "./pages/student/Notifications";
import { Search } from "./pages/student/Search";
import { LiveHome, LiveShell, type LiveContext } from "./student-api/StudentRoutes";
import { studentApi } from "./student-api/api";

function Layout() {
  return <div className="app"><Header /><Outlet /></div>;
}

function LiveMyPage() {
  const { user } = useOutletContext<LiveContext>();
  return user.role === "LIBRARIAN" ? <LibrarianMyPage /> : <StudentMyPage />;
}

function LiveLogout() {
  const [result, setResult] = useState<"waiting" | "success" | "failure">("waiting");
  const logoutRequest = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let active = true;
    logoutRequest.current ??= studentApi.logout();
    logoutRequest.current.then(() => { if (active) setResult("success"); })
      .catch(() => { if (active) setResult("failure"); });
    return () => { active = false; };
  }, []);
  if (result === "success") return <Navigate to="/" replace />;
  return <main className="main"><p role="status">{result === "waiting" ? "로그아웃 중이에요." : "로그아웃하지 못했어요. 새로고침해 주세요."}</p></main>;
}

export function App() {
  return (
    <Routes>
      <Route element={<LiveShell />}>
        <Route index element={<LiveHome />} />
        <Route path="books" element={<Search />} />
        <Route path="books/:bookId" element={<BookDetail />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="mypage" element={<LiveMyPage />} />
        <Route path="admin/requests" element={<Requests />} />
        <Route path="admin/budget" element={<Budget />} />
      </Route>
      <Route element={<Layout />}>
        <Route path="login" element={<Login />} />
        <Route path="admin/login" element={<Login adminOnly />} />
        <Route path="signup" element={<Signup />} />
        <Route path="logout" element={<LiveLogout />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
