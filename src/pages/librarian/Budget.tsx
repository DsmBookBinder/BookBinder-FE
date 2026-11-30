import { useEffect, useState } from "react";
import { DownloadIcon, StatCard, StatusBadge, Table } from "../../components/ui";
import { fileStamp, STATUS_LABEL, won } from "../../lib/format";
import type { Status } from "../../types";
import { downloadBlob, librarianApi, type BudgetRow, type BudgetStatus, type LiveBudgetData } from "../../student-api/api";

type Period = "semester" | "year" | "all";

/** 예상 예산에 넣고 뺄 수 있는 상태. 구매완료는 이미 쓴 돈이라 예상 예산과 따로 집계한다. */
const EXPECTED_STATUSES: BudgetStatus[] = ["pending", "approved", "rejected"];
const PERIOD_LABEL: Record<Period, string> = { semester: "이번 학기", year: "올해", all: "전체 기간" };
const CHART_MONTHS = 6;

type Expense = Pick<BudgetRow, "book" | "review">;
const subtotal = (row: Expense) => (row.book.price ?? 0) * row.review.quantity;

function MonthlyChart({ months }: { months: LiveBudgetData["monthly"] }) {
  // 가리킨 달이 없으면 6개월 전체 합계를 보여 준다
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...months.map((m) => m.amount), 1);
  const readout =
    active === null
      ? { label: `최근 ${CHART_MONTHS}개월`, amount: months.reduce((t, m) => t + m.amount, 0), books: months.reduce((t, m) => t + m.books, 0) }
      : months[active];

  return (
    <div className="card card--pad">
      <h2 style={{ fontSize: 16 }}>월별 신청 금액</h2>
      <p className="page-desc" aria-live="polite">
        {readout.label} · <b style={{ color: "var(--text)" }}>{won(readout.amount)}</b> · {readout.books}권
      </p>
      <div className="chart" role="list" aria-label={`최근 ${CHART_MONTHS}개월 신청 금액`} onMouseLeave={() => setActive(null)}>
        {months.map((month, i) => (
          <div
            key={month.label}
            role="listitem"
            tabIndex={0}
            className="chart__col"
            aria-label={`${month.label} ${won(month.amount)}, ${month.books}권`}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          >
            <div className="chart__track">
              <div className="chart__bar" style={{ height: `${(month.amount / max) * 100}%`, opacity: active === null || active === i ? 1 : 0.45 }} />
            </div>
            <span className="chart__label">{month.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BudgetTable({ rows, editable, empty, busy = false, save }: {
  rows: Expense[]; editable: boolean; empty: string; busy?: boolean;
  save?: (id: string, field: "price" | "quantity", value: number | null) => void;
}) {
  return (
    <Table columns="2fr 100px 1fr 110px 1fr" minWidth={560} head={["도서명", "상태", "단가", "구매 수량", "소계"]}>
      {rows.length === 0 && <p className="empty">{empty}</p>}
      {rows.map((row) => (
        <div key={row.book.id} className="table__row" role="row">
          <div role="cell">{row.book.title}</div>
          <div role="cell"><StatusBadge status={row.review.status} /></div>
          <div role="cell">
            {editable ? (
              <input key={row.book.price ?? "unknown"} type="number" className="qty qty--price" min={0} max={2_147_483_647} step={1} disabled={busy}
                defaultValue={row.book.price ?? ""} placeholder="가격 입력" aria-label={`${row.book.title} 단가`}
                onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                onBlur={(event) => {
                  const value = event.target.value === "" ? null : Number(event.target.value);
                  if (event.target.validity.valid && value !== row.book.price) save?.(row.book.id, "price", value);
                }} />
            ) : row.book.price !== null ? (
              won(row.book.price)
            ) : (
              <span className="muted">가격 미정</span>
            )}
          </div>
          <div role="cell">
            {editable ? (
              <input key={row.review.quantity} type="number" min={0} max={2_147_483_647} step={1} required className="qty" disabled={busy}
                defaultValue={row.review.quantity} aria-label={`${row.book.title} 구매 수량`}
                onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                onBlur={(event) => {
                  const value = Number(event.target.value);
                  if (event.target.validity.valid && value !== row.review.quantity) save?.(row.book.id, "quantity", value);
                }} />
            ) : (
              `${row.review.quantity}권`
            )}
          </div>
          <div role="cell">{row.book.price === null ? <span className="muted">—</span> : won(subtotal(row))}</div>
        </div>
      ))}
    </Table>
  );
}

export function Budget() {
  const [included, setIncluded] = useState<ReadonlySet<BudgetStatus>>(new Set<BudgetStatus>(["pending", "approved"]));
  const [period, setPeriod] = useState<Period>("semester");

  const [remote, setRemote] = useState<LiveBudgetData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    librarianApi.budget(period, [...included]).then((result) => {
      if (active) setRemote(result);
    }).catch((failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [period, included, revision]);

  const expected = remote?.expected ?? [];
  const purchased = remote?.purchased ?? [];
  const missingPrice = remote?.missingPriceCount ?? 0;
  const sumOf = (status: Status) => remote?.statusTotals[status] ?? 0;
  const months = remote?.monthly ?? [];
  const expectedTotal = remote?.expectedTotal ?? 0;
  const purchasedTotal = remote?.purchasedTotal ?? 0;
  const includedLabel = EXPECTED_STATUSES.filter((status) => included.has(status)).map((status) => STATUS_LABEL[status]).join(" + ");

  const toggleStatus = (status: BudgetStatus) => {
    setError("");
    const next = new Set(included);
    if (!next.delete(status)) next.add(status);
    setIncluded(next);
  };

  async function save(id: string, field: "price" | "quantity", value: number | null) {
    if (busy || (field === "quantity" && value === null)) return;
    setBusy(true);
    setError("");
    try {
      if (field === "price") await librarianApi.updatePrice(id, value);
      else if (value !== null) await librarianApi.updateQuantity(id, value);
      setRevision((n) => n + 1);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "저장하지 못했어요."); }
    finally { setBusy(false); }
  }

  const handleExport = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { downloadBlob(await librarianApi.budgetExport(period, [...included]), `예상예산_${fileStamp()}.xlsx`); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "엑셀을 내보내지 못했어요."); }
    finally { setBusy(false); }
  };

  return (
    <main className="main" style={{ paddingTop: 28 }}>
      <div className="row row--end">
        <div>
          <h1 className="page-title">총 예상 예산</h1>
          <p className="page-desc">신청된 도서 가격을 기준으로 계산한 예상 구매 비용이에요.</p>
        </div>
        <div className="spacer" />
        <button type="button" className="btn btn--primary" disabled={busy || expected.length + purchased.length === 0} onClick={() => void handleExport()}>
          <DownloadIcon />
          엑셀 내보내기
        </button>
      </div>

      <div className="card checks">
        <span className="checks__title">예상 예산에 포함할 상태</span>
        {EXPECTED_STATUSES.map((status) => (
          <label key={status} className="check">
            <input type="checkbox" className="checkbox" checked={included.has(status)} onChange={() => toggleStatus(status)} />
            {STATUS_LABEL[status]}
          </label>
        ))}
        <div className="spacer" />
        <div className="field">
          <label htmlFor="b-period" className="field__label field__label--sm">기간</label>
          <select id="b-period" className="input input--sm" style={{ minWidth: 140 }} value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {(Object.keys(PERIOD_LABEL) as Period[]).map((value) => (
              <option key={value} value={value}>{PERIOD_LABEL[value]}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="stats" style={{ gap: 16 }}>
        <StatCard variant="hero" label={`총 예상 예산${includedLabel ? ` (${includedLabel})` : ""}`} value={won(expectedTotal)} />
        <StatCard variant="lg" label="대기 합계" value={won(sumOf("pending"))} />
        <StatCard variant="lg" label="승인 합계" value={won(sumOf("approved"))} />
        <StatCard variant="lg" label={`구매완료 예산 (${purchased.length}권 · 예상 예산과 별도)`} value={won(purchasedTotal)} />
      </div>

      <div className="budget-layout">
        <div className="budget-layout__table stack">
          <h2 className="section-title">예상 예산 도서</h2>
          <BudgetTable editable rows={expected} busy={busy} save={save} empty={!remote && !error ? "불러오는 중…" : "선택한 조건에 해당하는 도서가 없어요."} />
          <h2 className="section-title">구매완료 도서</h2>
          <BudgetTable editable={false} rows={purchased} empty="이 기간에 구매완료된 도서가 없어요." />
        </div>

        <div className="budget-layout__side">
          <MonthlyChart months={months} />
          <div className="card card--note" style={{ padding: "18px 20px" }}>
            <div className="between">
              <span>가격 정보 없는 도서</span>
              <b style={{ color: "var(--text)" }}>{missingPrice}권</b>
            </div>
            <p style={{ marginTop: 8, fontSize: 12 }}>
              가격이 비어 있으면 예산 합계에서 빠져요. 목록에서 직접 입력할 수 있어요.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
