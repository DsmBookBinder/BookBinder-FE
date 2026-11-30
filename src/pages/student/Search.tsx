import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { BookCover, HoldingTag, Pagination, Segmented } from "../../components/ui";
import { won } from "../../lib/format";
import { studentApi, type ServerBook } from "../../student-api/api";

type Scope = "all" | "owned";
type Sort = "relevance" | "popular";

const PAGE_SIZE = 5;

const SCOPE_OPTIONS: { value: Scope; label: string }[] = [
  { value: "all", label: "전체 도서" },
  { value: "owned", label: "교내 소장" },
];

const DISABLED_LABEL = { owned: "소장 중", requested: "신청 완료", rejected: "반려된 도서", unknown: "소장 여부 확인 불가" } as const;

export function Search() {
  const [params, setParams] = useSearchParams();

  // 검색 조건을 주소에 두어, 상세 화면에서 뒤로 왔을 때 그대로 남게 한다
  const query = (params.get("q") ?? "").trim();
  const scope: Scope = params.get("scope") === "all" ? "all" : "owned";
  const sort: Sort = params.get("sort") === "popular" ? "popular" : "relevance";
  const [input, setInput] = useState(query);
  useEffect(() => { setInput(query); }, [query]);
  const requestedPage = Number(params.get("page"));
  const requested = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 1_000_000_000 ? requestedPage : 1;
  const waiting = scope === "all" && !query;
  const [remote, setRemote] = useState<Awaited<ReturnType<typeof studentApi.searchPage>> | null>(null);
  const [ranking, setRanking] = useState<{ book: ServerBook; count: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setRemote(null);
    setError("");
    if (waiting) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    studentApi.searchPage(query, scope, requested, PAGE_SIZE, sort).then((result) => {
      if (active) setRemote(result);
    }).catch((failure: Error) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [waiting, query, scope, sort, requested]);

  useEffect(() => {
    let active = true;
    studentApi.popularEntries().then(({ items }) => { if (active) setRanking(items); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: input.trim() });
  };

  const total = remote?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = remote?.page ?? 1;
  const visible = waiting ? [] : (remote?.items ?? []).map((book) => ({
    book, count: book.requestCount ?? 0, state: book.requestState ?? "unknown" as const,
  }));
  const popular = waiting ? [] : ranking;

  return (
    <main className="main">
      <div>
        <h1 className="page-title">도서 검색 / 신청</h1>
        <p className="page-desc">찾는 책이 교내에 없으면 바로 신청할 수 있어요.</p>
      </div>

      <form className="searchbar" role="search" onSubmit={handleSubmit}>
        <Segmented large label="검색 범위" options={SCOPE_OPTIONS} value={scope} onChange={(value) => update({ scope: value === "owned" ? "" : value })} />
        <label htmlFor="q" className="sr-only">
          검색어
        </label>
        <div className="searchbox">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input id="q" type="search" placeholder="제목, 저자, 키워드로 검색" value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <button type="submit" className="btn btn--dark btn--tall">
          검색
        </button>
      </form>

      <div className="search-layout">
        <section className="card card--flush results" aria-label="검색 결과">
          <div className="results__head">
            <span>
              {loading ? "검색 중…" : <>검색 결과 <b>{total.toLocaleString("ko-KR")}</b>건</>}
            </span>
            <div className="spacer" />
            <span>정렬:</span>
            <button type="button" className="sort-option" aria-pressed={sort === "relevance"} onClick={() => update({ sort: "" })}>
              정확도순
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" className="sort-option" aria-pressed={sort === "popular"} onClick={() => update({ sort: "popular" })}>
              신청 많은 순
            </button>
          </div>

          {error && !waiting && <p className="empty form-error" role="alert">{error}</p>}
          {!loading && !error && visible.length === 0 && (
            <p className="empty">
              {waiting ? "검색어를 입력해 주세요." : query ? `‘${query}’에 맞는 도서를 찾지 못했어요.` : "표시할 도서가 없어요."}
              {scope === "owned" && " 전체 도서에서 다시 검색해 보세요."}
            </p>
          )}

          {visible.map(({ book, count, state }) => (

              <article key={book.id} className="result">
                <BookCover src={book.cover} title={book.title} />
                <div className="result__body">
                  <div className="result__title">
                    <Link to={`/books/${book.id}`} className="ellipsis">
                      {book.title}
                    </Link>
                    {scope === "all" && (book.ownership === "UNKNOWN" || state === "unknown" ? <span className="tag">소장 미확인</span> : <HoldingTag owned={book.owned} />)}
                  </div>
                  <span>
                    {book.author || "저자 미상"} · {book.publisher || "출판사 미상"}{book.year ? ` · ${book.year}` : ""}
                  </span>
                  {book.libraryStatus && <span>교내 목록 반출 당시: {book.libraryStatus}</span>}
                  <span>{won(book.price)}</span>
                </div>
                {scope === "all" && <div className="result__side">
                  <span>
                    신청 <b>{count}</b>명
                  </span>
                  {state === "available" ? (
                    <Link to={`/books/${book.id}`} className="btn btn--primary btn--sm">
                      신청하기
                    </Link>
                  ) : (
                    <button type="button" className="btn btn--sm" disabled>
                      {DISABLED_LABEL[state]}
                    </button>
                  )}
                </div>}
              </article>
          ))}
        </section>

        <aside className="sidebar">
          <div className="card card--pad">
            <h2 style={{ fontSize: 16 }}>많이 신청된 도서</h2>
            {popular.length === 0 ? (
              <p className="page-desc">아직 신청된 도서가 없어요.</p>
            ) : (
              <ol className="rank">
                {popular.map(({ book, count }, i) => (
                  <li key={book.id}>
                    <span className="rank__no">{i + 1}</span>
                    <Link to={`/books/${book.id}`} className="ellipsis">
                      {book.title}
                    </Link>
                    <span className="rank__count">{count}명</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <p className="card card--note">
            교내 소장 목록을 먼저 확인해 주세요. 소장 미확인 도서도 신청할 수 있고, 관리자가 소장 여부를 확인해요.
          </p>
        </aside>
      </div>

      {!waiting && !loading && !error && <Pagination page={page} pageCount={pageCount} showTotal onChange={(n) => setParams({ ...Object.fromEntries(params), page: String(n) })} />}
    </main>
  );
}
