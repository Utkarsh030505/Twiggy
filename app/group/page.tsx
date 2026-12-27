"use client";
import { useEffect, useState, useCallback } from "react";
import { Plus, UsersRound, RefreshCw } from "lucide-react";
import { groupRequest } from "../group-controls";
import { Mark } from "../mark";
type Menu = {
  restaurant: string;
  revision: number;
  dishes: {
    id: string;
    name: string;
    price: number;
    diet: string;
    allergens: string[];
    quantity: number;
    available: boolean;
  }[];
};
export default function Group() {
  const [menu, setMenu] = useState<Menu>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (add?: { dish: string; revision: number }) => {
    const key = location.hash.slice(1);
    if (!key) {
      setNotice("Open the full invite link from your host.");
      return;
    }
    setBusy(true);
    try {
      const result = await groupRequest({ key, add });
      setMenu(result);
      setNotice(
        add ? "Added to the group cart. Your host will review the order." : "",
      );
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : "Couldn’t load the cart. Refresh and try again.",
      );
      setMenu(undefined);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    const refresh = () => void load();
    refresh();
    window.addEventListener("hashchange", refresh);
    return () => window.removeEventListener("hashchange", refresh);
  }, [load]);
  return (
    <main className="market guest">
      <div className="row">
        <span className="logo">
          <Mark />
          twiggy
        </span>
        <button className="bonusLink" disabled={busy} onClick={() => load()}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      <h1>{menu?.restaurant ?? "Group order"}</h1>
      <p className="guestIntro">
        <UsersRound size={21} /> Add dishes to the shared cart. Only the host
        can remove items or place the order.
      </p>
      <p>Host preferences apply. Check allergen labels for your own needs.</p>
      <p role="status">{busy ? "Updating cart…" : notice}</p>
      {menu?.dishes.map((d) => (
        <div key={d.id} className="item">
          <div>
            <strong>{d.name}</strong>
            <p>
              ₹{d.price} · {d.diet}
              {d.quantity ? " · " + d.quantity + " in cart" : ""}
            </p>
            <small>
              {d.allergens.length
                ? "Contains " + d.allergens.join(", ").replaceAll("_", " ")
                : "No listed allergens"}
            </small>
          </div>
          <button
            className="bonusLink"
            aria-label={"Add " + d.name}
            disabled={busy || !d.available}
            onClick={() => load({ dish: d.id, revision: menu.revision })}
          >
            {d.available ? (
              <>
                <Plus size={16} />
                Add
              </>
            ) : (
              "Over budget"
            )}
          </button>
        </div>
      ))}
    </main>
  );
}
