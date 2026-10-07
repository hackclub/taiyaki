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
  joined: "you're on the list :D check slack!",
  invalid_email: "hmm, that email looks off",
  already_rsvped: "you're already on the list :D",
  error: "something broke, try again?",
};

export default function RsvpForm() {
  const [status, setStatus] = useState("idle"); // idle | sending | sent | joined | invalid_email | already_rsvped | error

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
      if (res.ok) setStatus((await res.json().catch(() => ({}))).slack === "joined" ? "joined" : "sent");
      else {
        const { error } = await res.json().catch(() => ({}));
        setStatus(error === "invalid_email" || error === "already_rsvped" ? error : "error");
      }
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
        disabled={status === "sent" || status === "joined"}
      />
      {/* honeypot: hidden from people, tempting to bots */}
      <input name="website" tabIndex={-1} autoComplete="off" className="honeypot" aria-hidden="true" />
      <button type="submit" className="rsvpButton" disabled={status === "sending" || status === "sent" || status === "joined"}>
        {status === "sending" ? "..." : status === "sent" || status === "joined" ? "done!" : "submit"}
      </button>
      <p className="rsvpStatus" role="status" aria-live="polite">
        {MESSAGES[status] ?? ""}
      </p>
    </form>
  );
}
