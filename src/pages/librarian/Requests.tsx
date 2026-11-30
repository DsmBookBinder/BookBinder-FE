import { useEffect, useState } from "react";
import { Modal } from "../../components/Modal";
import { DownloadIcon, Pagination, StatusBadge, Table } from "../../components/ui";
import { fileStamp, formatShortDate, STATUS_LABEL, won } from "../../lib/format";
import type { Status } from "../../types";
import { downloadBlob, librarianApi, type AdminBooks, type LibrarianEntry } from "../../student-api/api";

type Action = Exclude<Status, "pending">;

interface Filters {
  status: Status | "all";
  from: string;
  to: string;
  classNo: string;
  q: string;
}

type Sort = "latest" | "count" | "title";

const PAGE_SIZE = 6;
const STATUSES: Status[] = ["pending", "approved", "rejected", "purchased"];
const NO_FILTERS: Filters = { status: "all", from: "", to: "", classNo: "all", q: "" };

/** 구매완료는 검토 결과로는 '승인'이다. 구매 여부는 별도 컬럼에서 보여 준다. */
const reviewStatus = (status: Status): Exclude<Status, "purchased"> => (status === "purchased" ? "approved" : status);
const purchaseLabel = (status: Status) => (status === "purchased" ? STATUS_LABEL.purchased : status === "approved" ? "미구매" : "-");
const REVERT_LABEL = { approved: "승인 취소", rejected: "반려 취소", purchased: "구매완료 취소" } as const;

function requesterSummary(row: LibrarianEntry): string {
  const [first, ...rest] = row.requesters;
  if (!first) return "-";
  return rest.length ? `${first.name} 외 ${rest.length}명` : first.name;
}

function RejectModal({ count, onConfirm, onClose, failure }: { count: number; failure?: string; onConfirm: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = () => {
    if (!reason.trim()) {
      setError("신청한 학생에게 전달할 반려 사유를 입력해 주세요.");
      return;
    }
    onConfirm(reason);
  };

  return (
    <Modal title={`${count}건 반려`} submitLabel="반려" onSubmit={handleSubmit} onClose={onClose}>
      <div className="field">
        <label htmlFor="reject-reason" className="field__label">반려 사유</label>
        <textarea id="reject-reason" className="input" rows={3} placeholder="예: 이미 비슷한 도서를 소장하고 있어요" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        <span className="cell-sub">신청한 학생의 알림에 그대로 표시돼요.</span>
      </div>
      {(failure || error) && <p className="form-error" role="alert">{failure || error}</p>}
    </Modal>
  );
}

export function Requests() {
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>("latest");
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState<string[] | null>(null);
  const [remote, setRemote] = useState<AdminBooks | null>(null);
  const [selectedRemote, setSelectedRemote] = useState<ReadonlyMap<string, LibrarianEntry>>(new Map());
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    librarianApi.books(new URLSearchParams({ ...filters, sort, page: String(page), pageSize: String(PAGE_SIZE) }))
      .then((result) => {
        if (!active) return;
        setRemote(result);
        setSelectedRemote((previous) => {
          const current = new Map(previous);
          for (const row of result.items) if (current.has(row.book.id)) current.set(row.book.id, row);
          return current;
        });
      }).catch((failure: Error) => { if (active) { setError(failure.message); setRemote(null); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, sort, page, revision]);

  const pageCount = Math.max(1, Math.ceil((remote?.total ?? 0) / PAGE_SIZE));
  const currentPage = remote?.page ?? 1;
  const visible = remote?.items ?? [];
  const selectedRows = [...selectedRemote.values()];
  const allVisibleSelected = visible.length > 0 && visible.every((row) => isSelected(row.book.id));
  const classOptions = remote?.classOptions ?? [];
  const countOf = (status: Status) => remote?.summary[status] ?? 0;
  function isSelected(id: string) { return selectedRemote.has(id); }
  const selectedIdsFor = (action: Action) =>
    selectedRows.filter((row) => row.review.status === (action === "purchased" ? "approved" : "pending")).map((row) => row.book.id);

  const applyFilters = (next: Filters) => {
    setError("");
    setSelectedRemote(new Map());
    setFilters(next);
    setDraft(next);
    setPage(1);
  };

  const toggle = (ids: string[], on: boolean) => {
    setSelectedRemote((previous) => {
      const next = new Map(previous);
      if (on) {
        for (const row of visible) if (ids.includes(row.book.id)) next.set(row.book.id, row);
      } else for (const id of ids) next.delete(id);
      return next;
    });
  };

  async function applyRemote(ids: string[], change: () => Promise<{ changed: number }>) {
    if (busy || ids.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const result = await change();
      if (!result.changed) setError("처리할 수 있는 도서가 없어요.");
      else if (result.changed < ids.length) setError(`${result.changed}건 처리했어요. 나머지 도서의 상태를 확인해 주세요.`);
      toggle(ids, false);
      setRejecting(null);
      setRevision((n) => n + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "처리하지 못했어요.");
    } finally { setBusy(false); }
  }

  const act = (ids: string[], action: Action, reason?: string) => {
    if (busy) return;
    if (action === "rejected" && reason === undefined) { setError(""); setRejecting(ids); return; }
    void applyRemote(ids, () => librarianApi.changeStatus(ids, action, reason));
  };

  const revert = (ids: string[]) => { void applyRemote(ids, () => librarianApi.revert(ids)); };

  const handleExport = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { status: _status, ...selection } = filters;
      downloadBlob(await librarianApi.schoolExport({ ...selection, sort }), `구입예정도서목록_${fileStamp()}.xlsx`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "엑셀을 내보내지 못했어요."); }
    finally { setBusy(false); }
  };

  const bulkButton = (action: Action, label: string) => {
    const ids = selectedIdsFor(action);
    return (
      <button type="button" className="btn btn--sm" disabled={loading || busy || ids.length === 0} onClick={() => act(ids, action)}>
        {label}
      </button>
    );
  };

  return (
    <main className="main" style={{ gap: 18, paddingTop: 28 }}>
      <div className="row row--end">
        <div>
          <h1 className="page-title">신청 도서 목록</h1>
          <p className="page-desc">학생들이 신청한 도서를 검토하고 조치하세요.</p>
        </div>
        <div className="spacer" />
        <button type="button" className="btn btn--primary" disabled={busy || loading || !remote?.summary.approved} onClick={() => void handleExport()}>
          <DownloadIcon />
          승인 도서 발주 엑셀
        </button>
      </div>

      <div className="card summary">
        <span>전체 <b>{remote?.summary.total ?? 0}</b>건</span>
        {STATUSES.map((status) => (
          <div key={status} className="summary__item">
            <StatusBadge status={status} />
            <span><b>{countOf(status)}</b>건</span>
          </div>
        ))}
        <div className="spacer" />
        <label className="summary__item">
          정렬
          <select
            className="input input--sm"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as Sort);
              setPage(1);
            }}
          >
            <option value="latest">최신순</option>
            <option value="count">신청 수 순</option>
            <option value="title">도서명순</option>
          </select>
        </label>
      </div>

      <form
        className="card filters"
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters(draft);
        }}
      >
        <div className="field">
          <label htmlFor="f-status" className="field__label field__label--sm">상태</label>
          <select id="f-status" className="input input--sm" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Filters["status"] })}>
            <option value="all">전체</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>{STATUS_LABEL[status]}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-from" className="field__label field__label--sm">신청 기간</label>
          <div className="row" style={{ gap: 6 }}>
            <input id="f-from" className="input input--sm" type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
            <span>~</span>
            <input aria-label="종료일" className="input input--sm" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="f-class" className="field__label field__label--sm">학년/반</label>
          <select id="f-class" className="input input--sm" value={draft.classNo} onChange={(e) => setDraft({ ...draft, classNo: e.target.value })}>
            <option value="all">전체</option>
            {classOptions.map((classNo) => (
              <option key={classNo} value={classNo}>{classNo}</option>
            ))}
          </select>
        </div>
        <div className="field grow" style={{ minWidth: 200 }}>
          <label htmlFor="f-q" className="field__label field__label--sm">검색</label>
          <input id="f-q" className="input input--sm" type="text" placeholder="도서명, 저자, 학생 이름/학번" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
        </div>
        <button type="submit" className="btn btn--dark">적용</button>
        <button type="button" className="btn" onClick={() => applyFilters(NO_FILTERS)}>초기화</button>
      </form>

      <div className="bulkbar" aria-live="polite">
        <span><b>{selectedRows.length}</b>건 선택됨</span>
        <div className="spacer" />
        {bulkButton("approved", "일괄 승인")}
        {bulkButton("rejected", "일괄 반려")}
        {bulkButton("purchased", "구매완료 처리")}
        <button
          type="button"
          className="btn btn--sm"
          disabled={busy || loading || selectedRows.every((row) => row.review.status === "pending")}
          onClick={() => revert(selectedRows.filter((row) => row.review.status !== "pending").map((row) => row.book.id))}
        >
          한 단계 되돌리기
        </button>
      </div>

      {!rejecting && error && <p className="form-error" role="alert">{error}</p>}
      <Table
        columns="44px 2.2fr 1fr 0.8fr 0.7fr 1.1fr 0.8fr 90px 100px minmax(176px, 1.3fr)"
        minWidth={1160}
        head={[
          <input type="checkbox" className="checkbox" aria-label="이 페이지 전체 선택" checked={allVisibleSelected} onChange={(e) => toggle(visible.map((row) => row.book.id), e.target.checked)} />,
          "도서", "ISBN", "가격", "신청 수", "신청 학생", "최근 신청", "검토 결과", "구매 여부", "조치",
        ]}
      >
        {(loading || visible.length === 0) && <p className="empty">{loading ? "불러오는 중…" : "조건에 맞는 신청 도서가 없어요."}</p>}
        {!loading && visible.map((row) => {
          const { book, review } = row;
          const rowSelected = isSelected(book.id);
          const ownershipUnknown = book.ownership === "UNKNOWN";
          const ownershipHintId = `ownership-hint-${book.id}`;
          return (
            <div key={book.id} className={`table__row${ownershipUnknown ? " table__row--ownership-unknown" : ""}${rowSelected ? " table__row--selected" : ""}`} role="row">
              <div role="cell">
                <input type="checkbox" className="checkbox" aria-label={`${book.title} 선택`} checked={rowSelected} onChange={(e) => toggle([book.id], e.target.checked)} />
              </div>
              <div role="cell">
                <div style={{ fontWeight: 600 }}>{book.title}</div>
                <div className="cell-sub">{book.author} · {book.publisher}</div>
                {ownershipUnknown && (
                  <span className="ownership-warning" tabIndex={0} aria-describedby={ownershipHintId}>
                    소장 미확인
                    <span id={ownershipHintId} className="ownership-warning__hint" role="tooltip">
                      소장 미확인 도서예요. 처리 전에 교내 소장 여부를 확인해 주세요.
                    </span>
                  </span>
                )}
                {review.status === "rejected" && review.reason && <div className="cell-sub">사유: {review.reason}</div>}
              </div>
              <div role="cell" className="cell-sm">{book.isbn}</div>
              <div role="cell">{won(book.price)}</div>
              <div role="cell"><b>{row.requests.length}</b>명</div>
              <div role="cell" className="cell-sm" title={row.requesters.map((u) => `${u.name} (${u.classNo ?? "-"})`).join(", ")}>
                {requesterSummary(row)}
              </div>
              <div role="cell" className="cell-sm">{formatShortDate(row.latestAt)}</div>
              <div role="cell"><StatusBadge status={reviewStatus(review.status)} /></div>
              <div role="cell">
                {review.status === "purchased" ? <StatusBadge status="purchased" /> : <span className="muted">{purchaseLabel(review.status)}</span>}
              </div>
              <div role="cell">
                <div className="cell-actions">
                  {review.status === "pending" && (
                    <>
                      <button type="button" className="btn btn--xs" disabled={busy} onClick={() => act([book.id], "approved")}>승인</button>
                      <button type="button" className="btn btn--xs" disabled={busy} onClick={() => act([book.id], "rejected")}>반려</button>
                    </>
                  )}
                  {review.status === "approved" && (
                    <button type="button" className="btn btn--xs" disabled={busy} onClick={() => act([book.id], "purchased")}>구매완료</button>
                  )}
                  {review.status !== "pending" && (
                    <button type="button" className="btn btn--xs" disabled={busy} aria-label={`${book.title} ${REVERT_LABEL[review.status]}`} onClick={() => revert([book.id])}>
                      {REVERT_LABEL[review.status]}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </Table>

      <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} />

      {rejecting && <RejectModal failure={error} count={rejecting.length} onConfirm={(reason) => act(rejecting, "rejected", reason)} onClose={() => setRejecting(null)} />}
    </main>
  );
}
