"use client";
import { useState, useEffect } from "react";
import { UsersRound, Copy, Check } from "lucide-react";
import type { Cart } from "../lib/cart";
export async function groupRequest(data: unknown, token = "") {
  const res = await fetch("/api/group", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
export function GroupControls({
  token,
  update,
  busy,
  revision,
}: {
  token: string;
  update: (cart: Cart) => void;
  busy: boolean;
  revision: number;
}) {
  const [active, setActive] = useState(false);
  const [url, setUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (busy || loading) return;
    let live = true;
    async function refresh() {
      try {
        const result = await groupRequest({ action: "status" }, token);
        if (!live) return;
        setActive(result.active);
        if (!result.active) setUrl("");
        if (result.cart.revision > revision) {
          update(result.cart);
          setNotice("Cart updated. Check the new total before ordering.");
        }
      } catch {
        if (live) setNotice("Couldn’t refresh the group. Reopen your cart.");
      }
    }
    void refresh();
    const timer = active ? setInterval(refresh, 5000) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [token, busy, loading, active, revision, update]);
  async function change(action: "start" | "close") {
    setLoading(true);
    setNotice("");
    setCopied(false);
    try {
      const result = await groupRequest({ action }, token);
      setActive(result.active);
      setUrl(result.key ? location.origin + "/group#" + result.key : "");
      update(result.cart);
      if (!result.active) setNotice("Link closed. Items stay in your cart.");
    } catch {
      setNotice("Couldn’t change the invite. Try again.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="groupBox" aria-label="Group order">
      <div className="row">
        <button
          type="button"
          className="bonusLink"
          disabled={busy || loading}
          onClick={() => change("start")}
        >
          <UsersRound size={19} />
          {active ? "Replace invite link" : "Start a group order"}
        </button>
        {active && (
          <button
            type="button"
            className="bonusLink"
            disabled={busy || loading}
            onClick={() => change("close")}
          >
            End invite
          </button>
        )}
      </div>
      {active && (
        <p>
          Anyone with the link can add dishes for 30 minutes. Only you can check
          out. Replacing the link ends the old one.
        </p>
      )}
      {url && (
        <div className="copyRow">
          <input
            aria-label="Group invite link"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            className="bonusLink"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              } catch {
                setNotice("Select the link and copy it manually.");
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
