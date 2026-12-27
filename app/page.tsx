"use client";
import {Dictate,ReadReply} from "./voice";
import {GroupControls} from "./group-controls";
import {mealIdea} from "../lib/meal";
import Image from "next/image";
import { Mark } from "./mark";
import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  ArrowUp,
  Bike,
  ChefHat,
  CircleCheck,
  CircleX,
  MapPinned,
  ChevronDown,
  ShoppingBag,
  Sparkles,
  Star,
  SlidersHorizontal,
  X,
  MapPin,
  UserRound,
  Heart,
  Search,
  Clock3,
  Minus,
  Plus,
  Check,
  ArrowRight,
  Leaf,
  Flame,
} from "lucide-react";
import { cities, type Profile } from "../lib/profile";
import type { Cart } from "../lib/cart";

const orderStages = {
  PLACED: ["Order placed", ShoppingBag],
  ACCEPTED: ["Order accepted", CircleCheck],
  PREPARING: ["Preparing your food", ChefHat],
  OUT_FOR_DELIVERY: ["Out for delivery", Bike],
  DELIVERED: ["Order delivered", CircleCheck],
  CANCELLED: ["Order cancelled", CircleX],
} as const;

type OrderSummary = {
  order_id: string;
  status: keyof typeof orderStages;
  can_cancel: boolean;
  items: Cart["items"];
  total: number;
};

function RecentOrder({ order, busy, send }: {
  order?: OrderSummary;
  busy: boolean;
  send: (text: string) => void;
}) {
  const [title, Icon] = order ? orderStages[order.status] : ["Last order", ShoppingBag];
  const finished = order?.status === "CANCELLED" || order?.status === "DELIVERED";
  const count = order?.items.reduce((n, item) => n + item.quantity, 0);
  return (
    <section className="recentOrder" aria-label="Last order">
      <div className="orderSummary" role="status">
        <span className="orderIcon"><Icon size={23} aria-hidden="true" /></span>
        <div>
          <h3>{title}</h3>
          {order && <p>{count} {count === 1 ? "item" : "items"} · ₹{order.total}</p>}
        </div>
      </div>
      {!finished && (
        <div className="orderActions">
          <button disabled={busy} onClick={() => send("Track")}>
            <MapPinned size={17} aria-hidden="true" /> Track order
          </button>
          {order?.can_cancel && (
            <button disabled={busy} onClick={() => send("Cancel order")}>Cancel order</button>
          )}
        </div>
      )}
    </section>
  );
}

type Dish = Cart["items"][number];
type Restaurant = {
  id: string;
  name: string;
  rating: number;
  cuisine: string;
  dishes: Omit<Dish, "quantity" | "subtotal">[];
};
type Chat = {
  version: number;
  conversation: string;
  interrupt: string | null;
  messages: { who: string; text: string }[];
  decision: null | { reason: string; expires?: string; revision?: number };
  lastOrder?: string;
};
type Edit = {
  dish_id: string;
  operation: "add" | "set" | "remove";
  quantity?: number;
  expected_revision?: number;
};
type Job = { text: string; edit?: Edit };
const pictures: Record<string, number[]> = {
  "South Indian": [0, 5],
  "North Indian": [1, 6, 10, 11],
  Chinese: [2, 9],
  "Street Food": [3, 8],
  Desserts: [4, 7, 15],
  Healthy: [13],
  Seafood: [14],
  Biryani: [12],
};
const suggestions = [
  "Spicy food under ₹300",
  "Dessert under ₹150",
];
function Photo({ index }: { index: number }) {
  return (
    <span className="photo" aria-hidden="true">
      <span
        style={{
          backgroundPosition: `${((index % 4) * 100) / 3}% ${(Math.floor(index / 4) * 100) / 3}%`,
        }}
      />
    </span>
  );
}
const empty: Chat = {
  version: 0,
  conversation: "",
  interrupt: null,
  messages: [],
  decision: null,
};
function word(s: string) {
  return s.replaceAll("_", " ").toLowerCase();
}
export default function Market() {
  const [idea,setIdea]=useState("");
  useEffect(()=>{
    const refresh=()=>setIdea(mealIdea(new Date()));
    refresh();
    const timer=setInterval(refresh,60000);
    return ()=>clearInterval(timer);
  },[]);
  const [city, setCity] = useState("Bengaluru"),
    [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("All"),
    [veg, setVeg] = useState(false),
    [fast, setFast] = useState(false),
    [top, setTop] = useState(false),
    [saved, setSaved] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [menu, setMenu] = useState<Restaurant>(),
    [panel, setPanel] = useState(""),
    [question, setQuestion] = useState("");
  const [web, setWeb] = useState(false),
    [profile, setProfile] = useState<Profile | null>(null),
    [token, setToken] = useState("");
  const [cart, setCart] = useState<Cart>(),
    [chat, setChat] = useState<Chat>(empty),
    [tools, setTools] = useState<string[]>([]),
    [draft, setDraft] = useState(""),
    [busy, setBusy] = useState(false),
    [issue, setIssue] = useState(""),
    [order, setOrder] = useState<OrderSummary>();
  const sheet = useRef<HTMLDialogElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    feed = useRef<HTMLDivElement>(null);
  const queued = useRef<Job | null>(null);
  const [ready, setReady] = useState(false);
  const run = useCallback(
    async (job?: Job, bearer = "", state = empty): Promise<Chat> => {
      setBusy(true);
      setIssue("");
      setTools([]);
      setDraft("");
      let latest = state;
      try {
        const res = await fetch("/api/genie", {
          method: job ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
          },
          body: job
            ? JSON.stringify({
                ...job,
                reply: crypto.randomUUID(),
                version: state.version,
                conversation: state.conversation,
                interrupt: state.interrupt,
              })
            : undefined,
        });
        if (!res.ok || !res.body) {
          if (res.status === 401 && bearer) {
            sessionStorage.removeItem("demo");
            setToken("");
            setProfile(null);
            setChat(empty);
            setCart(undefined);
            setPanel("access");
          }
          throw Error((await res.json()).error || "Session unavailable.");
        }
        const reader = res.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop()!;
          for (const line of lines) {
            const e = JSON.parse(line);
            if (e.error) throw Error(e.error);
            if (e.cart) setCart(e.cart);
            if (e.order) setOrder(e.order);
            if (e.tool && job) setTools((prev) => [...prev, e.tool]);
            if (e.delta) {
              setDraft((prev) => prev + e.delta);
              await new Promise((resolve) => setTimeout(resolve, 40));
            }
            if (e.state) {
              latest = e.state;
              setChat(latest);
              setDraft("");
            }
          }
        }
        return latest;
      } catch (e) {
        setIssue(e instanceof Error ? e.message : "Connection interrupted.");
        return empty;
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  useEffect(() => {
    let live = true;
    async function start() {
      const r = await fetch("/api/profile");
      const account = r.ok ? await r.json() : null;
      if (!live) return;
      setFavorites(JSON.parse(localStorage.getItem("saved") || "[]"));
      const demo =
        !account && JSON.parse(sessionStorage.getItem("demo") || "null");
      const p = account?.profile || demo?.profile;
      if (account) sessionStorage.removeItem("demo");
      setWeb(!!account);
      if (p) {
        setCity(p.city);
        setProfile(p);
        setToken(demo?.token || "");
        await run(undefined, demo?.token);
      }
      setReady(true);
    }
    start().catch(() => {
      setIssue("Could not open your session.");
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, [run]);
  useEffect(() => {
    let live = true;
    fetch("/api/catalogue?city=" + encodeURIComponent(city))
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((rows) => {
        if (live) {
          setRestaurants(rows);
          setLoading(false);
        }
      })
      .catch(() => {
        if (live) {
          setError("We couldn’t load restaurants. Please refresh.");
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [city]);
  useEffect(() => {
    const d = sheet.current!;
    if (panel) {
      if (!d.open) d.showModal();
      if (scroll.current) scroll.current.scrollTop = 0;
    } else d.close();
  }, [panel]);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [chat, draft, panel, tools]);
  function open(job?: Job, mode = "chat") {
    if (!ready || busy) return;
    if (!profile) {
      setIssue("");
      queued.current = job ?? null;
      setPanel("access");
      return;
    }
    setPanel(mode);
    if (job && !busy) {
      setQuestion("");
      void run(job, token, chat);
    } else if (!job && !busy) void run(undefined, token);
  }
  async function demo() {
    setBusy(true);
    try {
      const p = {
        diet: "veg",
        city,
        budget: 500,
        allergens: [],
        address: city + " demo delivery point",
      } as Profile;
      const res = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: p.diet,
          city,
          budget: p.budget,
          allergens: [],
        }),
      });
      if (!res.ok) throw Error();
      const { token: t } = await res.json();
      sessionStorage.setItem("demo", JSON.stringify({ profile: p, token: t }));
      setProfile(p);
      setToken(t);
      setPanel("chat");
      const state = await run(undefined, t);
      if (queued.current && state.conversation) {
        setQuestion("");
        await run(queued.current, t, state);
      }
      queued.current = null;
    } catch {
      setIssue("Demo unavailable. Please try again.");
      setBusy(false);
    }
  }
  function send(text: string) {
    if (text.trim()) open({ text: text.trim() });
  }
  function edit(
    dish_id: string,
    operation: Edit["operation"],
    quantity?: number,
  ) {
    open(
      {
        text:
          operation === "remove"
            ? "Remove item"
            : operation === "add"
              ? "Add to cart"
              : "Change quantity",
        edit: {
          dish_id,
          operation,
          quantity,
          expected_revision: cart?.revision,
        },
      },
      "cart",
    );
  }
  function clear() {
    setCategory("All");
    setVeg(false);
    setFast(false);
    setSaved(false);
    setTop(false);
    setQuery("");
  }
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) || 0;
  const categories = [
    "All",
    ...Object.keys(pictures).filter((c) =>
      restaurants.some((r) => r.cuisine === c),
    ),
  ];
  const seen: Record<string, number> = {};
  const list = restaurants
    .slice()
    .sort((a, b) => b.rating - a.rating)
    .map((r) => {
      const pos = seen[r.cuisine] ?? 0;
      seen[r.cuisine] = pos + 1;
      const pics = pictures[r.cuisine];
      const matches = r.dishes.filter(
        (d) =>
          (!veg || d.veg_type === "veg") &&
          (!fast || d.eta_minutes <= 30) &&
          [d.name, r.cuisine, r.name].some((s) =>
            s.toLowerCase().includes(query.trim().toLowerCase()),
          ),
      );
      return { ...r, pos, index: pics[pos % pics.length], matches };
    })
    .filter(
      (r) =>
        r.matches.length &&
        (!saved || favorites.includes(r.id)) &&
        (!top || r.rating >= 4.5) &&
        (category === "All" || r.cuisine === category),
    )
    .sort(
      (a, b) =>
        a.pos - b.pos ||
        categories.indexOf(a.cuisine) - categories.indexOf(b.cuisine),
    );
  const decision = chat.decision;
  const disabled = busy || !chat.conversation;
  return (
    <div className="market">
      <header>
        <div className="wrap nav">
          <button className="logo" aria-label="Twiggy home" onClick={clear}>
            <Mark />
            twiggy
          </button>
          <button className="location" onClick={() => setPanel("city")}>
            <MapPin size={19} />
            {city}
            <ChevronDown size={15} />
          </button>
          <label className="search">
            <Search size={20} />
            <input
              type="search"
              aria-label="Search restaurants or dishes"
              placeholder="Search food or places"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCategory("All");
              }}
            />
          </label>
          <button
            aria-label={"Cart, " + count + " items"}
            className="bag"
            disabled={!ready || busy}
            onClick={() => open(undefined, "cart")}
          >
            <ShoppingBag size={21} />
            Cart{count > 0 && <b>{count}</b>}
          </button>
          <Link className="person" href={web ? "/account" : "/account?login"}>
            <UserRound size={19} />
            {web ? "Profile" : "Sign in"}
          </Link>
        </div>
      </header>
      <main className="wrap">
        <section className="hero">
          <Image src="/genie.png" alt="" width={1800} height={900} priority />
          <div>
            <h1>What are you craving?</h1>
            <form
              className="ask"
              onSubmit={(e) => {
                e.preventDefault();
                if (question.trim()) send(question);
                else open();
              }}
            >
              <Sparkles size={23} />
              <input
                aria-label="Ask Genie"
                placeholder="Ask Genie in English or Hinglish…"
                maxLength={500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <Dictate write={setQuestion} disabled={!ready||busy}/>
              <button
                className="orb"
                disabled={!ready || busy}
                aria-label="Open Genie"
              >
                <ArrowUp />
              </button>
            </form>
            <div className="suggest">
              {chat.messages.length > 0 && (
                <button
                  className="resume"
                  disabled={busy}
                  onClick={() => open()}
                >
                  Continue chat
                </button>
              )}
              {[idea,...suggestions].filter(Boolean).map((s) => (
                <button
                  key={s}
                  disabled={!ready || busy}
                  onClick={() => send(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </section>
        <nav className="cuisines" aria-label="Cuisine">
          {categories.map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c === "All" ? (
                <span className="all">
                  <span>🍽️</span>
                </span>
              ) : (
                <Photo index={pictures[c][0]} />
              )}{" "}
              {c === "All" ? "All cuisines" : c}
            </button>
          ))}
        </nav>
        <div className="sectionTitle">
          <h2>
            {query
              ? "Search results"
              : saved
                ? "Saved restaurants"
                : category === "All"
                  ? "Restaurants near you"
                  : category + " restaurants"}
          </h2>
          <div className="filters">
            <button
              onClick={() => setPanel("filters")}
              aria-pressed={top || fast || saved}
            >
              <SlidersHorizontal size={16} />
              Filters
            </button>
            <button aria-pressed={veg} onClick={() => setVeg(!veg)}>
              <Leaf color="#267340" size={17} />
              Veg only
            </button>
            <button
              className="speed"
              aria-pressed={fast}
              onClick={() => setFast(!fast)}
            >
              <Clock3 size={16} />
              30 min or less
            </button>
          </div>
        </div>
        {loading ? (
          <p role="status">Finding restaurants…</p>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : !list.length ? (
          <p>
            No matching restaurants.{" "}
            <button className="link" onClick={clear}>
              Clear filters
            </button>
          </p>
        ) : (
          <div className="gridFood">
            {list.map((r) => {
              const likes = favorites.includes(r.id);
              return (
                <article key={r.id}>
                  <button
                    className="restaurant"
                    onClick={() => {
                      setMenu({ ...r, dishes: r.matches });
                      setPanel("menu");
                    }}
                  >
                    <div className="shot">
                      <Photo index={r.index} />
                      <span className="eta">
                        <Clock3 size={14} />
                        {Math.min(...r.matches.map((d) => d.eta_minutes))} min
                      </span>
                    </div>
                    <div className="row">
                      <h3>{r.name}</h3>
                      <b>
                        <Star size={15} fill="currentColor" />
                        {r.rating.toFixed(1)}
                      </b>
                    </div>
                    <p>
                      {r.cuisine} <span>·</span> From ₹
                      {Math.min(...r.matches.map((d) => d.price))}
                    </p>
                  </button>
                  <button
                    className="heart"
                    aria-label={"Save " + r.name}
                    aria-pressed={likes}
                    onClick={() => {
                      const updated = likes
                        ? favorites.filter((id) => id !== r.id)
                        : [...favorites, r.id];
                      setFavorites(updated);
                      localStorage.setItem("saved", JSON.stringify(updated));
                    }}
                  >
                    <Heart fill={likes ? "#da4317" : "#21180950"} />
                  </button>
                </article>
              );
            })}
          </div>
        )}
        <footer>
          Simulated delivery · Photos illustrate each cuisine. Check dish
          details before ordering.
        </footer>
      </main>
      <dialog
        ref={sheet}
        aria-labelledby="sheetTitle"
        onCancel={() => setPanel("")}
        onClick={(e) => {
          if (e.target === sheet.current) setPanel("");
        }}
      >
        <div className="drawer" ref={scroll}>
          <div className="row head">
            <h2 id="sheetTitle">
              {panel === "menu"
                ? menu?.name
                : panel === "chat"
                  ? "Twiggy Genie"
                  : panel === "cart"
                    ? "Your cart"
                    : panel === "city"
                      ? "Delivery city"
                      : panel === "filters"
                        ? "Filters"
                        : "Start ordering"}
            </h2>
            <button aria-label="Close" onClick={() => setPanel("")}>
              <X />
            </button>
          </div>
          {panel === "access" && (
            <div className="access">
              <Image src="/genie.png" alt="" width={280} height={150} />
              <p>
                {web
                  ? "Save your delivery details and food preferences to start."
                  : "Sign in to use your food preferences, or try a simulated order with a vegetarian profile and a ₹500 budget."}
              </p>
              <Link
                href={web ? "/account" : "/account?login"}
                className="action"
              >
                {web ? "Set preferences" : "Sign in"}
              </Link>
              {!web && (
                <>
                  <Link className="outline" href="/account">
                    Create an account
                  </Link>
                  <button className="link" disabled={busy} onClick={demo}>
                    Try a demo in {city} <ArrowRight size={16} />
                  </button>
                </>
              )}
            </div>
          )}
          {panel === "city" &&
            (profile ? (
              token ? (
                <button
                  className="outline"
                  onClick={() => {
                    sessionStorage.removeItem("demo");
                    location.reload();
                  }}
                >
                  End demo to change city
                </button>
              ) : (
                <Link className="action" href="/account">
                  Change delivery profile
                </Link>
              )
            ) : (
              cities.map((c) => (
                <button
                  className="item"
                  key={c}
                  onClick={() => {
                    clear();
                    setCity(c);
                    setPanel("");
                    setLoading(c !== city);
                  }}
                >
                  {c}
                  {city === c && <Check />}
                </button>
              ))
            ))}
          {panel === "filters" && (
            <>
              {[
                ["Vegetarian dishes", veg, setVeg],
                ["30 minutes or less", fast, setFast],
                ["Rated 4.5 or higher", top, setTop],
                ["Saved restaurants", saved, setSaved],
              ].map(([label, val, change]) => (
                <label className="item" key={String(label)}>
                  {String(label)}
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={() => {
                      if (typeof change === "function") change(!val);
                    }}
                  />
                </label>
              ))}
              <button className="action" onClick={() => setPanel("")}>
                Show {list.length} restaurants
              </button>
              <button className="outline" onClick={clear}>
                Reset filters
              </button>
            </>
          )}
          {panel === "menu" &&
            menu?.dishes.map((d) => (
              <div className="item" key={d.id}>
                <div>
                  <strong>{d.name}</strong>
                  <p>
                    ₹{d.price} · {d.eta_minutes} min · {d.veg_type}{" "}
                    {d.spice_level >= 4 && <Flame size={15} />}
                  </p>
                  <small>
                    {d.allergens.length
                      ? "Contains " + d.allergens.map(word).join(", ")
                      : "No listed allergens"}
                    {d.jain_friendly ? " · Jain" : ""}
                  </small>
                </div>
                <button
                  className="add"
                  disabled={!ready || busy}
                  onClick={() => edit(d.id, "add")}
                >
                  Add <Plus size={15} />
                </button>
              </div>
            ))}
          {["chat", "cart"].includes(panel) && (
            <>
              {panel === "chat" && (
                <div className="feed" ref={feed} aria-live="polite">
                  {!chat.messages.length && !busy && (
                    <p>
                      Tell me what you’d like, your budget and anything to
                      avoid. English or Hinglish works.
                    </p>
                  )}
                  {chat.messages.map((m, i) => (
                    <p className={m.who} key={i}>
                      {m.text}
                    </p>
                  ))}
                  {busy && <p>{draft || "Checking…"}</p>}
                </div>
              )}
              {panel==="chat"&&!busy&&chat.messages.at(-1)?.who==="genie"&&<ReadReply key={chat.version} text={chat.messages.at(-1)!.text}/>}
              {tools.length > 0 && (
                <small className="trace">{tools.map(word).join(" → ")}</small>
              )}
              {chat.lastOrder && (
                <RecentOrder
                  order={order?.order_id === chat.lastOrder ? order : undefined}
                  busy={busy}
                  send={send}
                />
              )}
              {cart && count > 0 ? (
                <section className="basket">
                  <h3>{cart.restaurant_name}</h3>
                  {cart.items.map((i) => (
                    <div className="item" key={i.id}>
                      <span>
                        {i.name}
                        <br />₹{i.subtotal}
                      </span>
                      <div className="step">
                        <button
                          disabled={disabled}
                          aria-label={"Decrease " + i.name}
                          onClick={() =>
                            i.quantity === 1
                              ? edit(i.id, "remove")
                              : edit(i.id, "set", i.quantity - 1)
                          }
                        >
                          <Minus size={15} />
                        </button>
                        {i.quantity}
                        <button
                          disabled={disabled}
                          aria-label={"Increase " + i.name}
                          onClick={() => edit(i.id, "set", i.quantity + 1)}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="row">
                    <strong>Total ₹{cart.total}</strong>
                    {cart.eta_minutes} min
                  </div>
                  <p>
                    {profile?.address} · {profile?.city}
                  </p>
                  {cart.issues.length > 0 && (
                    <p role="alert">{cart.issues.join(", ")}</p>
                  )}
                </section>
              ) : (
                panel === "cart" && (
                  <div className="emptyCart">
                    <span aria-hidden="true"><ShoppingBag size={32} strokeWidth={1.7} /></span>
                    <h3>Your cart is empty</h3>
                    <p>Browse restaurants or ask Genie for ideas.</p>
                  </div>
                )
              )}
              {cart&&count>0&&<GroupControls token={token} update={setCart} busy={busy} revision={cart.revision}/>}
              {decision && panel === "chat" && (
                <>
                  {decision.revision !== undefined && decision.revision !== cart?.revision ? (
                    <button className="bonusLink" disabled={disabled} onClick={()=>send("Checkout")}>Review updated cart</button>
                  ) : decision.expires && (
                    <small>
                      Review by{" "}
                      {new Date(decision.expires).toLocaleTimeString()}
                    </small>
                  )}
                  <div className="actions">
                    {decision.reason !== "question" && (
                      <button
                        className="action"
                        disabled={
                          disabled ||
                          (decision.revision !== undefined &&
                            decision.revision !== cart?.revision)
                        }
                        onClick={() => send("yes")}
                      >
                        {decision.reason === "amount"
                          ? "Confirm amount"
                          : decision.reason === "cancel"
                            ? "Confirm cancellation"
                            : "Place order"}
                      </button>
                    )}
                    <button
                      className="outline"
                      disabled={disabled}
                      onClick={() => send("no")}
                    >
                      Stop
                    </button>
                  </div>
                </>
              )}
              {panel === "cart" && (
                <button
                  className="action"
                  disabled={disabled}
                  onClick={() =>
                    decision || !count ? open() : send("Checkout")
                  }
                >
                  {decision || !count ? <><Sparkles size={18} aria-hidden="true" /> Open Genie</> : "Review order"}
                </button>
              )}
              {panel === "chat" && (
                <form
                  className="ask reply"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(question);
                  }}
                >
                  <input
                    aria-label="Message Genie"
                    value={question}
                    maxLength={500}
                    placeholder={
                      decision ? "Answer or change your order" : "Message Genie"
                    }
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                  <Dictate write={setQuestion} disabled={disabled}/>
                  <button
                    className="orb"
                    disabled={disabled || !question.trim()}
                    aria-label="Send message"
                  >
                    <ArrowUp />
                  </button>
                </form>
              )}
            </>
          )}
          {issue && <p role="alert">{issue}</p>}
        </div>
      </dialog>
    </div>
  );
}
