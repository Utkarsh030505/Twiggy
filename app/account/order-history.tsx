import { useEffect, useState } from "react";
import { ReceiptText } from "lucide-react";
import type { orderHistory } from "../../lib/orders";

type History = Awaited<ReturnType<typeof orderHistory>>;
const date = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function OrderHistory() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<History>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/profile/orders?page=" + page, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [page, retry]);

  function changePage(next: number) {
    setData(undefined);
    setError("");
    setPage(next);
    setRetry((n) => n + 1);
  }

  return (
    <section className="history" aria-labelledby="history-heading">
      <h1 id="history-heading">Order history</h1>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button className="link" onClick={() => changePage(page)}>
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">Loading orders…</p>
      ) : !data.orders.length ? (
        <div className="historyEmpty">
          <ReceiptText size={32} aria-hidden="true" />
          <h2>No orders yet</h2>
          <p>Your orders will appear here once you place them.</p>
        </div>
      ) : (
        <>
          <ol>
            {data.orders.map((o) => (
              <li key={o.id}>
                <div className="historyLine">
                  <h2>{o.restaurant}</h2>
                  <strong>₹{o.total.toLocaleString("en-IN")}</strong>
                </div>
                <p>
                  {o.items.map((i) => i.quantity + " × " + i.name).join(", ")}
                </p>
                <div className="historyLine">
                  <time dateTime={o.placed}>
                    {date.format(new Date(o.placed))} IST
                  </time>
                  <span data-status={o.status}>
                    {o.status.toLowerCase().replaceAll("_", " ")}
                  </span>
                </div>
              </li>
            ))}
          </ol>
          <div className="historyLine">
            {page > 1 && (
              <button className="link" onClick={() => changePage(page - 1)}>
                ← Newer orders
              </button>
            )}
            {data.more && (
              <button className="link" onClick={() => changePage(page + 1)}>
                Older orders →
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
