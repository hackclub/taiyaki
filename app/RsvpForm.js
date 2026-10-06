"use client";

import { useState } from "react";

// Where did this person come from? ?ref=… (or utm_source) wins, then the referring site.
function trafficContext() {
  const q = new URLSearchParams(window.location.search);
  return {
    source: q.get("ref") || q.get("source") || q.get("utm_source") || "",
    medium: q.get("utm_medium") || "",
    campaign: q.get("utm_campaign") || "",
    referrer: document.referrer || "",
    landing: window.location.href,
  };
}

const MESSAGES = {
  sent: "you're on the list :D",
  invalid_email: "hmm, that email looks off",
  error: "something broke, try again?",
};

export default function RsvpForm() {
  const [status, setStatus] = useState("idle"); // idle | sending | sent | invalid_email | error

  async function onSubmit(e) {
    e.preventDefault();
    if (status === "sending") return;
    const form = new FormData(e.currentTarget);
    setStatus("sending");
    try {
      const res = await fetch("/api/rsvp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          website: form.get("website"), // honeypot
          ...trafficContext(),
        }),
      });
      if (res.ok) setStatus("sent");
      else setStatus((await res.json().catch(() => ({}))).error === "invalid_email" ? "invalid_email" : "error");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form className="rsvp" onSubmit={onSubmit}>
      <h2 className="rsvpTitle">RSVP</h2>
      <label className="sr-only" htmlFor="email">
        Email address
      </label>
      <input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="itsgotime@email.here"
        className="rsvpInput"
        disabled={status === "sent"}
      />
      {/* honeypot: hidden from people, tempting to bots */}
      <input name="website" tabIndex={-1} autoComplete="off" className="honeypot" aria-hidden="true" />
      <button type="submit" className="rsvpButton" disabled={status === "sending" || status === "sent"}>
        {status === "sending" ? "..." : status === "sent" ? "done!" : "submit"}
      </button>
      <p className="rsvpStatus" role="status" aria-live="polite">
        {MESSAGES[status] ?? ""}
      </p>
    </form>
  );
}
