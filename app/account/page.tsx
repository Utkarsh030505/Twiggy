"use client";

import { Mark } from "../mark";
import { OrderHistory } from "./order-history";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Eye,
  EyeOff,
  LogOut,
  Mail,
  LockKeyhole,
  ChevronDown,
} from "lucide-react";
import { allergens, cities, diets, type Profile } from "../../lib/profile";

type Account = { email: string; profile: Profile | null };
const dietLabels = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};
const allergyLabels = {
  dairy: "Dairy",
  egg: "Egg",
  gluten: "Gluten",
  peanut: "Peanut",
  shellfish: "Shellfish",
  soy: "Soy",
  tree_nut: "Tree nut",
};

async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (response.status === 401 && method === "GET") return null;
  if (!response.ok) throw new Error(result.error || "Try again in a moment.");
  return result;
}

function Preferences({ profile }: { profile: Profile | null }) {
  return (
    <>
      <div className="pair">
        <label>
          City
          <span className="field">
            <select name="city" defaultValue={profile?.city || ""} required>
              <option value="" disabled>
                Choose city
              </option>
              {cities.map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
            <ChevronDown size={18} className="trailing" />
          </span>
        </label>
        <label>
          Budget per order
          <span className="field">
            <span className="leading">₹</span>
            <input
              name="budget"
              type="number"
              min="1"
              max="1000000"
              required
              defaultValue={profile?.budget ?? 500}
            />
          </span>
        </label>
      </div>
      <label>
        Demo delivery address
        <input
          name="address"
          required
          minLength={3}
          maxLength={180}
          defaultValue={profile?.address}
          placeholder="e.g. 12 Mango Lane"
          autoComplete="off"
        />
      </label>
      <fieldset>
        <legend>Your diet</legend>
        <div className="choices">
          {diets.map((value) => (
            <label key={value}>
              <input
                className="sr-only"
                type="radio"
                name="diet"
                value={value}
                defaultChecked={profile?.diet === value}
                required
              />
              {dietLabels[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Allergens to avoid</legend>
        <div className="choices">
          {allergens.map((value) => (
            <label key={value}>
              <input
                className="sr-only"
                type="checkbox"
                name="allergens"
                value={value}
                defaultChecked={profile?.allergens.includes(value)}
              />
              <Check size={15} aria-hidden="true" />
              {allergyLabels[value]}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

export default function Home() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [signup, setSignup] = useState(true);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState(false);

  useEffect(() => {
    let active = true;

    request("/api/profile")
      .then((data) => {
        if (active) {
          setAccount(data);
          if (location.search.includes("login")) setSignup(false);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function switchMode(create: boolean) {
    setSignup(create);
    setVisible(false);
    setNotice("");
    setError("");
  }

  async function perform(action: () => Promise<void>) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void perform(async () => {
      if (account) {
        await request("/api/profile", "PUT", {
          city: values.get("city"),
          budget: Number(values.get("budget")),
          diet: values.get("diet"),
          allergens: values.getAll("allergens"),
          address: values.get("address"),
        });
        // Reload the marketplace with the newly saved profile and delivery city.
        window.location.replace("/");
        return;
      }
      const result = await request(
        `/api/auth/${signup ? "signup" : "login"}`,
        "POST",
        {
          email: String(values.get("email")).trim(),
          password: values.get("password"),
        },
      );
      if (result.verifyEmail) {
        switchMode(false);
        setNotice("Check your inbox to verify your email, then sign in.");
        return;
      }
      const session = await request("/api/profile");
      if (!session)
        throw new Error("Session unavailable. Please sign in again.");
      setAccount(session);
      setVisible(false);
    });
  }

  function logout() {
    void perform(async () => {
      await request("/api/auth/logout", "POST");
      setAccount(null);
      setHistory(false);
      switchMode(false);
    });
  }

  return (
    <div className="accountScreen">
      <main className={account ? "signed" : undefined}>
        <aside className="poster">
          <Link href="/" aria-label="Browse restaurants">
            <span className="logo">
              <Mark />
              twiggy
            </span>
          </Link>
          <div className="art">
            <h2>
              Your wish,
              <br />
              our dish.
            </h2>
            <Image src="/genie.png" width={560} height={280} priority alt="" />
          </div>
        </aside>
        <section className="workspace">
          <div className="panel">
            {loading ? (
              <p role="status">Opening Twiggy Genie…</p>
            ) : (
              <>
                {account && (
                  <div className="account">
                    <span>{account.email}</span>
                    <button
                      className="link"
                      disabled={pending}
                      onClick={logout}
                    >
                      <LogOut size={16} /> Sign out
                    </button>
                  </div>
                )}
                {account && (
                  <div
                    className="profileViews"
                    role="group"
                    aria-label="Profile sections"
                  >
                    <button
                      disabled={pending}
                      aria-pressed={!history}
                      onClick={() => setHistory(false)}
                    >
                      Preferences
                    </button>
                    <button
                      disabled={pending}
                      aria-pressed={history}
                      onClick={() => setHistory(true)}
                    >
                      Order history
                    </button>
                  </div>
                )}
                {history && account && <OrderHistory />}
                <div hidden={history}>
                  <h1>
                    {account
                      ? "Food preferences"
                      : signup
                        ? "Create an account"
                        : "Welcome back"}
                  </h1>
                  <p className="intro">
                    {account
                      ? "Use fictional details for this demo. Delivery estimates use the centre of your city."
                      : signup
                        ? "Set your food preferences for the demo."
                        : "Sign in to manage your food preferences."}
                  </p>
                  <form
                    key={account ? "profile" : signup ? "signup" : "login"}
                    onSubmit={submit}
                    onChange={() => {
                      setNotice("");
                      setError("");
                    }}
                  >
                    {account ? (
                      <Preferences profile={account.profile} />
                    ) : (
                      <>
                        <label>
                          Email address
                          <span className="field">
                            <Mail className="leading" size={19} />
                            <input
                              type="email"
                              name="email"
                              autoComplete="email"
                              maxLength={254}
                              required
                              placeholder="you@example.com"
                            />
                          </span>
                        </label>
                        <label>
                          Password
                          <span className="field">
                            <LockKeyhole className="leading" size={19} />
                            <input
                              type={visible ? "text" : "password"}
                              name="password"
                              autoComplete={
                                signup ? "new-password" : "current-password"
                              }
                              required
                              minLength={8}
                              maxLength={128}
                              placeholder={
                                signup
                                  ? "At least 8 characters"
                                  : "Enter your password"
                              }
                            />
                            <button
                              type="button"
                              className="trailing"
                              aria-label={
                                visible ? "Hide password" : "Show password"
                              }
                              onClick={() => setVisible(!visible)}
                            >
                              {visible ? (
                                <EyeOff size={20} />
                              ) : (
                                <Eye size={20} />
                              )}
                            </button>
                          </span>
                        </label>
                      </>
                    )}
                    {error && (
                      <p className="error" role="alert">
                        {error}
                      </p>
                    )}
                    {notice && (
                      <p className="notice" role="status">
                        {notice}
                      </p>
                    )}
                    <button
                      className="primary"
                      disabled={pending}
                      type="submit"
                    >
                      {pending
                        ? "One moment…"
                        : account
                          ? "Save preferences"
                          : signup
                            ? "Create account"
                            : "Sign in"}
                    </button>
                  </form>
                </div>
                {account && (
                  <Link className="link browse" href="/">
                    ← Browse restaurants
                  </Link>
                )}
                {!account && (
                  <p className="change">
                    {signup
                      ? "Already have an account?"
                      : "New to Twiggy Genie?"}{" "}
                    <button
                      className="link"
                      disabled={pending}
                      onClick={() => switchMode(!signup)}
                    >
                      {signup ? "Sign in" : "Create account"}
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
